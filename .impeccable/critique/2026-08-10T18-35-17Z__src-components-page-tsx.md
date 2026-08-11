---
target: the diary open spread
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 3
p1_count: 3
timestamp: 2026-08-10T18-35-17Z
slug: src-components-page-tsx
---
Method: dual-agent (A: design review, live browser · B: detector + measured browser evidence)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 2 | A 1–8s wait shows one grey blur, an empty footer, and no toggle. The only reassurance is `sr-only`. |
| 2 | Match System / Real World | 4 | Bookbinding vocabulary is total; failure speaks as the diary. Only `Use Keyboard`/`Use Pen` break register. |
| 3 | User Control and Freedom | 2 | Close + Escape are real exits, but a failed turn can only re-ask, and Escape destroys an unread reply with no undo. |
| 4 | Consistency and Standards | 3 | `Click to continue` now covers advance, no-op, and destroy; the two failure paths disagree. |
| 5 | Error Prevention | 1 | A zero-length tap on the canvas commits a submission and lands on a failure page. |
| 6 | Recognition Rather Than Recall | 2 | Keyboard mode shows no submit affordance at all; the armed step is invisible. |
| 7 | Flexibility and Efficiency | 3 | Two genuine full-capability modes plus Escape, but Escape is undocumented and no line can be re-read. |
| 8 | Aesthetic and Minimalist Design | 4 | Restraint is load-bearing. Only demerit is the phone head sitting permanently above the answer. |
| 9 | Error Recovery | 2 | The reason line is excellent, but it says "take up the keys" while the control it names is hidden. |
| 10 | Help and Documentation | 2 | The footer hint is the entire help system, and it is now empty in both input states. |
| **Total** | | **25/40** | **Acceptable** |

## Design Specificity Verdict

**Authored for this product, emphatically — roughly 85% irreplaceable.** The layout derives from one unit (`--page-h`, `--page-w = --page-h / 1.42`, measured live at 464.78 × 660); the spread is asymmetric by physical logic; three interactions could not be lifted from anywhere else (auto-submit 1.5s after the last stroke so there is no send button, one line at a time with no transcript, a genuine six-sided box that shows board → cream block → board when it turns). The `wick` keyframe animates colour, blur and position together — the word arrives the colour of damp paper, not as transparent black.

The remaining 15% is concentrated in exactly the two elements the recent changes touched. `USE KEYBOARD` / `USE PEN` is the anatomy of a settings toggle in any web app; DESIGN.md specifies "Use the keys instead" / "Take up the pen". And `CLICK TO CONTINUE` is generic pagination language that now says the same thing at the point where the next click destroys the page. **A designed object with two app-shaped labels bolted to it.**

**Deterministic scan:** 10 findings, all `design-system-font-size` advisories, **all 10 false positives**. The detector parses only the single-value `fontSize` keys in DESIGN.md's frontmatter and misses the documented ranges in the prose — Label `0.62–0.72rem`, Body `0.8–1.05rem`, Gilt Label `0.7–0.82rem`, and the explicit "drops to a fixed 1.4rem in the phone page-head". Zero genuine off-ramp sizes. The in-page detector added `radial-spotlight-glow` ×3, `dark-glow` ×2 and `nested-cards` ×1 — also all false positives, each named verbatim in DESIGN.md's Shadow Vocabulary or the sanctioned bookplate exception.

**Where the two assessments agree:** every text pair passes WCAG AA at its real rendered size, measured against sampled pixels rather than tokens (reply 11.4:1, footer hint 5.0:1, disclaimer 5.1–5.5:1, pencil on paste-down 9.1:1, gilt on desk 5.5:1). All four controls on dark grounds carry `.on-dark` and show the candle ring. Nothing scrolls at normal sizes. Zero console errors across every state.

**Where the detector caught what the review missed:** the 200%-zoom collapse below.

## What's Working

