/**
 * Bundle every Lambda entry with esbuild to prove that all imports resolve and
 * the code is valid for Node.js 20. Output: backend/dist/*.cjs (a check only;
 * SAM packages src/ directly and installs dependencies from src/package.json).
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

await build({
  entryPoints: {
    donations: `${root}src/handlers/donations.mjs`,
    requests: `${root}src/handlers/requests.mjs`,
    deliveries: `${root}src/handlers/deliveries.mjs`,
    dashboard: `${root}src/handlers/dashboard.mjs`,
  },
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outdir: `${root}dist`,
  external: ['@aws-sdk/*'],
  logLevel: 'info',
});
