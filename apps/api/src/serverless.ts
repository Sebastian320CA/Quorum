import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from './app.js';
import { configError } from './config.js';
import { connectDb } from './db/index.js';

/**
 * Entrada para plataformas serverless (Vercel). Cada instancia conecta a la base una sola vez
 * y reutiliza la app entre solicitudes. Si falla la configuración o la conexión, responde 503 con
 * el motivo en vez de tumbar la función (FUNCTION_INVOCATION_FAILED).
 */
let appPromise: Promise<Express> | null = null;

function getApp(): Promise<Express> {
  if (configError) return Promise.reject(new Error(configError));
  appPromise ??= connectDb()
    .then((db) => createApp(db))
    .catch((err) => {
      appPromise = null; // reintentar en la próxima solicitud
      throw err;
    });
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    app(req as Parameters<Express>[0], res as Parameters<Express>[1]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Quorum no pudo iniciar:', message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    // Errores de configuración se muestran tal cual (no contienen secretos); los de conexión, resumidos.
    const detail = configError ?? 'No se pudo conectar a la base de datos. Revisa DATABASE_URL. (Database connection failed.)';
    res.end(JSON.stringify({ error: detail, code: 'server_not_configured' }));
  }
}
