# StudyFlow visual direction and motion specification

Status: approved overall direction and concept A with **SF**, not S. Reference review
updated 2026-11-22. The owner subsequently approved all remaining concept and asset
gates. The first implementation is on the branch; generated media is now proceeding through the connected
Higgsfield MCP using the owner-selected free unlimited allowance. No production release is implied.

## Evidence and limits

The two supplied recordings were downloaded and sampled locally. Every selected frame
was inspected, with an additional eight-frame pass through the Patike opening at
approximately 0.5-second intervals. Source timestamps below refer to the recordings,
including browser navigation and pauses, not animation durations.

The temporary local filenames were initially reversed: `primary-walkthrough.mov` is
Patike (original recording 1.56.13 AM, 40.3 seconds); `intro-walkthrough.mov` is Inacio
Nakiti (original recording 1.57.44 AM, 48.0 seconds). Use original recording names when
identifying sources. Both have audio tracks; neither has captions. Both audio tracks were transcribed locally with WhisperX small and reviewed on
2026-11-22. Patike narration explicitly requests only the intro: white logo, opening
panels, cloudy start-to-scroll scene, moving dot resolving into the logo, then entry.
Inacio narration emphasizes dots filling on scroll, dispersing into text, light/dark
section contrast, a following dark circle contrasting with text, and particle image
transitions. These are machine transcripts, not a claim of word-perfect transcription.
No audio was uploaded to another provider.

Live browser inspection reached both reference sites. Inacio's hero was inspected at a
narrower viewport than the recording. That tab was then lost before live scroll testing.
Patike's start-to-scroll scene, scroll response, cookie dismissal and Skip transition
to its product view were inspected. Exact easing curves, cursor physics and frame-perfect
timing have not been measured. The primary recording covers only the start of selected
work, not the whole site. Do not claim unseen sections were reviewed.

## Observed choreography and StudyFlow adaptation

| Reference evidence | Observation | Proposed implementation |
| --- | --- | --- |
| Patike, 04–07s | Thin logo strokes reveal, then fill white against deep blue. | Original upright SF SVG with separate left/right groups; stroke reveal and fill with CSS/GSAP timeline. |
| Patike, 07–08s | A central opening reveals the pale scene, widens and settles into a rounded viewport frame. | Two clipped panels translate apart; inner content scales gently to full size. Use transforms and clipping, not generated video for precise logo geometry. |
| Patike, 08–18s | Start-to-scroll invitation holds; scrolling introduces a luminous curved path. | An optional short scroll scene traces the SF path over restrained spectral light. Primary CTA remains available. |
| Patike, 20–23s | The path resolves into a large outline logo on a warm gradient before the product view appears. | SF resolves, scales toward nav placement, then the real product story becomes dominant. |
| Inacio, 03–06s | Monochrome particle portrait resolves beside compact copy and a purple CTA. | Use an original SF light sculpture with particles; keep the headline and CTA as accessible HTML. No borrowed portrait. |
| Inacio, 12–21s | Hero particles spread/expand and become oversized moving name typography while the next section arrives. | Scroll-progress-driven scale and particle dispersion into a large StudyFlow wordmark; transition into the capacity story. |
| Inacio, 24–33s | Light editorial section; a dark circular particle region follows the cursor and reveals alternate text. | Optional decorative reveal on the landing only. All essential explanatory text stays readable without hover. |
| Inacio, 36–39s | Numbered service sequence uses a stable stage and changing heading/graphic with progress rules. | Three pinned chapters: understand capacity, preview a disruption, choose a recovery. GSAP ScrollTrigger on desktop; stacked sections on mobile/reduced motion. |
| Inacio, 42s | Dark process stage with active step emphasis and a large graphic. | Recovery preview with current/disrupted/proposed health and visible Apply/Undo states, using labelled sample data. |
| Inacio, 45s | Large project typography overlays photography; pointer becomes a circular visit affordance. | Transition into the real sample-week preview; optional fine-pointer CTA accent with a normal keyboard focus state. |

