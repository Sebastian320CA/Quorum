import type { AuditEntry } from '@quorum/shared';
import type { Queryable } from '../db/index.js';
import { sha256 } from './codes.js';

const GENESIS = 'GENESIS';

function chainHash(prev: string, event: string, detail: string, createdAt: string): string {
  return sha256(`${prev}|${event}|${detail}|${createdAt}`);
}

/**
 * Agrega un evento a la cadena de auditoría de la votación.
 * Cada evento incluye el hash del anterior: alterar o borrar uno rompe la cadena.
 * El llamador debe tener bloqueada la fila de la elección (lockElection).
 */
export async function appendAudit(
  q: Queryable,
  electionId: string,
  event: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const last = await q.query<{ hash: string }>(
    'SELECT hash FROM audit_log WHERE election_id = $1 ORDER BY id DESC LIMIT 1',
    [electionId],
  );
  const prev = last.rows[0]?.hash ?? GENESIS;
  const createdAt = new Date().toISOString();
  const detailText = JSON.stringify(detail);
  const hash = chainHash(prev, event, detailText, createdAt);
  await q.query(
    `INSERT INTO audit_log (election_id, event, detail, created_at, prev_hash, hash)
     VALUES ($1, $2, $3, $4::timestamptz, $5, $6)`,
    [electionId, event, detailText, createdAt, prev, hash],
  );
}

export async function readAudit(
  q: Queryable,
  electionId: string,
): Promise<{ entries: AuditEntry[]; valid: boolean }> {
  const { rows } = await q.query<{
    id: number;
    event: string;
    detail: string;
    created_at: Date;
    prev_hash: string;
    hash: string;
  }>(
    'SELECT id, event, detail, created_at, prev_hash, hash FROM audit_log WHERE election_id = $1 ORDER BY id ASC',
    [electionId],
  );

  let valid = true;
  let prev = GENESIS;
  const entries: AuditEntry[] = rows.map((r) => {
    const createdAt = new Date(r.created_at).toISOString();
    if (r.prev_hash !== prev || chainHash(prev, r.event, r.detail, createdAt) !== r.hash) valid = false;
    prev = r.hash;
    let detail: Record<string, unknown> = {};
    try {
      detail = JSON.parse(r.detail);
    } catch {
      valid = false;
    }
    return { id: r.id, event: r.event, detail, createdAt, hash: r.hash, prevHash: r.prev_hash };
  });

  return { entries, valid };
}
