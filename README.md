# YCMJason's Diary

An enchanted diary, in the manner of Tom Riddle's. You write a question on the page —
by hand or by keyboard — and the diary answers in Jason Yu's voice, one line at a time.

Live at **[diary.ycmjason.com](https://diary.ycmjason.com/)**.

## How it works

**Handwriting.** Strokes drawn on the canvas are sent to Google's handwriting IME
(`https://www.google.com/inputtools/request?ime=handwriting`), the same endpoint
[handwriting.js](https://www.chenyuho.com/project/handwritingjs/) found. Stroke capture and ink
absorption live in
[HandwritingRecognizerCanvasController.ts](apps/web/src/handwriting/HandwritingRecognizerCanvasController.ts);
the HTTP request, schema decoding, and timeout live in
[handwriting.ts](apps/web/src/lib/handwriting.ts). The canvas auto-submits 1.5s after the last
stroke. Keyboard input is the alternative, toggled on the page.

**Answers.** A same-origin Cloudflare Worker (`ycmjason-diary-web`) proxies `POST /api/chat` to
free OpenRouter models over Server-Sent Events using Effect v4. The OpenRouter API key stays
server-side as a Worker secret. Every request is restricted to zero-priced `:free` models (drawn
session-stickily from intelligence-ranked tool-capable, non-mandatory-reasoning free models, backed
by an unscored `:free` tier-2 pool and `openrouter/free` last, with `provider.max_price: 0`,
`provider.sort: 'latency'`, one server-side pre-header retry across untried models, and a 60s
per-PoP failure cooldown), gated by `Origin` / `Sec-Fetch-Site`, per-IP rate limits (burst +
per-minute, IPv6 `/64`), and strict body/message caps. The winning `model` is logged in Worker
output and on PostHog `submit llm` events. Free models are rate-limited often, so "the ink will not
come" is a designed state, not an edge case. See
[openrouter.ts](apps/worker-web/src/services/openrouter.ts) and
[diary.ts](apps/worker-web/src/services/diary.ts).

**Grounding.** The system prompt in [SYSTEM_PROMPT](apps/worker-web/src/ai/SYSTEM_PROMPT), plus
Jason's live CV (`https://ycmjason.com/cv.md`) and Fishball studio pages
(`https://fishball.app/` and `https://fishball.ltd/`, requesting `Accept: text/markdown` and
stripping HTML to compact plain text otherwise), all edge-cached hourly in the Worker.

**Memory.** Up to 12 completed messages (6 exchanges) stay in browser memory for the length of the
visit, sent alongside the current question (up to 13 messages per request, oldest complete pairs
trimmed to fit the byte budget). Never rendered, gone on reload. See
[AppStore.ts](apps/web/src/store/AppStore.ts) and [packages/api](packages/api/src/index.ts).

## Workspace layout

pnpm 12 monorepo on Node 26, strict TypeScript 7, Biome, `repojj`, Vitest 5, and Effect v4:

- **[packages/api](packages/api)** (`@diary/api`) — shared `HttpApi` definition (`DiaryApi`), SSE
  event schemas, typed errors, and turn-trimming helper.
- **[apps/web](apps/web)** (`@diary/web`) — React 19 + Vite 8 + Tailwind v4 + Motion + Zustand +
  `@effect/atom-react` SPA. PostHog captures submitted prompts and replies in production.
- **[apps/worker-web](apps/worker-web)** (`@diary/worker-web`) — single Cloudflare Worker
  configured with [cloudflare.config.ts](apps/worker-web/cloudflare.config.ts) (`cf` CLI +
  `@cloudflare/vite-plugin`), serving the assembled SPA assets, `_headers`, `GET /api/health`, and
  `POST /api/chat`.

CI gates run in [ci.yml](.github/workflows/ci.yml). The Worker's only secret is
`OPENROUTER_API_KEY`, held as a Cloudflare Worker secret and never committed
([.env.example](apps/worker-web/.env.example) lists it).

## Running locally

Node 26, pnpm 12.

```sh
pnpm install
```

Copy [apps/worker-web/.env.example](apps/worker-web/.env.example) to `apps/worker-web/.dev.vars`
(git ignores it) and fill in your OpenRouter key:

```sh
OPENROUTER_API_KEY=
```

Optionally add `apps/web/.env.local` for PostHog (only initialized in production builds):

```sh
VITE_POSTHOG_KEY=
VITE_POSTHOG_HOST=
```

Start the Worker (`:8787`) and SPA (`:5173`, proxying `/api` to `:8787`) from the repo root:

```sh
pnpm dev:worker
pnpm dev:web
```

| Command                                      | What                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm dev:worker`                            | Run the Cloudflare Worker locally via `cf dev`                                                |
| `pnpm dev:web`                               | Run the Vite dev server (proxies `/api` to the Worker)                                        |
| `pnpm build`                                 | Build `@diary/web`, assemble static assets + `_headers`, and run `cf build --mode production` |
| `pnpm test`                                  | Run Vitest suites across all packages                                                         |
| `pnpm check`                                 | Biome, doc-link check, web-entry check, and Effect diagnostics (`@effect/tsgo`)               |
| `pnpm check:fix`                             | Autofix Biome lint and formatting issues                                                      |
| `pnpm typecheck`                             | Typecheck the composite TypeScript project graph (`tsc -b`)                                   |
| `pnpm repojj:check`                          | Check monorepo structure hygiene (`type: "module"`, composite tsconfigs, references)          |

## Deploying your own

The Worker is configured in [cloudflare.config.ts](apps/worker-web/cloudflare.config.ts) for the
`cf` CLI: name `ycmjason-diary-web`, custom domain `diary.ycmjason.com` in `production` mode. Change
`WORKER_NAME` and `PRODUCTION_DOMAIN` there for your own deployment.

1. Sign in with `pnpm -F @diary/worker-web exec cf auth login`, or export `CLOUDFLARE_API_TOKEN`.
   Set `CLOUDFLARE_ACCOUNT_ID` when the login can reach more than one account.
2. Build: `pnpm build` (optionally with `VITE_POSTHOG_KEY` and `VITE_POSTHOG_HOST` for analytics).
3. Deploy with the key as a Worker secret, from a JSON file outside the repository
   (`{"OPENROUTER_API_KEY": "..."}`):

   ```sh
   pnpm -F @diary/worker-web exec cf deploy --mode production --prebuilt --secrets-file <secrets.json>
   ```

Later deploys can run from Cloudflare Workers Builds on pushes to `main`, with build command
`pnpm build`, deploy command `pnpm -F @diary/worker-web exec cf deploy --mode production --prebuilt`
and build variable `NODE_VERSION=26`; a deploy without `--secrets-file` keeps the Worker's
existing secrets.

## Author

Jason Yu — [X](https://x.com/ycmjason), [Bluesky](https://bsky.app/profile/ycmjason.com).
MIT licensed.