**The closed book is a real solid, and the two speeds sell it.** `.back-board` plus four `.edge` planes close an actual box, and `--square: 8px` means the boards stand proud of the block, so a turn shows the layering a flat card cannot fake. It works because `.tilt` is a separate element pivoting at 260ms while the opening stays at 1000ms — fast object, slow mechanism.

**`wick` — ink surfacing, not text fading.** Colour, blur and position across 900ms, staggered 55ms per word by index. The colour path is what sells it. Keying the fade on `displayIndex` rather than text stops it restarting on every stream chunk.

**Failure that stays inside the fiction and is still useful.** The diary's line in Petit Formal Script, a hairline rule, then the operational truth in faded italic. The two hands *are* the hierarchy — no red, no icon, no toast.

## Priority Issues

**[P0] A stray tap on the canvas commits a submission and produces a failure page.**
`onDrawEnd` schedules the settle timer unconditionally (`OCRCanvasWithTimeout.tsx:58-92`) — no minimum-stroke gate. One click at canvas centre, verified live, produces "I could not make out your hand." 1.5s later. Handwriting is the default mode and touch is a primary path; clicking a big blank rectangle to see if it is interactive is the single most likely first gesture, and the diary answers it by blaming the visitor. **Fix:** gate the timer on a real mark — ≈8px total travel or ≥2 sample points — before `pendingRef.current` is set. A tap below that clears silently and leaves the empty state up. One guard, no new state.

**[P0] Keyboard mode has no submit affordance at all.**
With "Enter to let it soak in" removed, the state shows a caret, a placeholder, and an empty footer-right slot. `enterKeyHint="send"` helps a phone soft keyboard only. There is no send button by design, which makes the hint the only possible teacher. **Fix:** restore state-specific hints in the existing `footerHint` — handwriting → "It reads a moment after you stop", keyboard → "Enter to let it soak in". Four lines in a function that already switches on state, and it warns about auto-submit, which softens the issue above.

**[P0] At 200% zoom on a phone the writing canvas collapses to zero height.**
Measured at 195×422 CSS px: the grow body is `167 × 0`. `--page-h: min(100svh - 2.25rem, --page-w * 1.8)` shrinks with the viewport while the `rem`-sized head block does not, so the body is starved. The empty-state line overprints the disclaimer, `USE KEYBOARD` clips at the right edge, and the links leave the frame — and the page cannot scroll, so none of it is recoverable. **Fix:** give the head block a `max-height` in `svh` and let it clip its own overflow, or drop the disclaimer to a smaller step below a height threshold. The page-never-scrolls rule needs one escape hatch when the viewport is smaller than the type.

**[P1] A failed turn cannot get back to a blank page, and the reason line names a hidden control.**
`onResponseClick` (`Page.tsx:80-84`): with `error` and `lastPrompt` set it always re-submits; `dismissReply()` is unreachable on that branch. Five cycles never returned to blank. Meanwhile `{!showingResponse && <PenToggle />}` hides the toggle during any response, so "Write a little larger, or take up the keys" points at a control that is off-screen. PRODUCT.md calls total failure "a normal, frequent state", so this is a mainline path, and the only exits are Escape (closes the book) or reload. **Fix:** `{(!showingResponse || error) && <PenToggle />}` — one condition, restores the named escape and a route to asking something else.

**[P1] The armed step is invisible, and Escape destroys an unread reply.**
The last-line screen and the armed screen are pixel-identical, both saying `Click to continue`, and the second click clears the page. `isArmed` is already computed and in scope, just unused by `footerHint`. Separately, Escape fires `closeDiary()` from anywhere including inside the textarea, wiping `replyMessage` with no confirmation and no transcript to recover from. The build cannot hold both beliefs — either an unread reply is precious (Escape should be two-step: dismiss the reply, then close the book) or it is cheap (the arm step is a tax on every exchange). **Fix:** pick one. Cheapest coherent version: give the armed state its own word, and make the first Escape dismiss a showing reply.

