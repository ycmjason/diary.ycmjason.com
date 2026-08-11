---
name: YCMJason's Diary
description: A worn 1943 leather diary on an unlit desk — you write on the page, the paper drinks the ink, and the book writes back.
colors:
  ground: "#0b0a09"
  candle: "#c8963f"
  leather: "#16130f"
  turnin: "#241d16"
  gilt: "#ab8340"
  page: "#efe7d5"
  pencil: "#c3b8a6"
  ink: "#131c2e"
  ink-wet: "#1b2b4b"
  ink-faded: "#55535f"
typography:
  display:
    fontFamily: "EB Garamond, serif"
    fontSize: "clamp(1.4rem, calc(var(--page-w) * 0.0688), 3.4rem)"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "normal"
  diary-hand:
    fontFamily: "Petit Formal Script, cursive"
    fontSize: "clamp(1.5rem, calc(var(--page-w) * 0.079), 4rem)"
    fontWeight: 400
    lineHeight: 1.42
    letterSpacing: "normal"
  your-hand:
    fontFamily: "La Belle Aurore, cursive"
    fontSize: "clamp(1.2rem, calc(var(--page-w) * 0.0585), 3rem)"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
  body:
    fontFamily: "EB Garamond, serif"
    fontSize: "clamp(0.8rem, calc(var(--page-w) * 0.0317), 1.7rem)"
    fontWeight: 400
    lineHeight: 1.625
    letterSpacing: "normal"
    fontStyle: "italic"
  label:
    fontFamily: "EB Garamond, serif"
    fontSize: "0.66rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.26em"
    textTransform: "uppercase"
  gilt-label:
    fontFamily: "EB Garamond, serif"
    fontSize: "0.82rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.44em"
    textTransform: "uppercase"
rounded:
  hinge: "1px"
  tool: "2px"
  board: "3px"
  leaf: "4px"
  cover: "6px"
spacing:
  page-gutter-phone: "1.25rem"
  page-gutter: "1.75rem"
  footer-y: "1rem"
  turn-in: "15px"
  block-thickness: "13px"
  joint: "11px"
components:
  cover-front:
    backgroundColor: "{colors.leather}"
    rounded: "{rounded.board}"
    padding: "0 0 15% 0"
  cover-name:
    textColor: "{colors.gilt}"
    typography: "{typography.gilt-label}"
  invitation:
    textColor: "{colors.gilt}"
    typography: "{typography.label}"
    padding: "0 0 max(1.25rem, calc(50svh - var(--page-h) / 2 - 2.75rem)) 0"
  page:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.leaf}"
    padding: "{spacing.page-gutter}"
    width: "calc(var(--page-h) / 1.42)"
    height: "clamp(380px, 74svh, 660px)"
  ink-line:
    textColor: "{colors.ink}"
    typography: "{typography.diary-hand}"
    width: "26ch"
  bookplate:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    padding: "1.5rem 1.75rem"
  prompt-field:
    backgroundColor: "transparent"
    textColor: "{colors.ink-wet}"
    typography: "{typography.your-hand}"
  pen-toggle:
    backgroundColor: "transparent"
    textColor: "{colors.ink-faded}"
    typography: "{typography.label}"
    padding: "0.5rem"
    size: "20px"
  pen-toggle-hover:
    textColor: "{colors.ink}"
---

# Design System: YCMJason's Diary

## Overview

**Creative North Star: "The Diary on the Unlit Desk"**

There is one object in this world and it is a book. A worn near-black bookbinding
diary lies shut on an unlit desk, turned fifteen degrees so its text block and spine
show, lit by a single candle off to the upper left that never holds steady. Everything
the interface has to say, it says as part of that object: the title is a gummed
bookplate pasted crooked inside the front cover, the disclaimer is printed on that
same label, the input is the right-hand page, and the answer wells up out of the paper
fibre a word at a time. There is no card, no panel, no chrome, no dialog, no toast.

The system is built from bookbinding parts rather than UI parts: boards, joints,
turn-ins, a pastedown, a fore-edge, a blind-tooled panel, gold leaf. Depth is real
3D — a 2200px perspective, `transform-style: preserve-3d`, a cover on a hinge — not
a stack of z-indexed cards with drop shadows. Colour is scarce and material: five
values do all the work and the only bright thing in the frame is rubbed gilt. Type is
three named hands and nothing else. Density is low on the page and near-zero off it;
the first viewport contains a book and four words.

