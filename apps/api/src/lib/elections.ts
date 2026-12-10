import crypto from 'node:crypto';
import {
  computeStatus,
  type CandidateDTO,
  type ElectionResults,
  type ElectionStatus,
  type PublicElection,
} from '@quorum/shared';
import type { Db, Queryable } from '../db/index.js';
import { appendAudit } from './audit.js';
import { generateVotingCode, hashSecret } from './codes.js';
import { HttpError } from './http.js';

export interface ElectionRow {
  id: string;
  organizer_id: string;
  slug: string;
  title: string;
  description: string;
  position: string;
  starts_at: Date;
  ends_at: Date;
  closed_at: Date | null;
  created_at: Date;
  org_name: string;
}

const ELECTION_SELECT = `
  SELECT e.*, o.org_name
  FROM elections e JOIN organizers o ON o.id = e.organizer_id`;

export async function findBySlug(q: Queryable, slug: string): Promise<ElectionRow | null> {
  const r = await q.query<ElectionRow>(`${ELECTION_SELECT} WHERE e.slug = $1`, [slug]);
  return r.rows[0] ?? null;
}

export async function findOwned(q: Queryable, id: string, organizerId: string): Promise<ElectionRow> {
  // Un id mal formado no debe provocar un 500 de Postgres.
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Votación no encontrada');
  const r = await q.query<ElectionRow>(`${ELECTION_SELECT} WHERE e.id = $1 AND e.organizer_id = $2`, [
    id,
    organizerId,
  ]);
  const row = r.rows[0];
  if (!row) throw new HttpError(404, 'Votación no encontrada');
  return row;
}

export function statusOf(row: ElectionRow, now = Date.now()): ElectionStatus {
  return computeStatus(row.starts_at, row.ends_at, row.closed_at, now);
}

/** Serializa las operaciones sobre una votación (voto, cierre, auditoría). */
export async function lockElection(q: Queryable, id: string): Promise<ElectionRow> {
  const r = await q.query<ElectionRow>(
    `SELECT e.*, o.org_name FROM elections e JOIN organizers o ON o.id = e.organizer_id
     WHERE e.id = $1 FOR UPDATE OF e`,
    [id],
  );
  const row = r.rows[0];
  if (!row) throw new HttpError(404, 'Votación no encontrada');
  return row;
}

export async function getCandidates(q: Queryable, electionId: string): Promise<CandidateDTO[]> {
  const r = await q.query<CandidateDTO>(
    'SELECT id, name, description FROM candidates WHERE election_id = $1 ORDER BY sort_order, name',
    [electionId],
  );
  return r.rows;
}

export async function getCounts(q: Queryable, electionId: string) {
  const r = await q.query<{ total: number; used: number }>(
    `SELECT count(*)::int AS total, (count(*) FILTER (WHERE used))::int AS used
     FROM voting_codes WHERE election_id = $1`,
    [electionId],
  );
  return { totalCodes: r.rows[0]?.total ?? 0, usedCodes: r.rows[0]?.used ?? 0 };
}

export async function toPublic(q: Queryable, row: ElectionRow): Promise<PublicElection> {
  const [candidates, counts] = await Promise.all([getCandidates(q, row.id), getCounts(q, row.id)]);
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    position: row.position,
    organization: row.org_name,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
    status: statusOf(row),
    serverTime: new Date().toISOString(),
    candidates,
    ...counts,
  };
}

export async function tally(q: Queryable, electionId: string): Promise<ElectionResults> {
  const [cands, blank, counts] = await Promise.all([
    q.query<{ id: string; name: string; description: string; votes: number }>(
      `SELECT c.id, c.name, c.description, count(b.id)::int AS votes
       FROM candidates c LEFT JOIN ballots b ON b.candidate_id = c.id
       WHERE c.election_id = $1
       GROUP BY c.id ORDER BY c.sort_order, c.name`,
      [electionId],
    ),
    q.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM ballots WHERE election_id = $1 AND candidate_id IS NULL',
      [electionId],
    ),
    getCounts(q, electionId),
  ]);

  const candidates = cands.rows;
  const blankVotes = blank.rows[0]?.n ?? 0;
  const totalVotes = candidates.reduce((s, c) => s + c.votes, 0) + blankVotes;
  const max = Math.max(0, ...candidates.map((c) => c.votes));
  const winnerIds = max > 0 ? candidates.filter((c) => c.votes === max).map((c) => c.id) : [];

  return {
    candidates,
    blankVotes,
    totalVotes,
    totalCodes: counts.totalCodes,
    usedCodes: counts.usedCodes,
    winnerIds,
    isTie: winnerIds.length > 1,
  };
}

/**
 * Cuando el período termina por fecha no hay ningún evento que lo registre.
 * La primera vez que alguien consulta una votación cerrada, se sella en la
 * cadena de auditoría junto con el conteo final.
 */
export async function ensureClosedEvent(db: Db, row: ElectionRow): Promise<void> {
  if (statusOf(row) !== 'closed') return;
  const has = await db.query('SELECT 1 FROM audit_log WHERE election_id = $1 AND event = $2 LIMIT 1', [
    row.id,
    'election_closed',
  ]);
  if (has.rowCount > 0) return;

  await db.tx(async (q) => {
    const locked = await lockElection(q, row.id);
    const again = await q.query('SELECT 1 FROM audit_log WHERE election_id = $1 AND event = $2 LIMIT 1', [
      row.id,
      'election_closed',
    ]);
    if (again.rowCount > 0) return;
    const t = await tally(q, row.id);
    await appendAudit(q, row.id, 'election_closed', {
      reason: locked.closed_at ? 'manual' : 'scheduled',
      totalVotes: t.totalVotes,
      blankVotes: t.blankVotes,
      tally: Object.fromEntries(t.candidates.map((c) => [c.id, c.votes])),
    });
  });
}

/** Genera y guarda `count` códigos nuevos. Devuelve los códigos en claro (única vez). */
export async function issueCodes(q: Queryable, electionId: string, count: number): Promise<string[]> {
  const codes = new Set<string>();
  while (codes.size < count) codes.add(generateVotingCode());
  const list = [...codes];
  const ids = list.map(() => crypto.randomUUID());
  const hashes = list.map((c) => hashSecret(c, 'code'));

  const CHUNK = 500;
  for (let i = 0; i < list.length; i += CHUNK) {
    await q.query(
      `INSERT INTO voting_codes (id, election_id, code_hash)
       SELECT u.id, $1::uuid, u.h FROM unnest($2::uuid[], $3::text[]) AS u(id, h)`,
      [electionId, ids.slice(i, i + CHUNK), hashes.slice(i, i + CHUNK)],
    );
  }
  return list;
}
