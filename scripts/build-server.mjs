import { build } from 'esbuild';

await build({
  entryPoints: ['server/index.ts'],
  outfile: 'electron/build/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  logLevel: 'warning',
});
console.log('server → electron/build/server.mjs');