Confirmed visual rejections, all of them things the previous build shipped: no chat
transcript, no send button, no assistant avatar, no parchment brown, no sheet-on-grey
document metaphor, no rounded cards.

**Key Characteristics:**

- A physical object, not a surface: bookbinding vocabulary end to end
- One warm light source, upper left, deliberately unsteady
- Ink behaves like ink — it bleeds, starves, sinks into the fibre, and dries
- Three handwriting-and-print voices, never crossed
- Gilt is the only brightness, and it is rubbed
- Everything sized from one derived unit: the page

**Provenance.** This world was not rolled. `concept-seed.mjs` returns empty output on
this machine (degraded roll, no challengers), so there was no candidate set to choose
from. The direction was pinned by the owner's brief — Tom Riddle's diary, black
leather, cream pages, blue-black ink — and confirmed through a structured decision
round; the pin overrode the roll. A missing seed key here is a recorded override, not
a skipped step.

## Colors

Five materials and one flame: hide, paper, ink, pencil, gold leaf, candlelight. Every
colour in the system names a substance, and the substance decides where it may appear.

### Primary

- **Rubbed Gilt** (`#ab8340`): Gold leaf pressed into the hide. One tone, whether it is
  clipped from the gold texture or laid down flat — the older, darker `#8a6a2f` read at
  3.4:1 against the desk under the 11px invitation, and that is the one line of gilt a
  visitor has to read before anything else can happen. The only bright value
  in the world, and it appears exactly three times on the closed book — the hairline
  rule, the owner's name, and the "Open the diary" invitation. On the cover the leaf
  is drawn as a clipped gold texture (`background-clip: text`) rather than flat
  colour, with a flat fallback for browsers without clipping.
- **Candlelight** (`#c8963f`): Never a text or fill colour. It exists only as a
  low-percentage mix inside two radial gradients (15% and 9%) and as the focus-ring
  colour for controls that sit on leather or desk.

### Neutral

- **Bookbinding Leather** (`#16130f`): The covers and the spine, always under a
  leather photograph and a darkening layer, never bare.
- **Turn-In** (`#241d16`): The leather folded over the board edge, visible as the
  frame around the inside of the front cover. Warmer and lighter than the outside hide
  because it has never been handled.
- **Unlit Desk** (`#0b0a09`): The page background and the browser `theme-color`. The
  stage darkens further at the corners (to `#060505`) and lifts to `#221a11` behind
  the book, so the desk is a gradient, never a flat fill.
- **Cotton Rag Page** (`#efe7d5`): Pale cream writing paper. Also the fill inside the
  drawn nib and typewriter-key marks, so the icons read as knocked-out rather than
  outlined. Never parchment brown.
- **Pencil** (`#c3b8a6`): The only text colour permitted on the dark pastedown, and
  the reason is physical: ink does not show on a glued-down marbled paper. Every
  pencil mark carries a `0 1px 2px rgba(0,0,0,0.8)` text shadow to sit it on the
  marble.

### Ink

- **Quink Blue-Black** (`#131c2e`): Dry ink. All settled text on the page, all
  hairline rules (at 12–15% alpha), the default focus ring, the scrollbar thumb (28%).
- **Wet Ink** (`#1b2b4b`): Ink that has not yet been taken by the fibre — the
  handwriting canvas stroke and its bleed halo, the keyboard caret and typed prompt,
  and the mid-point of the reply's arrival animation. Visibly more violet than dry.
- **Faded Ink** (`#55535f`): Printed stationer's matter and secondary text — dates,
  hints, the disclaimer, the pen-toggle at rest. Grey-violet, as old ink goes.

### Named Rules

**The Unlit Desk Rule.** Nothing outside the book is lit. The desk is a four-stop
radial that never exceeds `#221a11`, and the candle contributes at most a 15% mix.
If a region off the book reads as a surface rather than as darkness, it is too bright.

**The Ink Belongs to Paper Rule.** Ink tokens may only be used on the cream page or
the bookplate. On the pastedown, the leather, or the desk, text is pencil or gilt.
This is not a preference — ink on a dark ground is a legibility failure and a physical
lie at the same time.

