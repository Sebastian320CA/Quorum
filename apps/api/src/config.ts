import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(here, '..');

const isProd = process.env.NODE_ENV === 'production';
const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(apiRoot, '.data'));

/**
 * Secretos:
 * - En producción deben venir del entorno (JWT_SECRET y CODE_PEPPER).
 * - En desarrollo se generan una vez y se guardan en .data/secrets.json para que
 *   los códigos ya emitidos sigan siendo válidos al reiniciar el servidor.
 */
function loadSecrets(): { jwtSecret: string; codePepper: string } {
  const envJwt = process.env.JWT_SECRET;
  const envPepper = process.env.CODE_PEPPER;
  if (envJwt && envPepper) return { jwtSecret: envJwt, codePepper: envPepper };

  if (isProd) {
    console.error('Falta JWT_SECRET o CODE_PEPPER. Son obligatorios en producción.');
    process.exit(1);
  }

  const file = path.join(dataDir, 'secrets.json');
  let stored: { jwtSecret?: string; codePepper?: string } = {};
  try {
    stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    /* primera ejecución */
  }
  const secrets = {
    jwtSecret: envJwt ?? stored.jwtSecret ?? crypto.randomBytes(48).toString('hex'),
    codePepper: envPepper ?? stored.codePepper ?? crypto.randomBytes(48).toString('hex'),
  };
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  return secrets;
}

const secrets = loadSecrets();

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL || undefined,
  dataDir,
  jwtSecret: secrets.jwtSecret,
  codePepper: secrets.codePepper,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 0,
  webDist: path.resolve(process.env.WEB_DIST ?? path.join(apiRoot, '..', 'web', 'dist')),
  /** URL pública de la web (para los enlaces de los correos). Obligatoria en producción si hay SMTP. */
  appUrl: process.env.APP_URL?.replace(/\/+$/, '') || undefined,
  smtpUrl: process.env.SMTP_URL || undefined,
  mailFrom: process.env.MAIL_FROM || 'Quorum <no-reply@localhost>',
  contactEmail: process.env.CONTACT_EMAIL || undefined,
  operatorName: process.env.OPERATOR_NAME || undefined,
};

if (config.isProd && config.smtpUrl && !config.appUrl) {
  console.error('Con SMTP_URL en producción también debes definir APP_URL (por ejemplo https://votaciones.midominio.com).');
  process.exit(1);
}

/** En producción solo hay correo si hay SMTP. En desarrollo se imprime en consola. */
export const emailEnabled = Boolean(config.smtpUrl) || !config.isProd;