The technologies above are proposals, not claims about the references' implementation.
Start with native scrolling. Add GSAP ScrollTrigger for synchronized sections; Lenis is
optional only if native scroll cannot reproduce the approved feel without hurting input.
The planner uses ordinary scrolling and existing action semantics.

## SF intro timing contract

Proposed timing, to tune against the recording after asset review:

- 0–0.55s: SF outline/solid silhouette emerges.
- 0.55–0.90s: mark fills warm white.
- 0.90–1.80s: left/right panels part and reveal the hero.
- 1.80–2.70s: mark resolves into its compact nav form; overlay releases completely.
- Absolute fail-safe: release by 3 seconds even if media fails to load.

The optional scroll-led line-to-logo sequence must not extend the blocking intro.
Skip is visible and keyboard reachable from the first frame. Escape skips. Do not wait
for video download. Once per visit is represented by session-scoped storage; returning
from /app should not replay it. Reduced motion gets a brief opacity transition and no
pinning, cursor trail, particle displacement, zoom or compulsory animated scene.

## Visual system

Dark default: near-black ink, slightly lifted charcoal surfaces, warm-white text and quiet
neutral borders. Low-opacity cyan, indigo, violet and peach light stays at the edges and
behind decorative imagery, inspired by the supplied Profico image. Avoid rainbow text,
rainbow status indicators and gradients behind dense schedule text.

Light mode: warm off-white canvas, white surfaces, charcoal text and the same spectral
accents at lower saturation. Define all surfaces, focus rings and status colors as theme
tokens. Status includes a text label and icon, never color alone.

Typography: upright geometric/grotesk display type with generous scale and tight but
readable spacing; a neutral sans for controls, estimates and explanations. Prefer one
locally hosted variable sans family across both roles to limit font payload. Final font
selection requires license/source verification. No italic serif accents or italic copy.

## Landing sequence and honest copy

1. Short SF curtain intro, opening directly into the hero.
2. Hero: **An academic recovery engine.** Supporting copy: see what fits around your
   commitments, understand pressure points, and review a recovery plan when the week changes.
3. Capacity chapter: Flow Health and deadline-specific evidence; clearly state that
   estimates and missing dates limit the assessment. No universal feasibility guarantee.
4. Disruption chapter: labelled example of unavailable study time; compare the current
   and disrupted plan before offering a computed option.
5. Recovery chapter: proposed sessions, remaining unplaced work, Apply and Undo. Do not
   show an automatically successful recovery when work cannot fit.
6. Real sample-week preview and links to /app?sample=1 and /app. Preserve the existing
   local demo; landing must make no API calls and create no session.
7. Explainable estimates and read-only connections as supporting features.
8. Privacy statement and closing CTA. No testimonials, invented usage numbers or results.

New branch capabilities must not be advertised on deployed main until the matching
API and web changes are released together. Do not imply decomposition, recommendations,
Calendar write-back or an AI assistant already exist.

## App treatment

Flow Health remains the first substantive card, above today's work. Desktop: a restrained
navigation rail, wide assessment and calendar area, and compact assignment context.
At 375px: one column, health first, next session second, then a readable agenda; no
horizontal page scrolling. Existing setup, import review, estimates, preferences, privacy,
sample labelling, autosave and deletion remain available.

Recovery stays an explicit review surface: desktop side panel/mobile bottom sheet, with
current/disrupted/proposed health, reasons, changed sessions and unplaced work. Apply is
the only commit action; Undo remains visible after application. Use short opacity/position
transitions without delaying interaction. Keep the light/dark control visible.

Future Ask StudyFlow design only: bottom-right trigger, desktop side panel/mobile sheet,
proposal card with Apply/Cancel and resulting health. Do not add a working trigger, chat
route, API key, provider or transcript storage in this phase.

## Asset production specification

