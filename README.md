# YCMJason's Diary

An enchanted diary, in the manner of Tom Riddle's. You write a question on the page —
by hand or by keyboard — and the diary answers in Jason Yu's voice, one line at a time.

Live at **[diary.ycmjason.com](https://diary.ycmjason.com/)**.

## How it works

**Handwriting.** Strokes drawn on the canvas are sent to Google's handwriting IME
(`https://www.google.com/inputtools/request?ime=handwriting`), the same endpoint
[handwriting.js](https://www.chenyuho.com/project/handwritingjs/) found. The stroke
capture and request logic live in
[HandwritingRecognizerCanvasController.ts](src/handwriting/HandwritingRecognizerCanvasController.ts).
The canvas auto-submits 1.5s after the last stroke. Keyboard input is the alternative,
toggled on the page.

**Answers.** Free OpenRouter models, reached through `@tanstack/ai` and streamed into the
page. The model list is picked at runtime from OpenRouter's catalogue — free, tool-capable,
best intelligence index first, top 3 as a fallback chain, with `openrouter/free` as a last
resort. Free models are rate-limited often, so "the ink will not come" is a designed state,
not an edge case. See [streamText.ts](src/ai/streamText.ts).

**Grounding.** The system prompt in [SYSTEM_PROMPT](src/ai/SYSTEM_PROMPT), plus Jason's
live CV fetched from `https://ycmjason.com/cv.md`.

**Memory.** The last 12 messages are replayed to the model so follow-ups work. In memory
only, never rendered, gone on reload. See [AppStore.ts](src/store/AppStore.ts).

## Stack

Client-only React + Vite + Tailwind v4 + zustand + motion. No backend. PostHog captures
submitted prompts and replies. Deployed to GitHub Pages on push to `main`
([cd.yml](.github/workflows/cd.yml)).

The OpenRouter key ships in the bundle. There is no server to hide it behind; it is a free
key by design.

## Running it

Node 26, pnpm.

```sh
pnpm install
pnpm dev
```

`.env.local`:

```sh
VITE_OPENROUTER_API_KEY=
VITE_POSTHOG_KEY=
VITE_POSTHOG_HOST=
```

| Command | What |
| --- | --- |
| `pnpm dev` | Vite dev server |
| `pnpm build` | typecheck, then build to `dist` |
| `pnpm test` | assert-based checks for the reply-splitting utils |
| `pnpm lint` / `pnpm check:fix` | Biome |

Design and product notes: [DESIGN.md](DESIGN.md), [PRODUCT.md](PRODUCT.md).

## Author

Jason Yu — [X](https://x.com/ycmjason), [Bluesky](https://bsky.app/profile/ycmjason.com).
MIT licensed.
