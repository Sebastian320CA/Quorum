import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  isValidCodeShape,
  isValidReceiptShape,
  type LiveSnapshot,
  type PublicElection,
} from '@quorum/shared';
import type { Db } from '../db/index.js';
import { appendAudit } from '../lib/audit.js';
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
import { HttpError, asyncHandler, parse } from '../lib/http.js';

const codeSchema = z.object({
  code: z.string().max(40).refine(isValidCodeShape, 'El código no tiene el formato correcto'),
});

const voteSchema = z.object({
  code: z.string().max(40).refine(isValidCodeShape, 'El código no tiene el formato correcto'),
  candidateId: z.string().uuid().nullable(),
});

const receiptSchema = z.object({
  receipt: z.string().max(40).refine(isValidReceiptShape, 'El comprobante no tiene el formato correcto'),
});

async function requireElection(db: Db, slug: string): Promise<ElectionRow> {
  const row = await findBySlug(db, slug);
  if (!row) throw new HttpError(404, 'Votación no encontrada', 'not_found');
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
    message: { error: 'Demasiados intentos. Espera unos minutos.', code: 'rate_limited' },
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
      if (!first) throw new HttpError(404, 'Votación no encontrada', 'not_found');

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
      if (statusOf(row) !== 'closed') {
        throw new HttpError(403, 'Los resultados se publican cuando cierra la votación', 'results_hidden');
      }
      await ensureClosedEvent(db, row);
      const [election, results] = await Promise.all([toPublic(db, row), tally(db, row.id)]);
      res.json({ election: election satisfies PublicElection, results });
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
      if (r.rowCount === 0) throw new HttpError(404, 'No encontramos ese comprobante en esta votación', 'not_found');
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
      if (!vc) throw new HttpError(404, 'Ese código no existe. Revisa que esté bien escrito.', 'code_invalid');
      if (vc.used) throw new HttpError(409, 'Este código ya fue utilizado.', 'code_used');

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
      const { code, candidateId } = parse(voteSchema, req.body);
      const codeHash = hashSecret(code, 'code');

      const receipt = await db.tx(async (q) => {
        const found = await q.query<{ election_id: string }>(
          'SELECT election_id FROM voting_codes WHERE code_hash = $1',
          [codeHash],
        );
        const vc = found.rows[0];
        if (!vc) throw new HttpError(404, 'Ese código no existe.', 'code_invalid');

        // Bloquear la votación serializa votos, cierre y auditoría.
        const election = await lockElection(q, vc.election_id);

        // Reclamo atómico: solo una solicitud puede pasar de used=false a used=true.
        const claim = await q.query(
          'UPDATE voting_codes SET used = true WHERE code_hash = $1 AND used = false',
          [codeHash],
        );
        if (claim.rowCount === 0) throw new HttpError(409, 'Este código ya fue utilizado.', 'code_used');

        const status = statusOf(election);
        if (status !== 'open') {
          throw new HttpError(
            409,
            status === 'scheduled' ? 'La votación aún no ha abierto.' : 'La votación ya cerró.',
            `election_${status}`,
          );
        }

        if (candidateId) {
          const c = await q.query('SELECT 1 FROM candidates WHERE id = $1 AND election_id = $2', [
            candidateId,
            election.id,
          ]);
          if (c.rowCount === 0) throw new HttpError(400, 'Esa opción no pertenece a esta votación.');
        }

        const receipt = generateReceipt();
        await q.query(
          'INSERT INTO ballots (id, election_id, candidate_id, receipt_hash) VALUES ($1, $2, $3, $4)',
          [crypto.randomUUID(), election.id, candidateId, hashSecret(receipt, 'receipt', election.id)],
        );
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
