import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  LIMITS,
  computeStatus,
  type AdminElectionDetail,
  type AdminElectionSummary,
} from '@quorum/shared';
import type { Db, Queryable } from '../db/index.js';
import { appendAudit, readAudit } from '../lib/audit.js';
import { requireAuth } from '../lib/auth.js';
import { randomSuffix, slugify } from '../lib/codes.js';
import {
  ensureClosedEvent,
  findOwned,
  getCounts,
  issueCodes,
  lockElection,
  statusOf,
  tally,
  toPublic,
} from '../lib/elections.js';
import { HttpError, asyncHandler, parse } from '../lib/http.js';

const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'v_date_invalid')
  .transform((v) => new Date(v));

const electionFields = {
  title: z.string().trim().min(3, 'v_title_short').max(120),
  position: z.string().trim().min(2, 'v_position_required').max(120),
  description: z.string().trim().max(1000).default(''),
  startsAt: isoDate,
  endsAt: isoDate,
  candidates: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'v_candidate_name').max(100),
        description: z.string().trim().max(300).default(''),
      }),
    )
    .min(1, 'v_candidates_min')
    .max(LIMITS.maxCandidates, 'v_candidates_max'),
};

function refineElection<T extends { startsAt: Date; endsAt: Date; candidates: { name: string }[] }>(
  d: T,
  ctx: z.RefinementCtx,
) {
  if (d.endsAt <= d.startsAt) {
    ctx.addIssue({ code: 'custom', message: 'v_ends_before_start' });
  }
  if (d.endsAt.getTime() <= Date.now()) {
    ctx.addIssue({ code: 'custom', message: 'v_ends_past' });
  }
  const names = d.candidates.map((c) => c.name.toLowerCase());
  if (new Set(names).size !== names.length) {
    ctx.addIssue({ code: 'custom', message: 'v_dup_candidates' });
  }
}

const createSchema = z
  .object({
    ...electionFields,
    voterCount: z
      .number({ error: 'v_voters_required' })
      .int('v_voters_int')
      .min(1, 'v_voters_min')
      .max(LIMITS.maxCodesPerElection, 'v_voters_max'),
  })
  .superRefine(refineElection);

const updateSchema = z.object(electionFields).superRefine(refineElection);

const codesSchema = z.object({
  count: z
    .number({ error: 'v_count_required' })
    .int()
    .min(1, 'v_count_min')
    .max(LIMITS.maxCodesPerRequest, 'v_count_max'),
});

async function insertCandidates(
  q: Queryable,
  electionId: string,
  candidates: { name: string; description: string }[],
) {
  for (const [i, c] of candidates.entries()) {
    await q.query(
      'INSERT INTO candidates (id, election_id, name, description, sort_order) VALUES ($1, $2, $3, $4, $5)',
      [crypto.randomUUID(), electionId, c.name, c.description, i],
    );
  }
}

async function uniqueSlug(q: Queryable, title: string): Promise<string> {
  const base = slugify(title) || 'votacion';
  for (let i = 0; i < 10; i++) {
    const slug = `${base}-${randomSuffix(4)}`;
    const taken = await q.query('SELECT 1 FROM elections WHERE slug = $1', [slug]);
    if (taken.rowCount === 0) return slug;
  }
  throw new HttpError(500, 'slug_failed');
}

