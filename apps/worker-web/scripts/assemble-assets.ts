#!/usr/bin/env node
/**
 * Copies the built `@diary/web` SPA and this package's `_headers` into `public-assets/`, which
 * Vite + `@cloudflare/vite-plugin` copies straight into `.cloudflare/output/v1/` static assets.
 * `--allow-missing` lets `cf dev` start before the SPA is built.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.resolve(packageDir, '../web/dist');
const outDir = path.join(packageDir, 'public-assets');
const isMissingAllowed = process.argv.includes('--allow-missing');

if (!existsSync(path.join(webDir, 'index.html'))) {
  const message = `@diary/web is not built (missing ${path.relative(packageDir, webDir)}/index.html). Run \`pnpm -F @diary/web build\`.`;
  if (!isMissingAllowed) throw new Error(message);
  console.warn(`Warning: ${message}`);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
if (existsSync(webDir)) cpSync(webDir, outDir, { recursive: true });
copyFileSync(path.join(packageDir, '_headers'), path.join(outDir, '_headers'));
console.log('Assembled @diary/web and _headers into public-assets/.');
