import crypto from 'node:crypto';
import {
  computeStatus,
  positionLabel,
  type ElectionResults,
  type ElectionStatus,
  type PositionDTO,
  type PositionInput,
  type PositionResults,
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
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'election_not_found');
  const r = await q.query<ElectionRow>(`${ELECTION_SELECT} WHERE e.id = $1 AND e.organizer_id = $2`, [
    id,
    organizerId,
  ]);
  const row = r.rows[0];
  if (!row) throw new HttpError(404, 'election_not_found');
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
  if (!row) throw new HttpError(404, 'election_not_found');
  return row;
}

export async function getPositions(q: Queryable, electionId: string): Promise<PositionDTO[]> {
  const [pos, cands] = await Promise.all([
    q.query<{ id: string; title: string; description: string }>(
      'SELECT id, title, description FROM positions WHERE election_id = $1 ORDER BY sort_order, title',
      [electionId],
    ),
    q.query<{ id: string; position_id: string; name: string; description: string }>(
      'SELECT id, position_id, name, description FROM candidates WHERE election_id = $1 ORDER BY sort_order, name',
      [electionId],
    ),
  ]);
  return pos.rows.map((p) => ({
    id: p.id,
    title: p.title,
    description: p.description,
    candidates: cands.rows
      .filter((c) => c.position_id === p.id)
      .map((c) => ({ id: c.id, name: c.name, description: c.description })),
  }));
}

/** Crea los cargos y candidatos de una votación y actualiza la etiqueta derivada. */
export async function insertPositions(q: Queryable, electionId: string, positions: PositionInput[]) {
  for (const [pi, p] of positions.entries()) {
    const positionId = crypto.randomUUID();
    await q.query(
      'INSERT INTO positions (id, election_id, title, description, sort_order) VALUES ($1, $2, $3, $4, $5)',
      [positionId, electionId, p.title, p.description, pi],
    );
    for (const [ci, c] of p.candidates.entries()) {
      await q.query(
        `INSERT INTO candidates (id, election_id, position_id, name, description, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), electionId, positionId, c.name, c.description, ci],
      );
    }
  }
  await q.query('UPDATE elections SET position = $2 WHERE id = $1', [electionId, positionLabel(positions)]);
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
  const [positions, counts] = await Promise.all([getPositions(q, row.id), getCounts(q, row.id)]);
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    position: positionLabel(positions),
    organization: row.org_name,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
    status: statusOf(row),
    serverTime: new Date().toISOString(),
    positions,
    ...counts,
  };
}

export async function tally(q: Queryable, electionId: string): Promise<ElectionResults> {
  const [positions, votes, blanks, counts, ballots] = await Promise.all([
    getPositions(q, electionId),
    q.query<{ candidate_id: string; votes: number }>(
      `SELECT bc.candidate_id, count(*)::int AS votes
       FROM ballot_choices bc JOIN ballots b ON b.id = bc.ballot_id
       WHERE b.election_id = $1 AND bc.candidate_id IS NOT NULL
       GROUP BY bc.candidate_id`,
      [electionId],
    ),
    q.query<{ position_id: string; n: number }>(
      `SELECT bc.position_id, count(*)::int AS n
       FROM ballot_choices bc JOIN ballots b ON b.id = bc.ballot_id
       WHERE b.election_id = $1 AND bc.candidate_id IS NULL
       GROUP BY bc.position_id`,
      [electionId],
    ),
    getCounts(q, electionId),
    q.query<{ n: number }>('SELECT count(*)::int AS n FROM ballots WHERE election_id = $1', [electionId]),
  ]);

  const voteByCandidate = new Map(votes.rows.map((v) => [v.candidate_id, v.votes]));
  const blankByPosition = new Map(blanks.rows.map((b) => [b.position_id, b.n]));

  const results: PositionResults[] = positions.map((p) => {
    const candidates = p.candidates.map((c) => ({ ...c, votes: voteByCandidate.get(c.id) ?? 0 }));
    const blankVotes = blankByPosition.get(p.id) ?? 0;
    const totalVotes = candidates.reduce((s, c) => s + c.votes, 0) + blankVotes;
    const max = Math.max(0, ...candidates.map((c) => c.votes));
    const winnerIds = max > 0 ? candidates.filter((c) => c.votes === max).map((c) => c.id) : [];
    return {
      id: p.id,
      title: p.title,
      description: p.description,
      candidates,
      blankVotes,
      totalVotes,
      winnerIds,
      isTie: winnerIds.length > 1,
    };
  });

  return {
    positions: results,
    ballotsCast: ballots.rows[0]?.n ?? 0,
    totalCodes: counts.totalCodes,
    usedCodes: counts.usedCodes,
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
      ballotsCast: t.ballotsCast,
      tally: Object.fromEntries(
        t.positions.map((p) => [
          p.id,
          { blank: p.blankVotes, ...Object.fromEntries(p.candidates.map((c) => [c.id, c.votes])) },
        ]),
      ),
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

/** Elimina códigos sin usar (p. ej. cuando un correo no pudo enviarse). */
export async function discardUnusedCode(q: Queryable, code: string): Promise<void> {
  await q.query('DELETE FROM voting_codes WHERE code_hash = $1 AND used = false', [hashSecret(code, 'code')]);
}