| Asset | Intended output | Animation and use |
| --- | --- | --- |
| Approved concept A, SF refinement | Monochrome SF master; split groups; small-size variant | Flat vector geometry, identifiable at 16/24/32px. CSS/SVG intro and nav use, not a raster logo baked into video. |
| Spectral SF sculpture | One 16:9 high-resolution still plus mobile crop and poster | Sculpted dark/chrome SF edges lit with restrained cyan/violet/peach. Negative space for HTML text. Gentle depth/scale on landing. |
| Ambient light loop | One 6–8 second silent 16:9 clip derived from the approved still | Slow light travel and minimal camera drift; no generated typography, no UI, no flashing or rapid cuts. Pauses offscreen; static poster under reduced motion. |
| Product and health graphics | Real HTML/SVG using labelled sample data | Deterministic health labels, dates, capacity and recovery cards. Never generated screenshots with invented numbers. |

No additional stock photos, portraits or background videos are planned. Reuse one visual
family to keep the product coherent and the download small. Produce the still first and
review it before spending on video. The owner has approved asset generation and use; service authentication and any
provider-specific billing confirmation are separate requirements.

Intended provider: Higgsfield. Request ChatGPT Image 2.5 and Seedance 2.5; query the actual
model catalog before selecting an available successor. The connected MCP is now working. All generations use `use_unlim: true`; credit billing
is not authorized. GPT Image 2.5 still job: `760e9009-b6f7-416d-b52a-f55dc3e9a9cf`
(completed, inspected). Seedance 2.5 ambient clip job:
`9fb6a95b-070b-457c-ae56-168c62b17b1e` (6 seconds, 720p, silent; pending review).
The original image is a decorative SF sculpture, not a replacement for the precise
vector brand mark. A 900px square crop is 31,166 bytes in WebP.

Still prompt ready for generation:

> Original luxury academic productivity brand sculpture: a bold upright interlocking
> SF monogram, unmistakably both S and F, simple geometry with a clean vertical split,
> floating above near-black charcoal. Brushed dark metal with delicate cyan, indigo,
> violet and warm peach rim light, extremely restrained spectrum, soft atmospheric
> falloff, fine natural grain. Sculptural architectural precision, generous negative
> space for separately rendered website text, elegant controlled studio lighting.
> No extra letters, words, interface, charts, icons, people or copied brand symbols.

Video prompt after still approval:

> Preserve the approved SF geometry and composition exactly. One slow continuous light
> sweep across its edges with almost imperceptible camera drift; dark quiet background,
> restrained spectral highlights. End near the starting pose for an unobtrusive loop.
> No morphing letters, additional objects, text, rapid movement, flashing or sound.

## Acceptance checks after implementation

- Desktop and 375px screenshots in both themes; keyboard, visible focus and readable contrast.
- Skip/Escape/timeout/revisit and reduced-motion intro behavior; no intro on /app.
- No landing API requests, session creation or private workspace data in the demo.
- Real browser onboarding, import review, recovery preview/revalidation/Apply/Undo,
  autosave reload and deletion using isolated test data.
- Poster-first media, lazy loading below the fold, mobile crop, paused offscreen video;
  target one compressed loop under 2 MB and hero still under 200 KB, then measure quality.
- All required API and web checks before commits. No merge, push or deployment without
  explicit instruction.

## Implementation checkpoint — 2026-11-22

The landing now uses an original split SF vector, a 2.7-second skippable curtain intro
with CSS fail-safe, native sticky recovery chapters, upright Geist, spectral theme tokens,
and a real planner-derived public example. The example deliberately ends Tight with zero
reserve after a selected-day cap increase; it never claims a perfect recovery. Its fixture
is regenerated by `apps/api/scripts/generate_landing_demo.py` and checked against the real
recovery engine in the API suite. The landing does not fetch the planner or private workspace.

The app keeps its existing action handlers. Flow Health is now above the connection ribbon;
shared surfaces/type/navigation use the SF identity. Dark is the default; saved light choice
is preserved. No chat has been added. No generated imagery or video is represented as done.

Remaining visual work: the reference's particle-to-wordmark scroll transition, contrasting
editorial cursor reveal, and the longer optional line-to-logo scroll sequence require further
implementation and browser tuning. The CSS/SVG hero is the current vector treatment, not
a generated Higgsfield sculpture. Browser screenshot/viewport checks have repeatedly lost
the Mac connection; desktop and 375px visual acceptance are still outstanding.

## Follow-up implementation

