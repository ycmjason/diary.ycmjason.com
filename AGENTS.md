# AGENTS.md

Agent guide for **YCMJason's Diary** (`diary.ycmjason.com`), a public MIT pnpm monorepo.
`CLAUDE.md` is a symlink to this file. Product and visual rules live in [PRODUCT.md](PRODUCT.md)
and [DESIGN.md](DESIGN.md).

## Layout

| Path                               | Package             | Role                                                                                                                     |
| ---------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [packages/api](packages/api)       | `@diary/api`        | Shared Effect v4 `HttpApi` contract (`DiaryApi`), SSE schemas, typed errors (`code` on wire), and `buildChatTurn`        |
| [apps/web](apps/web)               | `@diary/web`        | Vite 8 + React 19 + Tailwind v4 + Motion + Zustand + Effect v4 SPA (`@effect/atom-react`)                                |
| [apps/worker-web](apps/worker-web) | `@diary/worker-web` | Single Cloudflare Worker (`ycmjason-diary-web`): serves the SPA static assets + `_headers` and `/api/*` OpenRouter proxy |

## Conventions

- **pnpm 12 strict catalog** ([pnpm-workspace.yaml](pnpm-workspace.yaml)): `catalogMode: strict`,
  `cleanupUnusedCatalogs: true`, explicit `minimumReleaseAge: 1440` with
  `minimumReleaseAgeStrict: true`. Never add third-party packages to `minimumReleaseAgeExclude`.
  Always run workspace scripts from the repo root via `pnpm -F <pkg> <script>` (`pnpm -F <pkg> run deploy`
  for `deploy`).
- **Strict TypeScript 7 + Effect v4** (`effect@4.2.0` exact lockstep pin): deep-import one module per
  import (`effect/Effect`, `effect/http/HttpClient`; never `from 'effect'`). `noExplicitAny`,
  `noNonNullAssertion`, `noNestedTernary`, `noConsole`, `noFloatingPromises`, `multiline-if-braces`,
  and `no-date` are enforced by [biome.json](biome.json). Pure code and canvas/RAF loops stay plain
  TypeScript; IO, timeouts, config, and boundary validation live in Effect.
- **`Temporal` over `Date`:** the browser entry [apps/web/src/main.tsx](apps/web/src/main.tsx) loads
  `temporal-polyfill/global` conditionally before dynamically importing `boot.tsx` (zero static
  imports, checked by `pnpm check:web-entry`). The Worker installs `temporal-polyfill/shim` once in
  [apps/worker-web/src/temporal.ts](apps/worker-web/src/temporal.ts) and converts from
  `Clock.currentTimeMillis` rather than calling `Temporal.Now`.
- **Single Worker, one origin:** `ycmjason-diary-web` serves both static SPA files and `/api/*` so
  nothing needs CORS. `OPENROUTER_API_KEY` stays strictly server-side (`Config.Redacted`). Every
  upstream request is locked to zero-priced `:free` models (`provider.max_price: { prompt: 0, completion: 0 }`).
- **History cap:** completed visit memory keeps `MAX_HISTORY_MESSAGES = 12` (6 turns); `POST /api/chat`
  accepts up to `MAX_REQUEST_MESSAGES = 13` (6 completed turns + current user question) and enforces
  `MAX_REQUEST_BYTES = 16_384` before JSON parsing.

## Cloudflare & Secrets

- **Personal account only:** `Jaosn Yu (Personal)` (`f14805605564f75d06b7ac4e0ff53b70`), zone
  `ycmjason.com` (`3e5a1d9c3fe79d2e31a99fb78d9d7303`). Never target Fishball Ltd's account.
- **Use `cf` first** (`cf@1.0.0-rc.7` + [apps/worker-web/cloudflare.config.ts](apps/worker-web/cloudflare.config.ts)
  - `@cloudflare/vite-plugin`); fall back to `wrangler` only for a documented gap.
- **Secrets live in baymutt** (`ycmjason/diary.ycmjason.com/production`), loaded through `varlock`
  via [apps/worker-web/.env.schema](apps/worker-web/.env.schema). Never commit or print secret values.
  - Production deploys run automatically on pushes to `main` via **Cloudflare Workers Builds**
    (`cf deploy --mode production --prebuilt`), which preserves existing Worker runtime secrets and
    needs no `BAYMUTT_KEY`.
  - Push or rotate `OPENROUTER_API_KEY` explicitly with
    `pnpm -F @diary/worker-web run secrets:push`.
  - Use `--mode bootstrap` **only for initial pre-cutover provisioning** (omits `domains` so the
    first upload does not replace the GitHub Pages DNS record). Once `diary.ycmjason.com` is
    attached, `cf` keeps existing custom domains even when `domains` is omitted, so `bootstrap` is
    not an isolated post-cutover staging mode.

## Gates

Run before pushing:

```sh
pnpm repojj:check
pnpm check
pnpm exec tsc -b --force
pnpm test
pnpm build
```
