import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import type { Queryable } from '../db/index.js';
import { HttpError } from './http.js';

export const COOKIE_NAME = 'quorum_session';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

declare module 'express-serve-static-core' {
  interface Request {
    organizerId?: string;
  }
}

/** `version` invalida todas las sesiones anteriores cuando se cambia la contraseña. */
export function setSession(res: Response, organizerId: string, version: number) {
  const token = jwt.sign({ sub: organizerId, v: version }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: SEVEN_DAYS_MS,
    path: '/',
  });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export function readSession(req: Request): { id: string; version: number } | null {
  const token = req.cookies?.[COOKIE_NAME];
  if (typeof token !== 'string') return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string') return null;
    return { id: payload.sub, version: typeof payload.v === 'number' ? payload.v : 0 };
  } catch {
    return null;
  }
}

/** Devuelve el id del organizador si la sesión es válida y su versión sigue vigente. */
export async function validSessionId(req: Request, q: Queryable): Promise<string | null> {
  const session = readSession(req);
  if (!session) return null;
  const r = await q.query<{ token_version: number }>('SELECT token_version FROM organizers WHERE id = $1', [
    session.id,
  ]);
  const row = r.rows[0];
  return row && row.token_version === session.version ? session.id : null;
}

export function requireAuth(q: Queryable): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    validSessionId(req, q)
      .then((id) => {
        if (!id) return next(new HttpError(401, 'unauthorized'));
        req.organizerId = id;
        next();
      })
      .catch(next);
  };
}