Added a native-scroll particle field that settles into the StudyFlow wordmark, plus
a contrasting light editorial panel with a fine-pointer circular inversion reveal.
Mobile and reduced-motion visitors get static type and ordinary stacked content.
The particle canvas redraws on scroll/resize/theme changes, rather than running an
unbounded animation loop. Exact visual timing still needs browser acceptance.
The longer line-to-logo scroll sequence and Higgsfield-generated media remain open.

Prior browser inspection successfully rendered the dark hero at desktop and 375px.
At 375px the document width equalled the viewport and the measured landing elements
did not overflow. This does not establish app or recovery interaction acceptance.

## Frame-level reference review — 2026-12-03

Earlier passes compared the implementation against the written table above rather
than against the recordings. This pass extracted and inspected frames directly
(Patike at 3–9s, 11–23s, 26–35s; Inacio at 4–46s, both 3024x1778 at 120fps) and
compared them with rendered screenshots of the branch at 1440x850.

Two defects were found and fixed:

- The editorial lens was a hard-edged circle using `mix-blend-mode: difference`.
  Over the headline this produced muddy off-palette colour (olive, mauve) and read
  as a rendering fault rather than an effect. The reference uses an opaque
  particle disc with a dissolving edge that reveals alternate copy. Replaced with
  an opaque dark layer carrying a fine dot grain, masked by a stepped radial
  gradient. The lens layer repeats the overline and body verbatim and swaps only
  the closing phrase, whose rendered width was measured in the shipping font and
  matched to within 5px so the centred lines stay registered. The lens is
  `aria-hidden` and now also requires `min-width: 900px`, matching the other
  scroll enhancements; previously a narrow desktop window still rendered it.
- The particle field sampled the glyph mask on a 6px grid at 1200x600 with a
  uniform 1.6px dot, which resolved into a sparse scatter rather than a legible
  wordmark. The backing store is now 2400x1200 with per-dot size, alpha and
  deterministic jitter, start positions precomputed once, and `fillRect` in place
  of `arc`. Measured at roughly 61fps while scrolling the section in headless
  Chromium; dot count rose about fourfold.

Frame-level visual acceptance on the owner's own display, and on a physical
phone, is still outstanding; the comparisons here were made in headless Chromium.

## Framing, navigation and the line-to-logo scene — 2026-12-03

The three remaining reference signatures were then built, at the owner's
direction and ahead of the spec as written.

**Rounded inset viewport frame.** The reference holds the page inside a fixed
rounded window with a dark surround. Rather than make an inner element the
scroll container, which would have broken native scrolling, scroll restoration
and every `getBoundingClientRect` reading in the scroll components, the frame is
painted as a fixed overlay: a rounded rect with one large spread shadow filling
everything outside it, plus an inset hairline so the edge reads in both themes.
It is `pointer-events: none` and purely decorative. The two sticky stages now
pin to the frame's inner edge rather than the viewport, and the landing carries
matching padding. Below 900px the inset collapses to zero and the frame is
removed, so the planner and small screens are untouched.

**Floating pill navigation.** The full-width bar becomes a centred sticky pill
with a blurred translucent fill. Sticky rather than fixed, so it needs no scroll
listener. DOM order is unchanged, so the skip link remains the first tab stop
and the theme toggle stays visible. Below 900px the original bar returns.

**Line-to-logo scene.** A new section between the hero and the particle field.
Scroll progress drives three custom properties: the panel warms from the page
ink to a dusk mauve-to-amber gradient, a luminous stroke traces the SF outline
via `stroke-dashoffset`, and the mark then fills as the scene settles. Stroke
lengths are measured with `getTotalLength` so the trace is exact for whatever
geometry the mark carries; the path data is now shared with `BrandMark` rather
than duplicated. The scene is skippable from a keyboard-reachable control that
jumps to the recovery engine. Nothing is pinned by script and the wheel is never
intercepted. Below 900px or under reduced motion the section collapses to a
short static panel with the mark already drawn, so nobody is made to scroll
through an animation to reach the content.

The generated media is unchanged: the mark is traced from its own vector, not
from a generated asset, as the asset specification above requires.

