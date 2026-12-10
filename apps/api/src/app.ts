import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import type { Db } from './db/index.js';
import { errorHandler } from './lib/http.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';

export function createApp(db: Db) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          // React usa atributos style="" para anchos de barras y el anillo.
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:'],
          'font-src': ["'self'"],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"],
        },
      },
      // HSTS solo cuando se sirve por HTTPS (COOKIE_SECURE=true); en http://localhost rompería el acceso.
      strictTransportSecurity: config.cookieSecure,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  // CSRF: las mutaciones solo aceptan JSON (un formulario de otro sitio no puede enviarlo
  // sin pasar por CORS) y la cookie de sesión es SameSite=Lax.
  app.use('/api', (req, res, next) => {
    const mutates = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0;
    if (mutates && hasBody && !req.is('application/json')) {
      res.status(415).json({ error: 'Content-Type debe ser application/json' });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, db: db.kind, time: new Date().toISOString() });
  });
  app.use('/api/auth', authRouter(db));
  app.use('/api/admin', adminRouter(db));
  app.use('/api/public', publicRouter(db));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'No encontrado' });
  });

  // En producción la API también sirve la web compilada.
  const indexHtml = path.join(config.webDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.webDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.sendFile(indexHtml);
    });
  }

  app.use(errorHandler);
  return app;
}
