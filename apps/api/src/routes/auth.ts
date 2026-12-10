import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { OrganizerDTO } from '@quorum/shared';
import { emailEnabled } from '../config.js';
import type { Db } from '../db/index.js';
import { langOf } from '../i18n.js';
import { clearSession, setSession, validSessionId } from '../lib/auth.js';
import { sha256 } from '../lib/codes.js';
import { HttpError, asyncHandler, parse, sendError } from '../lib/http.js';
import { publicBaseUrl, resetPasswordMail, sendMail } from '../lib/mail.js';

const emailField = z.string().trim().toLowerCase().email('v_email').max(160);

const registerSchema = z.object({
  orgName: z.string().trim().min(2, 'v_org_short').max(80),
  email: emailField,
  password: z.string().min(8, 'v_password_short').max(100),
  acceptTerms: z.literal(true, { error: 'v_terms' }),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'v_password_required').max(100),
});

const forgotSchema = z.object({ email: emailField });

const resetSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/, 'reset_invalid'),
  password: z.string().min(8, 'v_password_short').max(100),
});

// Hash falso para igualar tiempos cuando el correo no existe.
const DUMMY_HASH = bcrypt.hashSync('quorum-dummy-password', 10);
const RESET_TTL_MS = 60 * 60 * 1000;

interface OrganizerRow {
  id: string;
  email: string;
  org_name: string;
  password_hash: string;
  token_version: number;
}

const toDto = (r: OrganizerRow): OrganizerDTO => ({ id: r.id, email: r.email, orgName: r.org_name });

export function authRouter(db: Db): Router {
  const router = Router();

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => sendError(req, res, 429, 'rate_limited'),
  });
  // Solicitar correos de recuperación cuenta siempre (aunque funcionen) para no permitir spam.
  const forgotLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => sendError(req, res, 429, 'rate_limited'),
  });

  router.post(
    '/register',
    limiter,
    asyncHandler(async (req, res) => {
      const data = parse(registerSchema, req.body);
      const exists = await db.query('SELECT 1 FROM organizers WHERE email = $1', [data.email]);
      if (exists.rowCount > 0) throw new HttpError(409, 'email_taken');

      const id = crypto.randomUUID();
      const passwordHash = await bcrypt.hash(data.password, 10);
      await db.query(
        `INSERT INTO organizers (id, email, password_hash, org_name, terms_accepted_at)
         VALUES ($1, $2, $3, $4, now())`,
        [id, data.email, passwordHash, data.orgName],
      );
      setSession(res, id, 0);
      res.status(201).json({ id, email: data.email, orgName: data.orgName } satisfies OrganizerDTO);
    }),
  );

  router.post(
    '/login',
    limiter,
    asyncHandler(async (req, res) => {
      const data = parse(loginSchema, req.body);
      const r = await db.query<OrganizerRow>(
        'SELECT id, email, org_name, password_hash, token_version FROM organizers WHERE email = $1',
        [data.email],
      );
      const row = r.rows[0];
      const ok = await bcrypt.compare(data.password, row?.password_hash ?? DUMMY_HASH);
      if (!row || !ok) throw new HttpError(401, 'bad_credentials');
      setSession(res, row.id, row.token_version);
      res.json(toDto(row));
    }),
  );

  router.post('/logout', (_req, res) => {
    clearSession(res);
    res.status(204).end();
  });

  router.get(
    '/me',
    asyncHandler(async (req, res) => {
      const id = await validSessionId(req, db);
      if (!id) {
        clearSession(res);
        throw new HttpError(401, 'not_authenticated');
      }
      const r = await db.query<OrganizerRow>(
        'SELECT id, email, org_name, password_hash, token_version FROM organizers WHERE id = $1',
        [id],
      );
      res.json(toDto(r.rows[0]!));
    }),
  );

  // Solicitar el enlace de recuperación. Responde igual exista o no el correo.
  router.post(
    '/forgot',
    forgotLimiter,
    asyncHandler(async (req, res) => {
      const { email } = parse(forgotSchema, req.body);
      if (!emailEnabled) throw new HttpError(503, 'email_disabled');

      const lang = langOf(req);
      const r = await db.query<{ id: string }>('SELECT id FROM organizers WHERE email = $1', [email]);
      const row = r.rows[0];
      if (row) {
        const token = crypto.randomBytes(32).toString('hex');
        await db.query(
          'INSERT INTO password_resets (id, organizer_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
          [crypto.randomUUID(), row.id, sha256(token), new Date(Date.now() + RESET_TTL_MS)],
        );
        const link = `${publicBaseUrl(req)}/admin/restablecer?token=${token}`;
        // Sin await: el tiempo de respuesta no revela si el correo existe.
        sendMail(resetPasswordMail(lang, email, link)).catch((e) => console.error('No se pudo enviar el correo:', e));
      }
      res.json({ ok: true });
    }),
  );

  // Cambiar la contraseña con el token del correo. Cierra todas las sesiones abiertas.
  router.post(
    '/reset',
    limiter,
    asyncHandler(async (req, res) => {
      const { token, password } = parse(resetSchema, req.body);
      const passwordHash = await bcrypt.hash(password, 10);
      const tokenHash = sha256(token);

      const ok = await db.tx(async (q) => {
        const found = await q.query<{ id: string; organizer_id: string }>(
          `SELECT id, organizer_id FROM password_resets
           WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
           FOR UPDATE`,
          [tokenHash, new Date()],
        );
        const reset = found.rows[0];
        if (!reset) return false;
        await q.query('UPDATE organizers SET password_hash = $2, token_version = token_version + 1 WHERE id = $1', [
          reset.organizer_id,
          passwordHash,
        ]);
        await q.query('DELETE FROM password_resets WHERE organizer_id = $1', [reset.organizer_id]);
        return true;
      });
      if (!ok) throw new HttpError(400, 'reset_invalid');
      clearSession(res);
      res.json({ ok: true });
    }),
  );

  return router;
}