Verified in headless Chromium at 1440x850 and 375px, in both themes: 22 browser
QA assertions, 8 lens and fallback assertions, and 15 framing, reduced-motion
and accessibility assertions, alongside ruff, 171 API tests, 13 web tests and
tsc. Acceptance on the owner's own display and on a physical phone remains
outstanding.

## Reference pass, 2026-12-07 — opening and flight rebuilt from frames

The owner supplied two fresh Patike recordings (6.5s and 6.2s, 120fps) plus ten
stills. Both were sampled locally at 10 and 20fps and inspected frame by frame.
Two things the earlier adaptation had wrong are now corrected against what the
frames actually show rather than against a written description of them.

**The opening is a wipe, not a draw.** The reference does not trace its monogram
stroke by stroke. A horizontal line travels bottom to top, revealing the contour
of the complete letterform (~0.45s), and a second pass on the same line fills it
solid (~0.30s). At every intermediate frame the shape is cut cleanly on a
horizontal, which a path trace never produces. Our intro now stacks two copies of
the mark — a 1.1-weight hairline and the 5.5-weight solid — each clipped by its
own rising `inset()`, the solid starting 0.56s after the hairline. The clip lives
on a wrapping element, not the SVG group: percentage insets on a group resolve
against its own bbox, which moves with the geometry.

**Light finds the seam before the halves part.** At 5.20s a bright one-pixel
vertical line appears at dead centre while the mark ghosts to roughly a third;
only then does that line become the aperture, widening over ~0.5s. The seam is a
dedicated element so it reads on a dark hero as well as the reference's near-white
cloud plate, and it is faded out by the time the gap exceeds its own width.

**The scroll half is a flight.** The second recording shows the invitation text
fading, a comet lifting out of the scene, crossing a run of colour fields —
lavender, orange, violet, a deep starfield, then gold — and finally tracing the
monogram in its own wake before the view zooms through the finished mark into the
site. `LineTrace` is rebuilt to that shape. One scroll progress value drives five
cross-fading sky layers (triangular windows, so only one or two are ever
painted), the comet, the per-stroke trace and the zoom. The comet's position comes
from `getPointAtLength` on whichever path is active, converted through
`getScreenCTM`, so it is exact in both the guide's sliced square viewBox and the
mark's. The guide is translated once so its last point coincides with the mark's
first, which removes the handoff jump without hand-fitting coordinates; a test
pins that gap under 12px. The guide is authored inside the y-band `slice` leaves
on screen at 16:9. The scene closes by flooding to light and then resolving to the
page's own background, so the sticky release is invisible rather than a cut.

The scene's label keeps the page's text colour and clears before the sky covers
it; forcing it near-white left it invisible on the light theme's cream page for
the first fraction of the scroll.

Unchanged: nothing is pinned by script, the wheel is never intercepted, the mark
is traced from its own vector rather than a generated asset, and below 900px or
under reduced motion the whole scene still collapses to a short static panel with
the mark already drawn.

Verified in headless Chromium at 1440x850, 760px and 375px, in both themes: 22
browser QA assertions, 8 lens and fallback assertions, 16 framing and
accessibility assertions, and 29 opening-and-flight assertions covering wipe
ordering, mask-id uniqueness, the reduced-motion and narrow collapses, and the
guide-to-mark handoff — alongside 171 API tests, 13 web tests and tsc. Acceptance
on the owner's own display and on a physical phone remains outstanding.

### Owner review, 2026-12-07 — three corrections

**The hero light now spans the hero and fades before its edge.** The ambient
gradient was inset to the art column and met the hero's `overflow: clip` at full
strength, drawing a hard horizontal line across the section just under the
buttons. It now covers the full width — warm at top left, cool and violet to the
right — and carries a `mask-image` that takes it to nothing by 88% of its height,
so the clip has nothing left to cut. Checked in both themes; the only lines left
at that edge are the intended rules.

**The opening is slower.** The timeline runs 3.3s instead of 2.9s. The contour
and fill wipes keep their own absolute delays, so only the hold and the aperture
lengthen: the aperture now opens over 0.73s rather than 0.52s.

