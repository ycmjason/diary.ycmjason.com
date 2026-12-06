#!/usr/bin/env node
/**
 * Manual deploy helper (normal releases deploy through Cloudflare Workers Builds on push to `main`).
 * Builds and assembles `@diary/web` (mapping `POSTHOG_*` from baymutt to `VITE_POSTHOG_*`), then
 * runs `cf build` + `cf deploy --prebuilt --secrets-file <tmp>` under varlock + baymutt, keeping
 * `OPENROUTER_API_KEY` off argv and cleaning up the `0600` temp file unconditionally.
 *
 * Pass `--mode bootstrap` only for initial pre-cutover Worker provisioning without attaching
 * `diary.ycmjason.com` (once attached, `cf` keeps existing custom domains).
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERSONAL_ACCOUNT_ID } from '../cloudflare.config.ts';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const modeIndex = args.indexOf('--mode');
const mode = modeIndex >= 0 ? (args[modeIndex + 1] ?? 'production') : 'production';
const apiKey = process.env.OPENROUTER_API_KEY?.trim();

if (!apiKey) {
  throw new Error(
    'OPENROUTER_API_KEY is missing. Run via `pnpm -F @diary/worker-web run deploy` (varlock + baymutt).',
  );
}

const tempDir = mkdtempSync(path.join(tmpdir(), 'diary-deploy-'));
const secretsPath = path.join(tempDir, 'secrets.json');

try {
  writeFileSync(secretsPath, JSON.stringify({ OPENROUTER_API_KEY: apiKey }), { mode: 0o600 });
  chmodSync(secretsPath, 0o600);

  const deployToken = process.env.CLOUDFLARE_DEPLOY_TOKEN?.trim();
  const posthogKey = process.env.POSTHOG_KEY?.trim() || process.env.VITE_POSTHOG_KEY?.trim();
  const posthogHost = process.env.POSTHOG_HOST?.trim() || process.env.VITE_POSTHOG_HOST?.trim();
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    CI: 'true',
    CLOUDFLARE_ACCOUNT_ID: PERSONAL_ACCOUNT_ID,
    ...(deployToken ? { CLOUDFLARE_API_TOKEN: deployToken } : {}),
    ...(posthogKey ? { VITE_POSTHOG_KEY: posthogKey } : {}),
    ...(posthogHost ? { VITE_POSTHOG_HOST: posthogHost } : {}),
  };

  const { OPENROUTER_API_KEY: _omittedApiKey, ...assembleEnv } = childEnv;
  execFileSync('pnpm', ['run', 'assemble'], {
    cwd: packageDir,
    env: assembleEnv,
    stdio: 'inherit',
  });
  execFileSync('pnpm', ['exec', 'cf', 'build', '--mode', mode], {
    cwd: packageDir,
    env: childEnv,
    stdio: 'inherit',
  });
  execFileSync(
    'pnpm',
    ['exec', 'cf', 'deploy', '--mode', mode, '--prebuilt', '--secrets-file', secretsPath],
    {
      cwd: packageDir,
      env: childEnv,
      stdio: 'inherit',
    },
  );
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
