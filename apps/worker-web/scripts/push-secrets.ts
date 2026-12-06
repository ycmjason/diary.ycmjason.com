#!/usr/bin/env node
/**
 * Pushes the Worker's runtime secrets declared in `.env.schema` (`OPENROUTER_API_KEY`) to the
 * personal Cloudflare account via `cf workers secrets bulk`, using a temporary `0600` JSON file
 * that is always removed in `finally`. Never passes secret values on argv or prints them.
 *
 * Run via: `pnpm -F @diary/worker-web run secrets:push`
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERSONAL_ACCOUNT_ID, WORKER_NAME } from '../cloudflare.config.ts';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiKey = process.env.OPENROUTER_API_KEY?.trim();

if (!apiKey) {
  throw new Error(
    'OPENROUTER_API_KEY is missing. Run via `pnpm -F @diary/worker-web run secrets:push` (varlock + baymutt).',
  );
}

const tempDir = mkdtempSync(path.join(tmpdir(), 'diary-secrets-'));
const bodyPath = path.join(tempDir, 'secrets.json');

try {
  writeFileSync(
    bodyPath,
    JSON.stringify({
      secrets: {
        OPENROUTER_API_KEY: {
          name: 'OPENROUTER_API_KEY',
          type: 'secret_text',
          text: apiKey,
        },
      },
    }),
    { mode: 0o600 },
  );
  chmodSync(bodyPath, 0o600);

  const deployToken = process.env.CLOUDFLARE_DEPLOY_TOKEN?.trim();
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: PERSONAL_ACCOUNT_ID,
    ...(deployToken ? { CLOUDFLARE_API_TOKEN: deployToken } : {}),
  };

  // Discard stdout because Cloudflare's bulk-edit response schema can echo secret fields.
  execFileSync(
    'pnpm',
    [
      'exec',
      'cf',
      'workers',
      'secrets',
      'bulk-edit',
      '--worker',
      WORKER_NAME,
      '--body',
      `@${bodyPath}`,
    ],
    { cwd: packageDir, env: childEnv, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  console.log(`Updated runtime secrets on ${WORKER_NAME} (${PERSONAL_ACCOUNT_ID}).`);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