**The flight plays itself.** It was tied to scroll across 340vh, which meant
cranking the comet frame by frame through three and a half screens. It now runs
on its own clock for 5.2s, started by an `IntersectionObserver` once the stage is
95% in view, and the section is 180vh. Only the closing zoom stays scroll-driven,
from 35% of the section's travel, because that beat is the handoff to what
follows and belongs to the reader moving on. Scrolling clear and returning
replays it.

That change exposed a real defect. The mark is four separate strokes, so the
comet must lift between them, and a lit comet crossing the frame in one frame
reads as a glitch. It now darkens into each lift and reignites after it. The
window is measured in flight progress, not as a fraction of the stroke: sized as
a fraction, the mark's short bars crossed the whole window within a single frame
and the comet jumped at full brightness. The test records the comet every frame
and asserts that every step over 110px — cruising is around 20 — happens while it
is dark, and separately that the median step stays well clear of that threshold,
so the two cannot be confused.

Verified: 22 browser QA assertions, 8 lens and fallback, 16 framing and
accessibility, and 33 opening-and-flight assertions, alongside 171 API tests, 13
web tests and tsc.

**The hero's hard line was its own clip, not the gradient.** The framed branch
pinned the hero to `height: calc(100svh - 196px)`. On a 1500x800 window that is
604px, about 100px short of what the hero holds, and since the hero clips, the
edge sliced straight through the art caption and hid the foot row — which read
as a hard horizontal line under the buttons. It is now a `min-height`, so the
hero still aims at one framed screen but grows rather than cutting content.
Checked at 1280x720, 1440x850, 1500x800 and 1920x1080: the foot sits inside the
hero at every one.

### Owner review, 2026-12-07 — the flight becomes the entry

The flight is no longer a section part-way down the page. The sequence the owner
asked for, and the one the reference actually performs, is: curtain opens onto a
held screen with a drifting gradient and an invitation; the first scroll commits
to the flight; the flight opens into the site.

`LineTrace` is gone and `LandingEntry` replaces it — a fixed overlay rather than
a section, so nothing about the page's own layout depends on it. The curtain sits
above it at a higher z-index, so the aperture reveals the held screen rather than
the hero. When the flight finishes, the overlay floods to light and clears,
revealing the page underneath.

**The page is held still while it runs.** This is the one place on the site where
the wheel is taken, and it is deliberate: the owner does not want readers carried
past it. The cost is real, so the escapes are too — a skip control is on screen
throughout, Escape ends it, it shows once per tab, and it never mounts at all
below 900px or under reduced motion, where the site is simply there. Scrolling
while the curtain is still up does not spend the flight on a screen nobody can
see yet; the overlay arms only once the curtain has cleared.

The intro's credit line now reads DESIGNED & DEVELOPED BY / JISHNU KANDREGULA,
set over two lines as the reference sets its own.

**A test that was measuring the wrong thing.** The lift check compared how far
the comet moved between consecutive frames, then how fast. Both are unreliable:
the recorder samples on its own animation frame, so when frames arrive
irregularly — which they do at the moment the flight starts — a cruising comet
registers as a jump, and once as 7 px/ms at full brightness. Distance and speed
were both proxies. The invariant that matters is simply that the comet goes dark
at each lift, so the test now counts how many times its opacity dips below 0.15
and returns, and requires at least the mark's three lifts. That holds at any
frame rate.

Verified: 22 browser QA assertions, 8 lens and fallback, 13 framing and
accessibility, and 39 opening-and-entry assertions covering the hold, the arming
delay, both escapes, the release, and the comet's lifts — alongside 171 API
tests, 13 web tests and tsc.

**The ambient light is no longer the hero's.** It was painted inside the hero,
which clips, so it stopped dead at the hero's own box at both edges: a hard line
under the buttons, and a black band across the top behind the nav. Masking the
bottom treated one symptom. It now lives in its own layer, `.sf-ambient`,
spanning the nav and the hero together and fading out on its own terms. It sits
at z-index 0 and the nav comes later in the document, so the pill still paints
over it and stays legible; contrast checks pass unchanged in both themes.

