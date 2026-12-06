import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

const workerPort = Number(process.env.DIARY_WORKER_PORT ?? 8787);

export default defineConfig({
  // Populated by `scripts/assemble-assets.ts` from `../web/dist` and `./_headers`.
  publicDir: 'public-assets',
  plugins: [cloudflare()],
  server: {
    port: workerPort,
    strictPort: true,
  },
});
