import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  LIMITS,
  isValidCodeShape,
  isValidReceiptShape,
  type LiveSnapshot,
  type PublicConfig,
  type PublicElection,
} from '@quorum/shared';
import { config, emailEnabled } from '../config.js';
import type { Db } from '../db/index.js';
import { langOf, type Lang } from '../i18n.js';
import { appendAudit, readAudit } from '../lib/audit.js';
import { generateReceipt, hashSecret } from '../lib/codes.js';
import {
  ensureClosedEvent,
  findBySlug,
  getCounts,
  lockElection,
  statusOf,
  tally,
  toPublic,
  type ElectionRow,
} from '../lib/elections.js';
import { HttpError, asyncHandler, parse, sendError } from '../lib/http.js';
import { buildReport } from '../lib/report.js';

const codeSchema = z.object({
  code: z.string().max(40).refine(isValidCodeShape, 'v_code_format'),
});

const voteSchema = z.object({
  code: z.string().max(40).refine(isValidCodeShape, 'v_code_format'),
  choices: z
    .array(
      z.object({
        positionId: z.string().uuid(),
        candidateId: z.string().uuid().nullable(),
      }),
    )
    .min(1, 'ballot_incomplete')
    .max(LIMITS.maxPositions, 'ballot_incomplete'),
});

const receiptSchema = z.object({
  receipt: z.string().max(40).refine(isValidReceiptShape, 'v_receipt_format'),
});

async function requireElection(db: Db, slug: string): Promise<ElectionRow> {
  const row = await findBySlug(db, slug);
  if (!row) throw new HttpError(404, 'election_not_found');
  return row;
}