**The entry did not fade into the site; it was switched off.** The overlay's
mount animation carried `animation-fill-mode: both`, and a forwards fill keeps
the final keyframe winning over a declarative value in the cascade — so
`opacity: calc(1 - var(--close))` never applied and the overlay was simply
removed when its timer ended. The closing cross-fade had been written but was
dead code. The fill is now `backwards`.

With it live, the opening was re-cut as overlapping stages rather than a queue:
the mark finishes its zoom by 58%, the light blooms and then *decays* while the
overlay's own fade runs long and eased over the last two thirds, and the overlay
drifts forward slightly as it dissolves. Only the overlay is transformed — the
page beneath carries a fixed frame and a sticky nav, and a transform on an
ancestor of those would re-root their containing block. Measured in the page:
2.08s, with roughly 900ms of genuine cross-fade.

A test now pins it, and was checked against the bug it is for: reinstating the
forwards fill drops the cross-fade from twelve frames to two and fails it.

Browser QA now marks the entry as already seen. It is a full-viewport overlay
that holds the page until someone scrolls, so left to mount it swallows clicks
aimed at the nav, and whether it has cleared by the time a test clicks is a
race — which is what made the theme-toggle assertion fail intermittently. The
entry's own behaviour is covered in verify3.

**Two skip controls in one corner.** The curtain's "Skip intro" and the entry's
"Skip to the site" both sit bottom-right at 28px, so for the curtain's first few
seconds they were stacked on top of each other. The entry's is now held at
opacity 0 with pointer-events off until the overlay arms.

Arming moved with it. It had been a fixed timer matching the curtain's length;
it now watches for the curtain actually leaving the document, with that timer
kept only as a backstop. On a fixed timer a reader who dismissed the curtain
early was left with the page held and no visible way out for the remainder —
Escape still worked, but nothing on screen said so.

One of the escape tests had been passing for the wrong reason: Playwright will
click an element at opacity 0 with pointer-events none, so clicking the entry's
skip early proved nothing about whether a reader could. It now waits for the
control to be reachable and asserts that before pressing it.

### Owner review, 2026-12-08 — the planner's first screen

The landing had the attention; the product behind it opened on status. A
student arriving at the planner saw a title, a success toast, a sample notice
and the capacity card — and "Lab 6 · Shortest paths. 50 minutes of focused
work, protected from everything else", the thing anyone opens the planner for,
sat around 1,100px down on both desktop and phone.

The overview now leads, with the capacity read and the connection prompts after
it. The order flips when nothing has been imported yet: with no work to show,
connecting *is* the next move and the overview has only an empty state to offer.
Measured with the toast cleared: the next-move card now starts at 212px of 900
on desktop and 371px of 844 on a phone, from roughly 1,100 in both cases. A QA
assertion pins it at both sizes.

Two things around it. The sample notice was a three-line dashed amber box above
the first thing worth reading, and is now one quiet line. And Replan was set to
full width under 480px, which made a cream slab the loudest element on a phone,
above any of the plan it refers to; it is an inline control there now.

The ambient light stopped at the door — the landing spends real effort on it and
the workspace read as flat black. The two existing sources were at .09 and .06;
they are at .17 and .13, with a third warmer one low on the left, matching the
hero's own arrangement. Still well under the blur and well behind the content;
contrast is unchanged.

Not addressed, and worth doing: Flow Health says "only 0 usable minutes remain
before the limiting deadline" on the same card that shows "Usable reserve 3h
25m" and "Free study time 18h 30m". All three are correct — nothing spare before
Wednesday's deadline, 3h 25m spare across the window to Sunday — but three
numbers that look like they contradict each other is a fast way to lose trust in
the engine.

Verified: 24 browser QA assertions, 8 lens and fallback, 13 framing and
accessibility, 43 opening-and-entry, 171 API tests, 13 web tests, tsc.