export function adminRouter(db: Db): Router {
  const router = Router();
  router.use(requireAuth);

  // Lista de votaciones del organizador
  router.get(
    '/elections',
    asyncHandler(async (req, res) => {
      const r = await db.query<{
        id: string;
        slug: string;
        title: string;
        position: string;
        starts_at: Date;
        ends_at: Date;
        closed_at: Date | null;
        total: number;
        used: number;
        cands: number;
      }>(
        `SELECT e.id, e.slug, e.title, e.position, e.starts_at, e.ends_at, e.closed_at,
           (SELECT count(*) FROM voting_codes v WHERE v.election_id = e.id)::int AS total,
           (SELECT count(*) FROM voting_codes v WHERE v.election_id = e.id AND v.used)::int AS used,
           (SELECT count(*) FROM candidates c WHERE c.election_id = e.id)::int AS cands
         FROM elections e WHERE e.organizer_id = $1
         ORDER BY e.starts_at DESC`,
        [req.organizerId],
      );
      const now = Date.now();
      const list: AdminElectionSummary[] = r.rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        position: row.position,
        startsAt: new Date(row.starts_at).toISOString(),
        endsAt: new Date(row.ends_at).toISOString(),
        closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
        status: computeStatus(row.starts_at, row.ends_at, row.closed_at, now),
        totalCodes: row.total,
        usedCodes: row.used,
        candidateCount: row.cands,
      }));
      res.json(list);
    }),
  );

  // Crear votación + emitir códigos
  router.post(
    '/elections',
    asyncHandler(async (req, res) => {
      const data = parse(createSchema, req.body);
      const organizerId = req.organizerId!;

      const { id, slug, codes } = await db.tx(async (q) => {
        const id = crypto.randomUUID();
        const slug = await uniqueSlug(q, data.title);
        await q.query(
          `INSERT INTO elections (id, organizer_id, slug, title, description, position, starts_at, ends_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, organizerId, slug, data.title, data.description, data.position, data.startsAt, data.endsAt],
        );
        await insertCandidates(q, id, data.candidates);
        const codes = await issueCodes(q, id, data.voterCount);
        await appendAudit(q, id, 'election_created', {
          candidates: data.candidates.length,
          startsAt: data.startsAt.toISOString(),
          endsAt: data.endsAt.toISOString(),
        });
        await appendAudit(q, id, 'codes_issued', { count: data.voterCount });
        return { id, slug, codes };
      });

      res.status(201).json({ id, slug, codes });
    }),
  );

  // Detalle (los resultados solo existen cuando la votación está cerrada)
  router.get(
    '/elections/:id',
    asyncHandler(async (req, res) => {
      const row = await findOwned(db, String(req.params.id), req.organizerId!);
      await ensureClosedEvent(db, row);
      const fresh = await findOwned(db, row.id, req.organizerId!);
      const pub = await toPublic(db, fresh);
      const audit = await readAudit(db, fresh.id);
      const results = pub.status === 'closed' ? await tally(db, fresh.id) : null;
      const detail: AdminElectionDetail = {
        ...pub,
        id: fresh.id,
        results,
        audit: audit.entries,
        auditValid: audit.valid,
      };
      res.json(detail);
    }),
  );

  // Editar: solo antes de que abran las urnas
  router.put(
    '/elections/:id',
    asyncHandler(async (req, res) => {
      const data = parse(updateSchema, req.body);
      const owned = await findOwned(db, String(req.params.id), req.organizerId!);
      await db.tx(async (q) => {
        const row = await lockElection(q, owned.id);
        if (statusOf(row) !== 'scheduled') {
          throw new HttpError(409, 'not_editable');
        }
        await q.query(
          `UPDATE elections SET title = $2, description = $3, position = $4, starts_at = $5, ends_at = $6
           WHERE id = $1`,
          [row.id, data.title, data.description, data.position, data.startsAt, data.endsAt],
        );
        await q.query('DELETE FROM candidates WHERE election_id = $1', [row.id]);
        await insertCandidates(q, row.id, data.candidates);
        await appendAudit(q, row.id, 'election_updated', {
          candidates: data.candidates.length,
          startsAt: data.startsAt.toISOString(),
          endsAt: data.endsAt.toISOString(),
        });
      });
      res.json({ ok: true });
    }),
  );

  // Emitir más códigos (por si se perdieron o se suman votantes)
  router.post(
    '/elections/:id/codes',
    asyncHandler(async (req, res) => {
      const { count } = parse(codesSchema, req.body);
      const owned = await findOwned(db, String(req.params.id), req.organizerId!);
      const codes = await db.tx(async (q) => {
        const row = await lockElection(q, owned.id);
        if (statusOf(row) === 'closed') {
          throw new HttpError(409, 'election_closed_codes');
        }
        const { totalCodes } = await getCounts(q, row.id);
        if (totalCodes + count > LIMITS.maxCodesPerElection) {
          throw new HttpError(400, 'codes_cap', `(${totalCodes}/${LIMITS.maxCodesPerElection})`);
        }
        const codes = await issueCodes(q, row.id, count);
        await appendAudit(q, row.id, 'codes_issued', { count });
        return codes;
      });
      res.status(201).json({ codes });
    }),
  );

  // Cerrar antes de tiempo
  router.post(
    '/elections/:id/close',
    asyncHandler(async (req, res) => {
      const owned = await findOwned(db, String(req.params.id), req.organizerId!);
      await db.tx(async (q) => {
        const row = await lockElection(q, owned.id);
        if (statusOf(row) !== 'open') {
          throw new HttpError(409, 'not_open');
        }
        await q.query('UPDATE elections SET closed_at = $2 WHERE id = $1', [row.id, new Date()]);
      });
      const fresh = await findOwned(db, owned.id, req.organizerId!);
      await ensureClosedEvent(db, fresh);
      res.json({ ok: true });
    }),
  );

  // Eliminar: solo si aún no abrió
  router.delete(
    '/elections/:id',
    asyncHandler(async (req, res) => {
      const owned = await findOwned(db, String(req.params.id), req.organizerId!);
      await db.tx(async (q) => {
        const row = await lockElection(q, owned.id);
        if (statusOf(row) !== 'scheduled') {
          throw new HttpError(409, 'not_deletable');
        }
        await q.query('DELETE FROM elections WHERE id = $1', [row.id]);
      });
      res.status(204).end();
    }),
  );

  return router;
}
