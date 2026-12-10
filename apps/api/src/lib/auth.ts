import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from './http.js';

export const COOKIE_NAME = 'quorum_session';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

declare module 'express-serve-static-core' {
  interface Request {
    organizerId?: string;
  }
}

export function setSession(res: Response, organizerId: string) {
  const token = jwt.sign({ sub: organizerId }, config.jwtSecret, { expiresIn: '7d' });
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

export function readSession(req: Request): string | null {
  const token = req.cookies?.[COOKIE_NAME];
  if (typeof token !== 'string') return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const id = readSession(req);
  if (!id) return next(new HttpError(401, 'Inicia sesión para continuar', 'unauthorized'));
  req.organizerId = id;
  next();
};
