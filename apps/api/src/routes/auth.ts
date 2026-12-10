import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { OrganizerDTO } from '@quorum/shared';
import type { Db } from '../db/index.js';
import { clearSession, readSession, setSession } from '../lib/auth.js';
import { HttpError, asyncHandler, parse } from '../lib/http.js';

const registerSchema = z.object({
  orgName: z.string().trim().min(2, 'El nombre de la organización es muy corto').max(80),
  email: z.string().trim().toLowerCase().email('Correo no válido').max(160),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo no válido'),
  password: z.string().min(1, 'Escribe tu contraseña').max(100),
});

// Hash falso para igualar tiempos cuando el correo no existe.
const DUMMY_HASH = bcrypt.hashSync('quorum-dummy-password', 10);

interface OrganizerRow {
  id: string;
  email: string;
  org_name: string;
  password_hash: string;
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
    message: { error: 'Demasiados intentos. Espera unos minutos.', code: 'rate_limited' },
  });

  router.post(
    '/register',
    limiter,
    asyncHandler(async (req, res) => {
      const data = parse(registerSchema, req.body);
      const exists = await db.query('SELECT 1 FROM organizers WHERE email = $1', [data.email]);
      if (exists.rowCount > 0) throw new HttpError(409, 'Ya existe una cuenta con ese correo', 'email_taken');

      const id = crypto.randomUUID();
      const passwordHash = await bcrypt.hash(data.password, 10);
      await db.query(
        'INSERT INTO organizers (id, email, password_hash, org_name) VALUES ($1, $2, $3, $4)',
        [id, data.email, passwordHash, data.orgName],
      );
      setSession(res, id);
      res.status(201).json({ id, email: data.email, orgName: data.orgName } satisfies OrganizerDTO);
    }),
  );

  router.post(
    '/login',
    limiter,
    asyncHandler(async (req, res) => {
      const data = parse(loginSchema, req.body);
      const r = await db.query<OrganizerRow>(
        'SELECT id, email, org_name, password_hash FROM organizers WHERE email = $1',
        [data.email],
      );
      const row = r.rows[0];
      const ok = await bcrypt.compare(data.password, row?.password_hash ?? DUMMY_HASH);
      if (!row || !ok) throw new HttpError(401, 'Correo o contraseña incorrectos', 'bad_credentials');
      setSession(res, row.id);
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
      const id = readSession(req);
      if (!id) throw new HttpError(401, 'No autenticado', 'unauthorized');
      const r = await db.query<OrganizerRow>(
        'SELECT id, email, org_name, password_hash FROM organizers WHERE id = $1',
        [id],
      );
      if (!r.rows[0]) {
        clearSession(res);
        throw new HttpError(401, 'No autenticado', 'unauthorized');
      }
      res.json(toDto(r.rows[0]));
    }),
  );

  return router;
}
