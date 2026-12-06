# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who land on `diary.ycmjason.com` — recruiters, fellow developers, conference
acquaintances, and people who followed a link from X/Bluesky/GitHub. They arrive
curious about Jason Yu and stay because the site is a toy. The job is "find out who
this person is" performed as play rather than as reading a CV.

## Product Purpose

An enchanted diary that answers in Jason Yu's voice. The visitor writes a question —
by hand on the page or by keyboard — and the diary replies, one line at a time, as
Tom Riddle's diary does in *Harry Potter and the Chamber of Secrets*. Success is the
visitor asking a second question, then a third, and coming away knowing Jason.

## Positioning

Not a portfolio page with a chatbot bolted on. The *object* is the interface: there
is no chat transcript, no send button, no assistant avatar. You write in a book and
the book writes back. Handwriting is a first-class input, recognised through a
reverse-engineered Google IME path, so the fiction survives the interaction.

## Operating Context

- Public web, unauthenticated, single surface, no accounts. Nothing survives a reload:
  the conversation the diary remembers lives in memory for the length of the visit.
- Reached on desktop and phone in roughly equal measure; touch handwriting on phone
  is a primary path, not a degradation.
- Answers come from free OpenRouter models, so latency is variable (1–8s) and total
  failure (every free model rate-limited) is a normal, frequent state that must be
  designed for rather than treated as an exception.

## Capabilities and Constraints

- Two input modes, both required: freehand canvas (auto-submits 1.5s after the last
  stroke, recognised via Google's handwriting IME) and keyboard (Enter submits).
- Replies stream, then reveal one line at a time; the visitor clicks to advance and
  clicks again to dismiss. Model is prompted for 2–4 lines, each under 20 words.
- The diary remembers the visit: the last twelve completed messages (six exchanges) are
  replayed alongside the current question (up to thirteen messages per request) so follow-ups
  like "why?" work. The memory is never shown — no transcript, no scrollback — and a failed turn
  is not remembered.
- Every question is taken as being about Jason; a visitor who insists otherwise is
  steered back to him rather than answered on their own terms.
- Grounded on Jason's live CV fetched from `https://ycmjason.com/cv.md` and edge-cached by the
  Worker.
- Single Cloudflare Worker serving the React + Vite + Tailwind v4 + zustand + motion + Effect SPA
  and a same-origin `/api/chat` SSE proxy. The OpenRouter key stays server-side, restricted to
  zero-priced `:free` models with `Origin` checks, per-IP rate limits, and payload/token caps.
- Failure states need visible design: "every free model is rate-limited", "too many questions in
  a short time" (per-IP 429), and "the model thought and never answered".
- PostHog captures each submitted prompt and response.
- A disclaimer must remain visible: the diary's claims are unreliable and its
  opinions are not Jason's.

## Brand Commitments

- Name: **YCMJason's Diary**.
- The Tom Riddle's diary premise is binding and explicitly pinned by the owner —
  the object is a worn black leather diary with pale cream pages and blue-black ink,
  not aged parchment.
- Voice: witty, sarcastic, brief; refuses overengineering; always circles back to
  Jason. Defined in `apps/worker-web/src/ai/SYSTEM_PROMPT`.
- Open source; the repository link is public and shown on the surface.

## Evidence on Hand

- Real: Jason's CV (`https://ycmjason.com/cv.md`), the system prompt's biography,
  the working handwriting recogniser, the working model pipeline.
- Absent, and not to be invented: testimonials, user counts, press, pricing,
  any claim about how many people have used the diary.

## Product Principles

1. **The object is the interface.** Every control that reveals a web app instead of
   a book costs more than it gives.
2. **Handwriting is not a novelty mode.** It is the default; the keyboard is the
   accommodation.
3. **The diary remembers, but it does not chat.** It carries the conversation and
   answers a follow-up in context — one line at a time, on a page that only ever
   holds the current reply. No transcript, no history to scroll back through.
4. **Failure stays in character.** A rate-limited model is the diary refusing to
   speak, not a red toast.
5. **Unreliable on purpose.** The disclaimer is part of the fiction, never buried.

## Accessibility & Inclusion

Keyboard mode is the full-capability path for anyone who cannot draw with a pointer;
it must never be the lesser experience. Reply text must stay legible against the page
material, and the reveal must be readable by screen readers without relying on the
click-to-advance gesture. Honour `prefers-reduced-motion` for the page-turn and ink
effects.