**The One Bright Thing Rule.** Gilt is the brightest value in any frame and appears on
at most three elements at once. Its scarcity is what makes the closed cover read as
gold rather than as yellow text.

## Typography

**Printed Font:** EB Garamond (with `serif`), self-hosted, weights 400–600 upright and
400–500 italic
**Diary Font:** Petit Formal Script (with `cursive`), self-hosted, 400
**Your Font:** La Belle Aurore (with `cursive`), self-hosted, 400

**Character:** A stationer, a fountain pen, and your own hand. EB Garamond is the
printing that came with the book — the label, the date, the small caps, the
disclaimer. Petit Formal Script is the diary's own copperplate, formal and slightly
too neat, and it is the only voice the answer ever speaks in. La Belle Aurore is
loose, modern, and unmistakably yours; it appears the moment you start writing and
nowhere else.

### Hierarchy

- **Display** (EB Garamond 500, `--type-display`, line-height 1): The
  diary's name on the bookplate. Once per surface. Drops to a fixed `1.4rem` in the
  phone page-head.
- **Diary Hand** (Petit Formal Script 400, `--type-diary`, line-height 1.42, max-width
  26ch): The reply, and only the reply. The measure is deliberately short — a diary
  line, not a paragraph. In practice the leaf is narrower than 26ch at every size, so
  the gutter is what breaks the line and the 26ch cap is the belt to its braces.
- **Your Hand** (La Belle Aurore 400, `--type-yours`, centred): The
  keyboard prompt as you type it, and nothing else. The diary keeps no visible record
  of what has been asked.
- **Body** (EB Garamond 400 italic, `--type-note` and `--type-print`, relaxed leading,
  max-width 44ch):
  Printed prose — the disclaimer, the error's reason line, the "Write anywhere on this
  page" invitation. Always italic, always faded ink.
- **Label** (EB Garamond 400, `0.62`–`0.72rem`, uppercase, tracking `0.12em`–`0.26em`):
  Dates, footer hints, the pen-toggle, the Github and Homepage links. The stationer's
  small caps.
- **Gilt Label** (EB Garamond 400, `0.7`–`0.82rem`, uppercase, tracking
  `0.42em`–`0.44em`): The two pieces of type that live on leather. The extreme tracking
  is what makes them read as pressed rather than typed.

### Named Rules

**The Type Is Cut From The Leaf Rule.** The three hands and the printed prose are sized
from `--page-w`, never from the viewport: `--type-display`, `--type-diary`,
`--type-yours`, `--type-note`, `--type-print`. The printing on a bigger book is bigger
printing, and a spread that grows 60% while every word on it stays put reads as a big
book with small print. Width, not height — the measure and the gutters are horizontal,
and the phone leaf is a different proportion (1.8 against 1.42), so a height-anchored
ramp pushes the line off the page. Ratios are taken at `--page-w: 465px`, where the ramp
was tuned, so a 1440 desktop renders what it always rendered.

The stationer's small caps travel with it too, through `--type-label` and `--type-gilt`.
They were held fixed at first, on the argument that pressed matter is small on purpose —
which held while the leaf was 465px and stopped holding at 750, where a running foot
became a hairline. The clamp floor is the size they were, so nothing ever shrinks.

**The Three Hands Rule.** Printed matter is EB Garamond, the diary answers in Petit
Formal Script, you write in La Belle Aurore. A hand never borrows another's role. If
new copy does not obviously belong to one of the three, it probably should not exist.

**The Tracking Rises With The Press Rule.** Small caps track wider the smaller and the
more "pressed" they are: `0.12em` for a footer hint at the bottom of the page,
`0.26em` for a printed date, `0.44em` for gold leaf stamped into hide. Never set an
uppercase label below `0.1em`, and never track a lowercase hand at all.

**The Short Measure Rule.** The reply is capped at 26ch and printed prose at 44ch.
Nothing on the page runs the full width of the paper; a book page has margins.

## Layout

