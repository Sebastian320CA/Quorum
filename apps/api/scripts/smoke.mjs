// Prueba de humo de extremo a extremo. Levanta la API, recorre los flujos principales
// y sale con código 1 si algo falla.
//
//   npm run smoke -w @quorum/api                    # usa tsx y PGlite
//   DATABASE_URL=postgres://... npm run smoke ...   # contra PostgreSQL real
//   SMOKE_DIST=1 npm run smoke ...                  # contra el build (dist/index.js)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = process.env.SMOKE_PORT ?? '4500';
const BASE = `http://localhost:${PORT}/api`;
const apiDir = path.resolve(new URL('..', import.meta.url).pathname);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quorum-smoke-'));

let log = '';
// SMOKE_CMD permite probar otra entrada, p. ej. la función que genera `vercel build`.
const cmd = process.env.SMOKE_CMD
  ? [process.env.SMOKE_CMD.split(' ')[0], process.env.SMOKE_CMD.split(' ').slice(1)]
  : process.env.SMOKE_DIST
    ? ['node', ['dist/index.js']]
    : ['npx', ['tsx', 'src/index.ts']];
const server = spawn(cmd[0], cmd[1], {
  cwd: apiDir,
  env: { ...process.env, PORT, DATA_DIR: dataDir, NODE_ENV: 'development' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const failures = [];
function check(name, ok, extra = '') {
  if (ok) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL ${name} ${extra}`);
  }
}

/** Cliente HTTP con jar de cookies propio (una "persona"). */
function client(lang = 'en') {
  const jar = new Map();
  return async (method, p, body, headers = {}) => {
    const res = await fetch(BASE + p, {
      method,
      headers: {
        'X-Lang': lang,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      const [k, ...v] = pair.split('=');
      const val = v.join('=');
      if (val) jar.set(k, val);
      else jar.delete(k);
    }
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? await res.json().catch(() => null) : null;
    return { status: res.status, data, res, type };
  };
}

async function main() {
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch(BASE + '/health')).ok) break;
    } catch {
      /* aún arrancando */
    }
    await sleep(500);
  }

  const org = client('en');
  const iso = (ms) => new Date(Date.now() + ms).toISOString();

  console.log('Config y registro');
  let r = await org('GET', '/public/config');
  check('config pública', r.status === 200 && typeof r.data.emailEnabled === 'boolean');

  r = await org('POST', '/auth/register', { orgName: 'Acme', email: 'Admin@Acme.com', password: 'supersecret1' });
  check('registro sin aceptar términos -> 400 v_terms', r.status === 400 && r.data.code === 'v_terms', JSON.stringify(r.data));
  r = await org('POST', '/auth/register', { orgName: 'Acme', email: 'Admin@Acme.com', password: 'supersecret1', acceptTerms: true });
  check('registro -> 201', r.status === 201, JSON.stringify(r.data));
  r = await org('POST', '/auth/register', { orgName: 'Acme', email: 'admin@acme.com', password: 'supersecret1', acceptTerms: true });
  check('correo duplicado -> 409', r.status === 409);
  r = await client()('POST', '/auth/login', { email: 'admin@acme.com', password: 'wrongwrong' });
  check('login incorrecto -> 401 (en)', r.status === 401 && /Incorrect/.test(r.data.error));
  r = await client('es')('POST', '/auth/login', { email: 'admin@acme.com', password: 'wrongwrong' });
  check('login incorrecto -> 401 (es)', r.status === 401 && /incorrectos/.test(r.data.error));
  r = await client()('GET', '/admin/elections');
  check('panel sin sesión -> 401', r.status === 401);

  console.log('Votación con dos cargos');
  const body = {
    title: 'Student council 2027',
    description: 'Two seats',
    startsAt: iso(-60_000),
    endsAt: iso(3_600_000),
    voterCount: 3,
    positions: [
      { title: 'President', description: '', candidates: [{ name: 'Ana', description: '' }, { name: 'Luis', description: '' }] },
      { title: 'Treasurer', description: '', candidates: [{ name: 'Eva', description: '' }] },
    ],
  };
  r = await org('POST', '/admin/elections', { ...body, positions: [] });
  check('sin cargos -> 400', r.status === 400 && r.data.code === 'v_positions_min');
  r = await org('POST', '/admin/elections', body);
  check('crear votación -> 201 con 3 códigos', r.status === 201 && r.data.codes?.length === 3, JSON.stringify(r.data));
  const { id, slug, codes } = r.data;

  r = await org('GET', `/admin/elections/${id}`);
  check('detalle: 2 cargos, sin resultados, cadena íntegra', r.data.positions?.length === 2 && r.data.results === null && r.data.auditValid === true);
  check('etiqueta derivada de cargos', r.data.position === 'President · Treasurer');
  const pres = r.data.positions.find((p) => p.title === 'President');
  const tre = r.data.positions.find((p) => p.title === 'Treasurer');
  const ana = pres.candidates.find((c) => c.name === 'Ana').id;
  const luis = pres.candidates.find((c) => c.name === 'Luis').id;
  const eva = tre.candidates[0].id;

  const pub = client('en');
  r = await pub('GET', `/public/elections/${slug}/results`);
  check('resultados ocultos mientras está abierta -> 403', r.status === 403 && r.data.code === 'results_hidden');
  r = await pub('GET', `/public/elections/${slug}/report.pdf`);
  check('acta no disponible antes del cierre -> 409', r.status === 409 && r.data.code === 'report_not_ready');

  r = await pub('POST', '/public/vote', { code: codes[0], choices: [{ positionId: pres.id, candidateId: ana }] });
  check('papeleta incompleta -> 400', r.status === 400 && r.data.code === 'ballot_incomplete');
  r = await pub('POST', '/public/vote', {
    code: codes[0],
    choices: [{ positionId: pres.id, candidateId: eva }, { positionId: tre.id, candidateId: eva }],
  });
  check('candidato de otro cargo -> 400', r.status === 400 && r.data.code === 'bad_option');
  r = await pub('POST', '/public/vote/lookup', { code: codes[0] });
  check('el código sigue sin usar tras un error', r.status === 200 && r.data.status === 'open');

  r = await pub('POST', '/public/vote', {
    code: codes[0],
    choices: [{ positionId: pres.id, candidateId: ana }, { positionId: tre.id, candidateId: eva }],
  });
  check('voto 1 (Ana + Eva) -> 201', r.status === 201 && /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(r.data.receipt));
  const receipt = r.data.receipt;
  r = await pub('POST', '/public/vote', {
    code: codes[1],
    choices: [{ positionId: pres.id, candidateId: luis }, { positionId: tre.id, candidateId: null }],
  });
  check('voto 2 (Luis + blanco) -> 201', r.status === 201);
  r = await pub('POST', '/public/vote', {
    code: codes[0],
    choices: [{ positionId: pres.id, candidateId: ana }, { positionId: tre.id, candidateId: eva }],
  });
  check('reutilizar código -> 409', r.status === 409 && r.data.code === 'code_used');

  const racers = await Promise.all(
    [1, 2, 3].map(() =>
      client()('POST', '/public/vote', {
        code: codes[2],
        choices: [{ positionId: pres.id, candidateId: ana }, { positionId: tre.id, candidateId: eva }],
      }),
    ),
  );
  const statuses = racers.map((x) => x.status).sort();
  check('3 solicitudes simultáneas con un código: solo una pasa', statuses.filter((s) => s === 201).length === 1 && statuses.filter((s) => s === 409).length === 2, statuses.join(','));

  r = await pub('GET', `/public/elections/${slug}`);
  check('participación 3/3', r.data.usedCodes === 3 && r.data.totalCodes === 3);

  console.log('Códigos por correo');
  r = await org('POST', `/admin/elections/${id}/invite`, { emails: ['ok@example.com', 'mal-formato'] });
  check('correo inválido -> 400', r.status === 400 && r.data.code === 'v_emails_invalid' && /mal-formato/.test(r.data.error));
  const before = log.length;
  r = await org('POST', `/admin/elections/${id}/invite`, { emails: ['uno@example.com', 'DOS@example.com', 'uno@example.com'], lang: 'es', timeZone: 'America/Bogota' });
  check('invitar 2 correos (se quita el duplicado) -> 201', r.status === 201 && r.data.sent === 2 && r.data.failed.length === 0, JSON.stringify(r.data));
  const mails = log.slice(before).split('[correo de desarrollo]').filter((m) => m.includes('Para:'));
  const invited = mails.map((m) => ({ to: /Para: (\S+)/.exec(m)?.[1], code: /([A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4})/.exec(m)?.[1], text: m }));
  check('se enviaron 2 correos con código', invited.length === 2 && invited.every((m) => m.code));
  check('el correo va en español con la zona horaria', /Tu código para votar/.test(mails[0]) && /Las urnas abren:/.test(mails[0]));
  r = await pub('POST', '/public/vote/lookup', { code: invited[0].code });
  check('el código del correo es válido', r.status === 200);
  r = await pub('GET', `/public/elections/${slug}`);
  check('padrón crece a 5', r.data.totalCodes === 5, String(r.data.totalCodes));

  console.log('Cierre, resultados y acta');
  r = await org('POST', `/admin/elections/${id}/close`);
  check('cerrar urnas', r.status === 200);
  r = await pub('GET', `/public/elections/${slug}/results`);
  const rp = r.data?.results?.positions;
  const p1 = rp?.find((p) => p.title === 'President');
  const p2 = rp?.find((p) => p.title === 'Treasurer');
  check('President: Ana 2, Luis 1, ganador Ana', p1?.candidates.find((c) => c.name === 'Ana').votes === 2 && p1?.candidates.find((c) => c.name === 'Luis').votes === 1 && p1.winnerIds.length === 1, JSON.stringify(p1));
  check('Treasurer: Eva 2, blanco 1', p2?.candidates[0].votes === 2 && p2?.blankVotes === 1);
  check('3 papeletas, participación 3 de 5', r.data.results.ballotsCast === 3 && r.data.results.usedCodes === 3 && r.data.results.totalCodes === 5);

  r = await pub('POST', `/public/elections/${slug}/verify-receipt`, { receipt });
  check('comprobante verificado', r.status === 200 && r.data.included === true);
  r = await pub('POST', `/public/elections/${slug}/verify-receipt`, { receipt: 'AAAAA-AAAAA' });
  check('comprobante falso -> 404', r.status === 404);

  for (const lang of ['en', 'es']) {
    const pdf = await pub('GET', `/public/elections/${slug}/report.pdf?lang=${lang}&tz=America/Bogota`);
    const buf = Buffer.from(await pdf.res.arrayBuffer());
    check(`acta PDF (${lang}) válida`, pdf.status === 200 && pdf.type.includes('application/pdf') && buf.subarray(0, 5).toString() === '%PDF-' && buf.length > 2000, `${pdf.status} ${buf.length}`);
  }

  r = await org('GET', `/admin/elections/${id}`);
  const events = r.data.audit.map((e) => e.event);
  check('auditoría íntegra con cierre sellado', r.data.auditValid === true && events.includes('election_closed') && events.filter((e) => e === 'vote_cast').length === 3, events.join(','));

  console.log('Otro organizador');
  const other = client('en');
  await other('POST', '/auth/register', { orgName: 'Otra', email: 'otra@x.com', password: 'supersecret1', acceptTerms: true });
  r = await other('GET', `/admin/elections/${id}`);
  check('no ve votaciones ajenas -> 404', r.status === 404);

  console.log('Recuperar contraseña');
  const forgotUnknown = await client()('POST', '/auth/forgot', { email: 'nadie@acme.com' });
  const mark = log.length;
  const forgotKnown = await client()('POST', '/auth/forgot', { email: 'admin@acme.com' });
  check('respuesta idéntica exista o no el correo', forgotUnknown.status === 200 && forgotKnown.status === 200 && JSON.stringify(forgotUnknown.data) === JSON.stringify(forgotKnown.data));
  await sleep(500);
  const link = /restablecer\?token=([0-9a-f]{64})/.exec(log.slice(mark));
  check('llegó el enlace de recuperación', !!link);
  const token = link?.[1] ?? '';
  check('no se envía correo a cuentas inexistentes', !/nadie@acme.com/.test(log));

  r = await client()('POST', '/auth/reset', { token: 'a'.repeat(64), password: 'newpassword1' });
  check('token falso -> 400', r.status === 400 && r.data.code === 'reset_invalid');
  r = await client()('POST', '/auth/reset', { token, password: 'corta' });
  check('contraseña corta -> 400', r.status === 400 && r.data.code === 'v_password_short');
  r = await org('GET', '/admin/elections');
  check('sesión vigente antes del cambio', r.status === 200);
  r = await client()('POST', '/auth/reset', { token, password: 'newpassword1' });
  check('restablecer -> 200', r.status === 200, JSON.stringify(r.data));
  r = await org('GET', '/admin/elections');
  check('la sesión anterior queda invalidada -> 401', r.status === 401);
  r = await client()('POST', '/auth/reset', { token, password: 'otrapassword1' });
  check('el token no se puede reutilizar -> 400', r.status === 400);
  r = await client()('POST', '/auth/login', { email: 'admin@acme.com', password: 'supersecret1' });
  check('la contraseña vieja ya no sirve', r.status === 401);
  r = await client()('POST', '/auth/login', { email: 'admin@acme.com', password: 'newpassword1' });
  check('la contraseña nueva sirve', r.status === 200);
}

try {
  await main();
} catch (e) {
  failures.push('excepción: ' + e.message);
  console.log(e);
} finally {
  server.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
}

console.log(`\n${passed} correctas, ${failures.length} con error`);
if (failures.length) {
  console.log('Fallaron:\n - ' + failures.join('\n - '));
  console.log('\nÚltimas líneas del log del servidor:\n' + log.split('\n').slice(-15).join('\n'));
  process.exit(1);
}
