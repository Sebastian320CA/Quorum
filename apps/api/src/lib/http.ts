import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import { isMessageKey, langOf, tr, type MessageKey } from '../i18n.js';

/**
 * Error HTTP con una clave de mensaje (ver i18n.ts). El texto se traduce al
 * idioma del cliente al responder; la clave también viaja como `code`.
 */
export class HttpError extends Error {
  constructor(
    public status: number,
    public key: MessageKey,
    public detail?: string,
  ) {
    super(key);
  }
}

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/** Los mensajes de los esquemas zod son claves del catálogo (v_*). */
export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '';
    throw new HttpError(400, isMessageKey(message) ? message : 'invalid_input');
  }
  return result.data;
}

export function sendError(req: Request, res: Response, status: number, key: MessageKey) {
  res.status(status).json({ error: tr(langOf(req), key), code: key });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    const error = tr(langOf(req), err.key) + (err.detail ? ` ${err.detail}` : '');
    res.status(err.status).json({ error, code: err.key });
    return;
  }
  if (err instanceof ZodError) {
    sendError(req, res, 400, 'invalid_input');
    return;
  }
  // body-parser: JSON mal formado
  if (typeof err === 'object' && err && 'status' in err && (err as { status: number }).status === 400) {
    sendError(req, res, 400, 'bad_request');
    return;
  }
  console.error(err);
  sendError(req, res, 500, 'internal');
}
