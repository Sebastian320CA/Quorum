// Empaqueta la API en dist/index.js. Las dependencias de npm quedan externas;
// solo el paquete interno @quorum/shared (TypeScript) se incluye en el bundle.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const shared = JSON.parse(readFileSync(new URL('../../../packages/shared/package.json', import.meta.url), 'utf8'));
const externals = Object.keys(pkg.dependencies ?? {}).filter((d) => d !== shared.name);

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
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
console.log('API compilada en dist/index.js');