One derived unit governs the whole composition.
`--page-h: clamp(380px, min(80svh, 54vw), 1400px)` is the height of a single leaf, and
`--page-w` is that height divided by 1.42 — a real diary proportion. Both axes bind,
because the book is 1.41 leaves wide: height alone froze it at 903x700 from 1440px up,
which is 35% of the width of a 2560 display, and on a narrow, tall window it would grow
wider than the glass. The ceiling exists because a leaf that outgrows its own
handwriting stops looking like a book.

Shut, the cover stands at 87–90% of the viewport height, which is the most the geometry
allows: a cover is `1/1.42` leaf-heights wide, so on a 16:9 screen it can occupy about a
third of the width and no more, whatever the height. The desk either side of a shut book
is not wasted space, it is the proportion of the object.

**The Book Draws Back As It Turns Rule.** Turning swings the near edge of the book
towards the eye, and a 1300px perspective magnifies that edge by half again at full
deflection — which is what capped how large the diary could sit at rest. `.tilt` scales
by `1 - --tilt-mag * 0.3`, where `--tilt-mag` is `max(--mx, -1 * --mx, --my, -1 * --my)`,
CSS's way of spelling an absolute value. The size it gives up at full turn it keeps at
rest, and an object tipped away from you getting smaller is what an object does.

The book is two page-widths wide, its text block is one, and every other measurement is
a fraction of that leaf rather than a scale step: the block thickness, the spine joint,
the board square, the shut book's `--depth`, the turn-in and the blind-tooled inset.
They were fixed pixels while the leaf could not exceed 660px; once it could reach 1400,
the diary grew twice as tall and stayed exactly as thick, which is a pad of paper rather
than a book. Ratios are taken at `--page-h: 660px`, where they were drawn — except
`--depth`, which went from `0.0485` to `0.075` of the leaf, because a real 1943 diary is
thicker than the old constant ever was.

The stage is `position: fixed; inset: 0` with `place-items: center` and the body has
`overflow: hidden` and `overscroll-behavior: none`. The interface is exactly one
viewport and never scrolls; only overflowing content inside the page scrolls, on a 5px
thumb tinted 28% ink.

Spacing on the page uses a 4px rhythm with two gutters: `1.75rem` on desktop and
`1.25rem` on the phone, applied as horizontal padding on the head, body, and footer
alike so the printed rules line up. The page is a three-part flex column — a fixed
head (date, or on phone the full title block), a growing body that holds either the
input or the reply, and a fixed footer holding the pen-toggle on the left and the hint
on the right.

There is exactly one breakpoint, `48rem`. Below it the diary is held rather than laid
out: the cover swings entirely out of frame, the book collapses to one page width, all
3D rotation is dropped, `--page-w` becomes `100vw - 1.75rem` and `--page-h` becomes
`min(100svh - 2.25rem, --page-w * 1.8)` — a taller pocket-diary proportion. Because the
pastedown is hidden there, the bookplate's content is reprinted as a compact page-head.

**The Everything From One Page Rule.** New surfaces size themselves from `--page-h` and
`--page-w`, never from viewport units directly. If a measurement does not derive from
the leaf, it does not belong to the book. There are no fixed pixel constants left.

## Elevation & Depth

This system has no elevation scale and no card shadows. Depth is literal geometry: the
stage sets `perspective: 2200px` with `perspective-origin: 50% 44%`, the book is
`preserve-3d`, and the cover is a real hinged plane with `transform-origin: left
center` that rotates `-180deg` to open. Shut, the whole book is translated left and
turned `rotateY(-9deg) rotateX(2deg)`, because a book photographed square-on has no
thickness. Both the book and the cover move on the same 1000ms
`cubic-bezier(0.32, 0.72, 0, 1)`.

Shadows exist only where a physical object would cast or receive one. They are all
warm-black and none of them are offset downward as a UI drop shadow.

### Shadow Vocabulary

- **Contact shadow** (`radial-gradient(50% 50% at 50% 50%, rgba(0,0,0,0.85),
  transparent 72%)` + `blur(17px)`, at `translateZ(-40px)`): The book's own shadow on
  the desk. Sits behind the object in 3D space, not under it in z-order.
- **Cover lift** (`0 26px 50px -18px rgba(0,0,0,0.9)` plus
  `inset -3px 0 10px rgba(0,0,0,0.6)` and a 5%-warm-white inset hairline): The board's
  own weight, plus the shade that falls into the joint.
