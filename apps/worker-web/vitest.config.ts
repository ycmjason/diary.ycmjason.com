import { defineConfig } from 'vitest/config';

// Separate from `vite.config.ts` so Node unit tests do not load `@cloudflare/vite-plugin` / workerd.
export default defineConfig({});
