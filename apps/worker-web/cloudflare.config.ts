import { bindings, defineConfig } from 'cf/config';

/**
 * The Cloudflare account to deploy to. Unset, `cf` uses the account its login or API token can
 * reach; `cf build` needs none.
 */
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
export const WORKER_NAME = 'ycmjason-diary-web';
export const PRODUCTION_DOMAIN = 'diary.ycmjason.com';

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8787',
  'http://127.0.0.1:8787',
].join(',');

export default defineConfig(({ mode }) => {
  const isProduction = mode === 'production';
  const isBootstrap = mode === 'bootstrap';

  return {
    ...(accountId ? { accountId } : {}),
    worker: {
      name: WORKER_NAME,
      entrypoint: './src/index.ts',
      // 2026-11-17+ enables Request.signal on incoming fetches so client disconnects abort upstream IO.
      compatibilityDate: '2026-12-01',
      compatibilityFlags: ['nodejs_compat'],
      assets: {
        notFoundHandling: 'single-page-application',
        runWorkerFirst: ['/api/*'],
      },
      // Production attaches the custom domain; `bootstrap` is strictly for initial pre-cutover
      // provisioning so the first Worker upload does not override the GitHub Pages DNS record.
      // Do not use `bootstrap` for post-cutover staging: `cf` keeps existing custom domains when
      // `domains` is omitted, so it still updates live `ycmjason-diary-web` traffic.
      ...(isProduction ? { domains: [PRODUCTION_DOMAIN] } : {}),
      workersDev: false,
      previewUrls: false,
      // Structured error logs only; invocation logs stay off so visitor IPs are not retained.
      observability: {
        enabled: true,
        logs: {
          enabled: true,
          invocationLogs: false,
        },
      },
      env: {
        OPENROUTER_API_KEY: bindings.secret(),
        ALLOWED_ORIGINS: bindings.text(
          isProduction || isBootstrap ? `https://${PRODUCTION_DOMAIN}` : DEV_ORIGINS,
        ),
        CHAT_BURST_LIMIT: bindings.rateLimit({
          namespace: '3101',
          simple: { limit: 4, period: 10 },
        }),
        CHAT_MINUTE_LIMIT: bindings.rateLimit({
          namespace: '3102',
          simple: { limit: 8, period: 60 },
        }),
      },
    },
  };
});