- **Fore-edge stack** (`inset -4px 0 7px rgba(0,0,0,0.6)`,
  `inset 3px 0 4px rgba(0,0,0,0.35)`, `3px 0 10px rgba(0,0,0,0.6)`): The compressed
  edges of every page behind the one you are reading.
- **Pastedown vignette** (`inset 0 0 34px rgba(0,0,0,0.55)` plus a 9% warm top
  hairline): Glued paper sunk inside the turn-ins.
- **Pasted label** (`0 1px 0 rgba(255,245,225,0.12)`, `0 7px 16px -9px rgba(0,0,0,0.7)`):
  The bookplate lifting a fraction off the board. The only element in the system with
  a downward shadow, and it is 9px negative-spread tight.
- **Page interior** (`inset 0 0 44px rgba(109,90,63,0.16)`): Warm gutter shade, so the
  paper is never a flat rectangle.

### Named Rules

**The Light Comes From Upper Left Rule.** Every highlight in the system is placed
between 30% and 45% horizontally and 19% and 36% vertically — the cover sheen, the
page warmth, the bookplate sheen, both candle radials. A new gradient that lights a
surface from anywhere else breaks the room.

**The Stamped Well Rule.** Gilt sits in a well pressed into the hide: a hard dark
shadow below (`0 1px 0.5px rgba(0,0,0,0.95)`) and a single thread of warm light above
(`0 -1px 0 rgba(214,190,150,0.1)`), applied as `drop-shadow` on text and `box-shadow`
on the rule. Gold never glows and never blooms outward.

**The No Card Shadow Rule.** If an element needs a shadow to separate itself from what
is behind it, it is a card, and cards do not exist here. Separate by material change
(paper on leather, leather on desk) or by 3D position instead.

## Shapes

Radii come from bookbinding, so they are small (1–6px) and asymmetric along the hinge
axis. The spine edge of any board or leaf is nearly square (`1px`–`3px`) because it is
clamped in the binding; the fore-edge is rounded (`4px`–`6px`) because it has been
handled for eighty years. The cover is `3px 6px 6px 3px`, the page is `1px 4px 4px 1px`,
the fore-edge stack is `0 2px 2px 0`, and the blind-tooled panel is `2px`.

Surfaces are defined by material and hairline, not by border-radius. The cover carries
a blind-tooled panel — a single `1px` near-black line inset `15px` with a 5.5% warm
inner and 4.5% warm outer thread, the impression a stationer's brass tool leaves in
hide. Inside the page, division is a `1px` rule at 12–15% ink; there is no other
border in the system.

The only true curves are physical: the ink bloom (a blurred radial circle), the
breather hole and shoulders of the drawn nib, and the three typewriter keys. Nothing
is a pill, nothing is a chip, nothing is fully rounded except a 5px scrollbar thumb.

**The Hinge and Fore-Edge Rule.** Any new leaf-shaped element takes a near-square
radius on the bound side and a rounded radius on the free side. A symmetric radius
makes it a card.

## Components

### Cover (closed state)

Leather photograph over `#16130f`, darkened `44%`, with an upper-left sheen at 11%
warm white. Content is bottom-aligned at `pb-[15%]`: a `56px × 1px` gilt rule, `20px`
of air, then the owner's name in gilt small caps. Nothing else is on the cover — no
year, no title, no ornament. The inside face is the turn-in leather with the marbled
pastedown inset `14px 13px 14px 16px`.

### Invitation ("Open the diary")

- **Style:** A transparent full-viewport button, so the whole desk is the target;
  the label is gilt small caps (`0.7rem`, tracking `0.42em`) pinned below the book with
  `pb-[max(1.25rem, calc(50svh - var(--page-h)/2 - 2.75rem))]`.
- **Motion:** `animate-breathe` — opacity 0.55 → 1 over 2.4s, ease-in-out, infinite.
- **Focus:** Carries `.on-dark`, so its focus ring is candle rather than ink.
- **Dismissal:** Fades over 500ms and goes `inert` once the diary is open.

### The Page

- **Material:** Paper photograph at 420px over `#efe7d5`, multiplied, with a warm
  candle wash screened over it and a gutter gradient darkening the bound edge.