export function publicRouter(db: Db): Router {
  const router = Router();

  // Los intentos fallidos de código se limitan por IP (los exitosos no cuentan).
  const codeLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 40,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => sendError(req, res, 429, 'rate_limited'),
  });

  // Datos de contacto del operador (para las páginas de privacidad y términos).
  router.get('/config', (_req, res) => {
    const cfg: PublicConfig = {
      contactEmail: config.contactEmail ?? null,
      operatorName: config.operatorName ?? null,
      emailEnabled,
    };
    res.json(cfg);
  });

  router.get(
    '/elections/:slug',
    asyncHandler(async (req, res) => {
      const row = await requireElection(db, String(req.params.slug));
      res.json(await toPublic(db, row));
    }),
  );

  // Participación en vivo (SSE). Solo envía estado y conteo de participación.
  const snapshotCache = new Map<string, { at: number; value: LiveSnapshot | null }>();
  async function snapshot(slug: string): Promise<LiveSnapshot | null> {
    const cached = snapshotCache.get(slug);
    const now = Date.now();
    if (cached && now - cached.at < 1500) return cached.value;
    const row = await findBySlug(db, slug);
    let value: LiveSnapshot | null = null;
    if (row) {
      const counts = await getCounts(db, row.id);
      value = {
        status: statusOf(row),
        ...counts,
        closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
        serverTime: new Date().toISOString(),
      };
    }
    snapshotCache.set(slug, { at: now, value });
    if (snapshotCache.size > 500) snapshotCache.clear();
    return value;
  }

  router.get(
    '/elections/:slug/stream',
    asyncHandler(async (req, res: Response) => {
      const slug = String(req.params.slug);
      const first = await snapshot(slug);
      if (!first) throw new HttpError(404, 'election_not_found');

      res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      res.write('retry: 3000\n\n');

      const send = async () => {
        try {
          const snap = await snapshot(slug);
          if (snap) res.write(`data: ${JSON.stringify({ ...snap, serverTime: new Date().toISOString() })}\n\n`);
        } catch {
          /* se reintenta en el siguiente ciclo */
        }
      };
      await send();
      const timer = setInterval(send, 3000);
      req.on('close', () => clearInterval(timer));
    }),
  );

  // Resultados: solo cuando la votación está cerrada.
  router.get(
    '/elections/:slug/results',
    asyncHandler(async (req, res) => {
      const row = await requireElection(db, String(req.params.slug));
      if (statusOf(row) !== 'closed') throw new HttpError(403, 'results_hidden');
      await ensureClosedEvent(db, row);
      const [election, results] = await Promise.all([toPublic(db, row), tally(db, row.id)]);
      res.json({ election: election satisfies PublicElection, results });
    }),
  );

  // Acta oficial en PDF: solo cuando la votación está cerrada.
  router.get(
    '/elections/:slug/report.pdf',
    asyncHandler(async (req, res) => {
      const row = await requireElection(db, String(req.params.slug));
      if (statusOf(row) !== 'closed') throw new HttpError(409, 'report_not_ready');
      await ensureClosedEvent(db, row);

      const queryLang = String(req.query.lang ?? '');
      const lang: Lang = queryLang === 'es' || queryLang === 'en' ? queryLang : langOf(req);
      const timeZone = typeof req.query.tz === 'string' ? req.query.tz.slice(0, 64) : undefined;

      const [election, results, audit] = await Promise.all([toPublic(db, row), tally(db, row.id), readAudit(db, row.id)]);
      const doc = buildReport({ lang, election, results, audit: audit.entries, auditValid: audit.valid, timeZone });

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${lang === 'es' ? 'acta' : 'report'}-${row.slug}.pdf"`,
        'Cache-Control': 'no-store',
      });
      doc.pipe(res);
      doc.end();
    }),
  );

  // ¿Mi comprobante está entre los votos contados?
  router.post(
    '/elections/:slug/verify-receipt',
    codeLimiter,
    asyncHandler(async (req, res) => {
      const { receipt } = parse(receiptSchema, req.body);
      const row = await requireElection(db, String(req.params.slug));
      const r = await db.query(
        'SELECT 1 FROM ballots WHERE election_id = $1 AND receipt_hash = $2 LIMIT 1',
        [row.id, hashSecret(receipt, 'receipt', row.id)],
      );
      if (r.rowCount === 0) throw new HttpError(404, 'receipt_not_found');
      res.json({ included: true });
    }),
  );

  // --- Voto -----------------------------------------------------------------

  // Resuelve un código a su votación (sin consumirlo).
  router.post(
    '/vote/lookup',
    codeLimiter,
    asyncHandler(async (req, res) => {
      const { code } = parse(codeSchema, req.body);
      const found = await db.query<{ used: boolean; election_id: string }>(
        'SELECT used, election_id FROM voting_codes WHERE code_hash = $1',
        [hashSecret(code, 'code')],
      );
      const vc = found.rows[0];
      if (!vc) throw new HttpError(404, 'code_invalid');
      if (vc.used) throw new HttpError(409, 'code_used');

      const r = await db.query<ElectionRow>(
        `SELECT e.*, o.org_name FROM elections e JOIN organizers o ON o.id = e.organizer_id WHERE e.id = $1`,
        [vc.election_id],
      );
      const row = r.rows[0]!;
      res.json({ slug: row.slug, title: row.title, status: statusOf(row) });
    }),
  );

  // Emite el voto. El código se consume y la papeleta se guarda sin ningún vínculo con él.
  router.post(
    '/vote',
    codeLimiter,
    asyncHandler(async (req, res) => {
      const { code, choices } = parse(voteSchema, req.body);
      const codeHash = hashSecret(code, 'code');

      const receipt = await db.tx(async (q) => {
        const found = await q.query<{ election_id: string }>(
          'SELECT election_id FROM voting_codes WHERE code_hash = $1',
          [codeHash],
        );
        const vc = found.rows[0];
        if (!vc) throw new HttpError(404, 'code_invalid');

        // Bloquear la votación serializa votos, cierre y auditoría.
        const election = await lockElection(q, vc.election_id);

        // Reclamo atómico: solo una solicitud puede pasar de used=false a used=true.
        const claim = await q.query(
          'UPDATE voting_codes SET used = true WHERE code_hash = $1 AND used = false',
          [codeHash],
        );
        if (claim.rowCount === 0) throw new HttpError(409, 'code_used');

        const status = statusOf(election);
        if (status !== 'open') {
          throw new HttpError(409, status === 'scheduled' ? 'election_scheduled' : 'election_closed');
        }

        // La papeleta debe traer exactamente una elección por cargo, con candidatos de ese cargo.
        const [positions, candidates] = await Promise.all([
          q.query<{ id: string }>('SELECT id FROM positions WHERE election_id = $1', [election.id]),
          q.query<{ id: string; position_id: string }>(
            'SELECT id, position_id FROM candidates WHERE election_id = $1',
            [election.id],
          ),
        ]);
        const positionIds = new Set(positions.rows.map((p) => p.id));
        const candidatePosition = new Map(candidates.rows.map((c) => [c.id, c.position_id]));
        const chosen = new Set(choices.map((c) => c.positionId));
        if (chosen.size !== choices.length || chosen.size !== positionIds.size || [...chosen].some((id) => !positionIds.has(id))) {
          throw new HttpError(400, 'ballot_incomplete');
        }
        for (const c of choices) {
          if (c.candidateId !== null && candidatePosition.get(c.candidateId) !== c.positionId) {
            throw new HttpError(400, 'bad_option');
          }
        }

        const receipt = generateReceipt();
        const ballotId = crypto.randomUUID();
        await q.query('INSERT INTO ballots (id, election_id, receipt_hash) VALUES ($1, $2, $3)', [
          ballotId,
          election.id,
          hashSecret(receipt, 'receipt', election.id),
        ]);
        for (const c of choices) {
          await q.query(
            'INSERT INTO ballot_choices (id, ballot_id, position_id, candidate_id) VALUES ($1, $2, $3, $4)',
            [crypto.randomUUID(), ballotId, c.positionId, c.candidateId],
          );
        }
        // El registro de auditoría solo dice que se emitió un voto, no cuál ni de quién.
        await appendAudit(q, election.id, 'vote_cast', {});
        return receipt;
      });

      snapshotCache.clear();
      res.status(201).json({ receipt });
    }),
  );

  return router;
}
