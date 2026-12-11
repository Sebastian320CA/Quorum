import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from './app.js';
import { config, configError } from './config.js';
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
    const detail = configError ?? describeDbError(err);
    res.end(JSON.stringify({ error: detail, code: 'server_not_configured' }));
  }
}

/** Explica por qué falló la conexión sin exponer la cadena ni la contraseña. */
function describeDbError(err: unknown): string {
  const e = err as { code?: string; message?: string };
  const code = e?.code ?? '';
  const msg = String(e?.message ?? '');
  const base = 'No se pudo conectar a la base de datos. Revisa DATABASE_URL.';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN')
    return `${base} No se encontró el servidor "${receivedHost()}" [${code}]: el host de la cadena es incorrecto o está incompleto. (Database host not found.)`;
  if (code === '28P01' || /password authentication failed/i.test(msg))
    return `${base} Usuario o contraseña incorrectos: vuelve a copiar la cadena con "Show password". (Wrong user or password.)`;
  if (code === '3D000') return `${base} La base de datos indicada no existe. (Database does not exist.)`;
  if (code === 'ETIMEDOUT' || code === 'ECONNREFUSED' || /timeout/i.test(msg))
    return `${base} El servidor no respondió. Vuelve a intentarlo en unos segundos. (Database did not respond.)`;
  if (/ssl|certificate|tls/i.test(msg)) return `${base} Falló la conexión segura (SSL). (SSL error.)`;
  return `${base} Detalle: ${redact(msg) || 'sin mensaje'}${code ? ` [${code}]` : ''}`;
}

/** Quita la cadena de conexión y la contraseña de un mensaje antes de mostrarlo. */
function redact(message: string): string {
  let out = message;
  const url = config.databaseUrl;
  if (url) {
    out = out.split(url).join('[DATABASE_URL]');
    try {
      const pwd = decodeURIComponent(new URL(url).password);
      if (pwd) out = out.split(pwd).join('***');
    } catch {
      /* URL no parseable: ya se validó antes */
    }
  }
  return out.replace(/postgres(ql)?:\/\/[^\s'"]+/gi, '[url]').slice(0, 220);
}

/** Host de DATABASE_URL tal como lo recibe la app (sin usuario ni contraseña), para diagnosticar. */
function receivedHost(): string {
  const url = config.databaseUrl;
  if (!url) return '(vacío)';
  try {
    return new URL(url).host || '(vacío)';
  } catch {
    return '(no se pudo leer la URL)';
  }
}