- **Reveal:** One line per click, and the click that lands on the last line closes the
  page. There was an armed step one past the end, so closing cost two clicks and an
  unread answer was never one stray click from gone; it charged every reader an extra
  click on every answer to buy that, and it is gone.
- **Structure:** Flex column — head, growing body, footer. Gutter `1.75rem` desktop /
  `1.25rem` phone.
- **Head:** Right-aligned date in faded small caps, then a hairline rule at 12% ink.
- **Footer:** A left-aligned column — the hint on its own line, the pen-toggle under
  it in a slot that keeps its 44px whether the toggle is there or not, so the foot
  never lifts while the ink is gathering. `1rem` vertical padding. The hint is the
  only instruction text in the interface and it changes with state: "It reads a moment
  after you stop" / "Enter to let it soak in" / "Click to continue" while there is more
  of the answer / "Click to close the page" on the last line / "Click to ask again" /
  nothing while the ink is gathering. There is no
  send button anywhere, so this line is the only thing that can teach either mode how
  to submit; it is never empty while the visitor is being asked to do something. It is
  set at the bottom of the Label step, `0.62rem` tracked `0.16em` — the smallest and
  widest-tracked type in the system, because a running foot is pressed matter. The
  toggle stands down while the diary answers, and comes back for a failure, because the
  reason line's advice is worthless while the control it names is off the page.
- **Inert when shut:** The whole text block takes `inert` while the cover is closed, so
  nothing inside a shut book is reachable by pointer or by tab.

### Bookplate

- **Character:** A gummed label pasted crooked in 1943 and never straightened.
- **Style:** Paper texture over cream, soft-light sheen, rotated `-0.55deg`, padded
  `1.5rem 1.75rem`, on the dark marbled pastedown. Title in display, subtitle in faded
  small caps, hairline rule, then the disclaimer in faded italic.
- **The disclaimer lives here permanently.** It is printed matter on the label, not a
  dismissible notice.

### Ink Line (signature component)

The diary's answer. A `26ch` line of Petit Formal Script in which each word is an
inline-block running the `wick` animation, staggered `55ms` apart by index. `wick` is
900ms `cubic-bezier(0.2, 0.7, 0.3, 1)`: the word starts invisible, `blur(7px)`, 3px
low, 1.5% oversized and mixed 34% wet-ink into the paper colour; at 55% it is opaque,
`blur(2.2px)` and full wet-ink; at 100% it is sharp, settled, and dry `#131c2e`. This
is not a fade-in — it is ink surfacing through fibre, and it is the single most
identity-carrying motion in the build.

### Gathering Bloom

While the model is thinking, a `clamp(3.4rem, 6vw, 4.6rem)` circle of damp spreads
under the page surface: a four-stop radial of ink at 62% → 30% → 8% → transparent,
blurred 2.4px, scaling 0.62 → 1.08 with opacity 0.55 → 1 over 2.4s, with a wet ring
pushed ahead of the stain at `inset: -18%`. It is `aria-hidden` and paired with an
`sr-only` "The diary is answering", because it sits inside the reply's live region and
a nested `role="status"` on an empty element goes unread. This replaces every spinner,
skeleton and progress indicator in the system.

### Handwriting Canvas

- **Nib:** Base line width `2.6`, drawn in wet ink, starving to `0.5×`–`1.25×` of base
  as the pointer travels up to `26px` between samples — fast strokes go thin, as a real
  nib does.
- **Bleed:** Two extra passes under every stroke, a wide faint halo (`4.2×` width at
  `0.038` alpha) and a tighter darker one (`2.3×` at `0.1`).
- **Absorption:** 1150ms. The strokes are snapshotted, then progressively blurred to
  1.1px, sunk 7px, and eaten away by a randomised blotter mask via
  `destination-out`; the last 30% wipes whatever the blots missed so nothing lingers.
  Under `prefers-reduced-motion` the canvas clears instantly instead.
- **Empty state:** Centred faded-italic "Write anywhere on this page", fading out over
  500ms the instant the first stroke lands. The second line moved to the footer hint,
  where every other instruction in the interface already lives.
- **Minimum mark:** Submission is gated on `12px` of total nib travel. `hasInk` counts a
  single point, so a tap — the likeliest first gesture on a big blank rectangle — used
  to reach the recogniser and come back as "I could not make out your hand." Below the
  gate the page clears silently and the empty state returns.

