import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from '../config.js';
import { SCHEMA } from './schema.js';

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface Queryable {
  query<T = any>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface Db extends Queryable {
  /** Ejecuta `fn` dentro de una transacción. Si lanza, se hace ROLLBACK. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly kind: 'postgres' | 'pglite';
}

// bigint (count, bigserial) como número
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

/** Identificador arbitrario del candado que serializa la creación/migración del esquema. */
const SCHEMA_LOCK_ID = 7_302_215;

async function createPostgres(url: string): Promise<Db> {
  const pool = new pg.Pool({
    connectionString: url,
    // En funciones serverless cada instancia abre su propio pool: pocas conexiones por instancia.
    max: config.onVercel ? 3 : 10,
    idleTimeoutMillis: config.onVercel ? 10_000 : 30_000,
    connectionTimeoutMillis: 15_000,
  });
  // Un cliente inactivo que se cae (p. ej. Neon suspendido) no debe tumbar el proceso.
  pool.on('error', (err) => console.error('PostgreSQL:', err.message));
  const wrap = (c: { query: (s: string, p?: unknown[]) => Promise<pg.QueryResult> }): Queryable => ({
    async query(sql, params) {
      const r = await c.query(sql, params as unknown[]);
      return { rows: r.rows, rowCount: r.rowCount ?? r.rows.length };
    },
  });
  // Varias instancias pueden arrancar a la vez: un candado evita que apliquen el esquema en paralelo.
  // Es un candado de transacción (se libera solo con COMMIT/ROLLBACK), así funciona también a
  // través de poolers en modo transacción como el de Neon, donde un candado de sesión quedaría
  // retenido en otra conexión del servidor.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_LOCK_ID]);
    await client.query(SCHEMA);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
  return {
    kind: 'postgres',
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/**
 * PGlite es PostgreSQL real compilado a WASM. Se usa solo cuando no hay
 * DATABASE_URL, para poder desarrollar sin instalar nada.
 */
async function createPglite(dir: string): Promise<Db> {
  // Import dinámico: en producción con DATABASE_URL (y en Vercel) PGlite no se carga nunca.
  const { PGlite } = await import('@electric-sql/pglite');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  await db.exec(SCHEMA);
  const wrap = (c: { query: (s: string, p?: unknown[]) => Promise<any> }): Queryable => ({
    async query(sql, params) {
      const r = await c.query(sql, params as unknown[]);
      // En SELECT, PGlite reporta affectedRows = 0: se usa el número de filas devueltas.
      return { rows: r.rows, rowCount: r.rows.length > 0 ? r.rows.length : (r.affectedRows ?? 0) };
    },
  });
  return {
    kind: 'pglite',
    ...wrap(db),
    tx: (fn) => db.transaction((t) => fn(wrap(t))),
    close: () => db.close(),
  };
}

export async function connectDb(): Promise<Db> {
  if (config.databaseUrl) return createPostgres(config.databaseUrl);
  return createPglite(path.join(config.dataDir, 'pglite'));
}