**Flow Health's three spare-time figures.** The card stated "only 0 usable
minutes remain before the limiting deadline" beside "Usable reserve 3h 25m" and,
on the next card over, "Free study time 18h 30m". All three were right: nothing
spare before Wednesday's deadline, 3h 25m spare across the window to Sunday,
18h 30m of free study time before the last deadline. Three nearly identical
labels over three different spans read as a contradiction, and a student who
believes the numbers disagree stops trusting any of them.

Nothing in the arithmetic changed; each figure now carries its span. The summary
reads "All dated work is placed. Nothing is spare before the tightest deadline;
the totals below cover the whole window." The metric is labelled "Reserve this
window". The bottleneck line carries its own figure — "Limiting deadline: Wed,
Dec 9 · 11:59 PM — 0m spare before it" — so the two sit beside their scopes.

An API test pins the scoping at both a zero and a non-zero bottleneck, and
asserts the bottleneck's figure is the one the sentence is about. Changing the
wording invalidated the landing demo snapshot, which is the snapshot test doing
its job; it was regenerated from the engine.

**Buttons drawn over copy in the next-move card's empty state.** The card's
actions were pinned to its bottom edge with absolute positioning while the copy
above them flowed normally, so a two-line paragraph ran straight underneath the
buttons. Nothing bounds how long that copy is, which is why the populated state
— with one short line — never showed it. The card is a column now and the
actions are pushed down by the layout rather than lifted out of it.

The regression test took three tries to make honest, and each failure is worth
recording. It passed against the broken CSS at first because the suite shares
one browser context and an earlier test had already populated the workspace, so
`/app` was never the empty state. Clearing `localStorage` did not help either:
the workspace is saved server-side against a session cookie, so the backend kept
handing back the same populated week. The test builds its own context now. It
also reports how many controls and copy blocks it measured and fails when there
are too few, because a probe that finds nothing to measure must not read as a
pass — that is precisely how it was passing before. Verified against the fault:
with the fix removed it reports both buttons.

### First real Canvas import, 2026-12-08

Seven assignments across three courses, imported from the owner's own Canvas
calendar feed. Due dates, times and course codes came through, each estimate
carried its reason, and the engine reported the week as overloaded with a
specific shortfall — "Final Exam: 1h 50m still unplanned. Needs 240 more
minutes but only 150 free minutes remain before it is due." Three faults showed
up that no amount of sample data had surfaced.

**Exam sessions were labelled as the exam.** The plan read "Final Exam · Today
7:00 PM · 50m". The estimate had always been prep time, but sessions carried the
task's own title, so a plan appeared to announce an exam at seven on a Tuesday
evening — alarming and untrue. A session is the work StudyFlow schedules, not
the thing that work is for, so an exam's sessions are now labelled `· prep`.
Titles that already say prep, review, study or revision are left alone, and a
task with no category is not guessed at.

That fix would never have fired. The planner had no category on its task model
and the payload builder did not send one, so the labelling worked in unit tests
and could not have worked once on a real plan. Both are now tested: the label
rule in the API, the field reaching the request in the web suite.

**A one-hour survey was split 45 minutes, a ten-minute break, then 15.** The
rule that avoids leftovers under fifteen minutes was shrinking the first session
to drag the tail up to the floor. It cleared the floor and still read as
nonsense. A leftover is now absorbed into the session instead, where the room
allows — capped at a quarter over the focus length, so someone working in
25-minute blocks still gets 25-minute blocks rather than 35. The old test
asserted `[45, 15]` exactly; it was rewritten to state the invariant that
matters, with a second test for the short-focus case.

**Not a fault:** the AlcoholEdu item shows "Alcohol Edu Survey Part 2" as its
course. That is the course name in the feed — a compliance module the school
runs as a Canvas course. The parser read it correctly.

**The intermittent verify3 failure, finally caught.** Two assertions, both of
them wrong rather than the product. "The invitation leaves once committed" read
the opacity 400ms after the wheel, part-way through a 0.5s transition. "The
overlay cross-fades" counted frames in the mid-opacity band and required eight —
which measures the frame rate, not the fade, and is the same mistake made
earlier with the comet's lifts. It now measures how long the overlay spent
part-way, which is frame-rate independent. A third apparent failure was two
suites running against one dev server at once, not a flake.