### Pen Toggle

- **Style:** A drawn dip-pen nib (shoulders, breather hole, slit) or three typewriter
  keys, both `20px`, both filled `currentColor` with the ring knocked out in page cream
  — never a glyph from an icon font.
- **States:** Label at faded ink, ink on hover; the pen tips `-12deg` over 300ms on group
  hover, while the keyboard lifts `2px` instead, because a tilting keyboard reads as
  broken. Both the label and the mark are the destination, not the current mode ("Use
  Keyboard" with a keyboard, "Use Pen" with the pen).
- **Targets:** `-m-3 … p-3` around a `20px` mark, which is 44px without moving the
  printed baseline.

### Close The Diary

- **Style:** The shut book seen from the desk — board, spine, and the rule under the
  name — at `20px`, knocked out like the other marks. The knock-out is
  `var(--knockout, var(--color-page))` so the same drawing works in ink on paper and in
  pencil on the paste-down.
- **Placement:** It belongs to the book, not to the page, so it sits with the object's
  own matter: on the paste-down under the bookplate on a spread, and in the phone
  page-head beside the links. Never at the foot of the page, where it shared an edge
  with the mode toggle and vanished behind the soft keyboard.
- **Escape:** Backs out one layer at a time — a showing reply first, then the book.
  There is no transcript, so an answer on the page is the only copy of it.

### Prompt Field

A bare `textarea` — transparent background, no border, no radius, no focus ring of its
own, auto-growing on input, centred in your hand at wet-ink colour with a wet-ink
caret. Placeholder "Ask the diary something…" at 55% faded ink. Enter submits; Shift
holds the line. It must never look like an input.

### Focus and Selection

Focus is `2px solid` dry ink at `3px` offset with a `1px` radius — a pen ring around
the element. Anything sitting on leather or desk adds `.on-dark`, which switches the
ring to candle so it does not vanish. Selection is 24% wet ink over the text with dry
ink on top.

## Do's and Don'ts

### Do:

- **Do** derive new sizes from `--page-h` / `--page-w`, or from one of the bookbinding
  constants, which are themselves fractions of the leaf (`--depth`, `--block`, `--joint`,
  `--square`, `--board-z`).
- **Do** keep ink on paper and pencil on the pastedown; the material decides the text
  colour before legibility does, and the two agree.
- **Do** light every new surface from the upper left, between 30–45% × 19–36%.
- **Do** give any new arriving text the `wick` treatment if the diary is speaking, and
  a plain `Faded` cross-dissolve (700ms for a change of state, 420ms for a change of
  line) if it is not.
- **Do** state instructions once, in the footer hint, in small caps, and let them
  change with state rather than accumulate.
- **Do** honour `prefers-reduced-motion` in JavaScript as well as CSS — the CSS blanket
  cannot stop a `requestAnimationFrame` loop, and the absorption animation checks the
  media query itself.
- **Do** draw marks as SVG paths with the counter knocked out in page cream.

### Don't:

- **Don't** introduce a card, panel, modal, toast, or badge. Failure is the diary
  refusing to speak — an ink line and an italic reason on the page, never a red
  notification.
- **Don't** add parchment, sepia, or aged-paper brown. The paper is pale cotton rag
  (`#efe7d5`) and the brown in this world is hide, not paper.
- **Don't** use a UI drop shadow to separate an element. Separate by material or by 3D
  position; the only downward shadow in the system is the 9px-tight one under the
  pasted bookplate.
- **Don't** let gilt glow, bloom, or gradient outward. It is leaf in a stamped well:
  hard dark under, one thread of light above.
- **Don't** set the diary's voice in anything but Petit Formal Script, or the visitor's
  in anything but La Belle Aurore. Three hands, fixed roles.
- **Don't** add a spinner, skeleton, progress bar, or streaming cursor. Waiting is the
  bloom.
- **Don't** add a second breakpoint. There is the book laid open and the book held;
  `48rem` is the only line between them.
- **Don't** add a kicker, eyebrow, or overline above a heading. The stationer printed a
  title and a subtitle on the label and nothing above either.
- **Don't** let the page scroll. The interface is one viewport; if content does not
  fit, the content is too long.
