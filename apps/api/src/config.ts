import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(here, '..');

/** Corriendo como función de Vercel (variable de sistema que Vercel define siempre). */
const onVercel = Boolean(process.env.VERCEL);
const isProd = process.env.NODE_ENV === 'production' || onVercel;
const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(apiRoot, '.data'));

/**
 * Problemas de configuración que impiden atender solicitudes. No se cierra el proceso aquí:
 * el servidor normal (index.ts) sale con error, y en Vercel la API responde 503 con el detalle
 * en lugar de fallar con FUNCTION_INVOCATION_FAILED.
 */
const problems: string[] = [];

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
    if (!envJwt) problems.push('Falta la variable JWT_SECRET (missing JWT_SECRET).');
    if (!envPepper) problems.push('Falta la variable CODE_PEPPER (missing CODE_PEPPER).');
    return { jwtSecret: '', codePepper: '' };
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

/**
 * Limpia errores típicos al pegar la cadena en un panel: espacios, comillas o el prefijo
 * `psql '...'` que copia Neon en algunos formatos.
 */
function cleanDatabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let v = raw.trim();
  v = v.replace(/^psql\s+/i, '').trim();
  v = v.replace(/^(['"])(.*)\1$/s, '$2').trim();
  // Un espacio o salto de línea nunca es válido en la URL: aparece al copiar texto partido en dos líneas.
  v = v.replace(/\s+/g, '');
  return v || undefined;
}

/**
 * Revisa la forma postgresql://usuario:contraseña@host/base sin incluir nunca sus valores en el
 * mensaje (un valor mal colocado puede ser la contraseña).
 */
function describeUrlShape(url: string): string | null {
  const expected = 'Formato esperado: postgresql://USUARIO:CONTRASEÑA@HOST/BASE?sslmode=require.';
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return `DATABASE_URL no tiene un formato de URL válido. ${expected} (malformed DATABASE_URL)`;
  }
  const missing: string[] = [];
  if (!u.username) missing.push('el usuario');
  if (!u.password) missing.push('la contraseña (debe ir después de "usuario:" y antes de "@")');
  if (!u.hostname.includes('.')) missing.push('un host válido después de "@" (por ejemplo ep-xxxx-pooler.region.aws.neon.tech)');
  if (u.pathname.replace(/\//g, '') === '') missing.push('el nombre de la base después de "/" (por ejemplo /neondb)');
  if (missing.length === 0) return null;
  return `DATABASE_URL está incompleta o mal armada: falta ${missing.join(', ')}. ${expected} Copia la cadena con "Copy snippet" en Neon en lugar de escribirla. (DATABASE_URL is incomplete or malformed.)`;
}

const databaseUrl = cleanDatabaseUrl(process.env.DATABASE_URL || process.env.POSTGRES_URL);
if (databaseUrl) {
  if (!/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    problems.push(
      'DATABASE_URL no es una cadena de PostgreSQL: debe empezar por postgresql:// (DATABASE_URL must start with postgresql://).',
    );
  } else if (/@ep-\.\.\.|TU_CLAVE|YOUR_PASSWORD|:CLAVE@|:password@/i.test(databaseUrl)) {
    problems.push(
      'DATABASE_URL todavía tiene el texto de ejemplo (ep-... o TU_CLAVE). Pega la cadena real que copia Neon con "Copy snippet" (DATABASE_URL still contains the example placeholder).',
    );
  } else if (/:\*{3,}@/.test(databaseUrl)) {
    problems.push(
      'La contraseña de DATABASE_URL está oculta (****). En Neon pulsa "Show password" y vuelve a copiar la cadena (the password in DATABASE_URL is masked).',
    );
  } else {
    const issue = describeUrlShape(databaseUrl);
    if (issue) problems.push(issue);
  }
}

/** En Vercel la URL de producción la da la plataforma; APP_URL sigue teniendo prioridad. */
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : undefined;

export const config = {
  isProd,
  onVercel,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl,
  dataDir,
  jwtSecret: secrets.jwtSecret,
  codePepper: secrets.codePepper,
  // Vercel siempre sirve por HTTPS y detrás de un proxy.
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : onVercel,
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : onVercel ? 1 : 0,
  webDist: path.resolve(process.env.WEB_DIST ?? path.join(apiRoot, '..', 'web', 'dist')),
  /** URL pública de la web (para los enlaces de los correos). */
  appUrl: (process.env.APP_URL || vercelUrl)?.replace(/\/+$/, '') || undefined,
  smtpUrl: process.env.SMTP_URL || undefined,
  mailFrom: process.env.MAIL_FROM || 'Quorum <no-reply@localhost>',
  contactEmail: process.env.CONTACT_EMAIL || undefined,
  operatorName: process.env.OPERATOR_NAME || undefined,
};

if (onVercel && !config.databaseUrl) {
  problems.push('Falta DATABASE_URL: en Vercel se necesita una base PostgreSQL externa, por ejemplo Neon (missing DATABASE_URL).');
}
if (config.isProd && config.smtpUrl && !config.appUrl) {
  problems.push('Con SMTP_URL en producción también debes definir APP_URL, por ejemplo https://votaciones.midominio.com.');
}

/** null si la configuración es válida. */
export const configError: string | null = problems.length ? problems.join(' ') : null;

/** En producción solo hay correo si hay SMTP. En desarrollo se imprime en consola. */
export const emailEnabled = Boolean(config.smtpUrl) || !config.isProd;