**[P1] On the phone, a destructive control touches a benign one with zero pixels between them.**
Measured at 390×844: `Close the diary` hit box x 26–62, `Use Keyboard` x 62–195, both y 704, both 36px tall. `gap-4` (16px) is cancelled exactly by `-m-2` (−8px) on each button. The close control is also icon-only there, sitting immediately beside a *labelled* icon, which makes the pair read as one control. All footer targets are 30.9–36px against the 44px guideline. **Fix:** raise the gap to clear the negative margins, and separate the two by more than spacing — the close control could sit at the head of the phone page with the other book-metadata, where it already lives on desktop.

## Persona Red Flags

**Jordan (first-timer):** the canvas never says a mark submits itself, and their first instinct — click the page to see what happens — is the exact gesture that produces a failure page. In keyboard mode they type a question and find no send button (correct) and no instruction (a regression). `CLICK TO CONTINUE` promises a continuation that never comes. Six seconds of a grey smudge on blank paper is where they close the tab.

**Sam (screen reader + keyboard):** tab order in handwriting mode is `Close the diary` → `Github` → `Homepage` → `Use Keyboard`. **The first tab stop ends the session and the next two leave the site**; the only control that does anything is fourth. The reply button's accessible name is the reply text itself, with nothing saying it is a pager. The armed state is unannounced — `aria-live` fires nothing and the next Enter clears the page. Positives: `.on-dark` rings verified live, contrast comfortable everywhere, and the `sr-only` explanation is read before the control it names.

**Casey (one-handed mobile):** the zero-pixel adjacency above, at the bottom edge where the thumb rests. `--page-h` uses `100svh`, which does not shrink when the soft keyboard opens, so the keyboard covers the whole footer while typing. Title, subtitle, date, disclaimer and two links hold the top 28% permanently, so the answer starts at y≈560 of 844 with the lower half empty — the material weight is upside-down.

## Minor Observations

- The waiting state has no presence: during 1–8s (20s deadline) the page holds one blurred circle, no text, no toggle, no hint. The emotional arc goes peak → void → peak. Filling the dead footer slot with a line in the diary's register costs nothing structurally.
- The end of an exchange invites nothing. The final click empties the page; nothing suggests asking again, which is the stated success metric. Peak-end says this is what gets remembered.
- Tilt at ±45°/±30° stands the book almost on edge and reads as floating, against DESIGN.md's "lies shut on an unlit desk, turned fifteen degrees". At full deflection the gilt owner's name is heavily skewed. ±22°/±14° would keep the effect and restore the desk.
- No `pointerleave` reset: the book holds its last tilt when the cursor leaves the window.
- DESIGN.md has drifted from the build in three places: the hint set (line 390), the two-line handwriting empty state (436), and the toggle labels (446). One of the two is now wrong.
- The icon direction change — showing the destination rather than the current mode — is the right call and reads correctly. Only the words regressed.
- `prefers-reduced-motion` handling is exemplary: CSS blanket, plus `--mx/--my` forced to 0, plus a JS media-query check in the absorption loop. Most builds do only the first.
- Five real sub-11px text runs on the phone head (9.92–10.56px). Inside the documented Label range, but the phone links at 9.92px are the smallest functional text in the build.

## Questions to Consider

1. **If the hint is the same word on every line, why is it in the footer at all?** The slot is empty in both input states and constant in both reply states — it currently teaches nothing and confirms nothing. Would a page corner that visibly lifts, and stops lifting when the answer runs out, do the whole job of `Click to continue` *and* the armed state in the object's own language, freeing the footer to carry the thing that actually needs teaching?
2. **The arm step exists so an answer is never one stray click from gone, but Escape wipes the same answer instantly from anywhere.** Which belief is the real one? Right now the visitor pays for the caution and doesn't get it.
3. **The success metric is the second and third question, but nothing in the build has ever heard of a second question.** If you spent exactly one new element on the follow-up rate — a different empty-state line, a ghost of the previous question in the gutter, or the date advancing to a new page — which survives the "no control that reveals a web app" test?
