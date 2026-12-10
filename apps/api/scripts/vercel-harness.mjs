// Sirve por HTTP la función que genera `vercel build`, para probarla fuera de Vercel.
//   FUNC_DIR=/ruta/a/index.func PORT=4000 node scripts/vercel-harness.mjs
// Copia antes la función a una carpeta aislada (cp -rL) para que Node no resuelva
// dependencias desde el repositorio y la prueba refleje lo que de verdad se despliega.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.env.FUNC_DIR;
if (!dir) {
  console.error('Define FUNC_DIR con la carpeta de la función (…/functions/api/index.func).');
  process.exit(1);
}
const { default: handler } = await import(pathToFileURL(path.join(dir, 'api', 'index.js')).href);
http
  .createServer((req, res) => handler(req, res))
  .listen(process.env.PORT ?? 4000, () => console.log('vercel harness listening'));
