// Empaqueta la API. Las dependencias de npm quedan externas; solo el paquete interno
// @quorum/shared (TypeScript) se incluye en el bundle.
//   dist/index.js       servidor normal (npm start, Docker)
//   dist/serverless.js  manejador para Vercel (lo importa api/index.js)
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const shared = JSON.parse(readFileSync(new URL('../../../packages/shared/package.json', import.meta.url), 'utf8'));
const externals = Object.keys(pkg.dependencies ?? {}).filter((d) => d !== shared.name);

await build({
  entryPoints: { index: 'src/index.ts', serverless: 'src/serverless.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  external: externals,
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});
console.log('API compilada en dist/index.js y dist/serverless.js');
