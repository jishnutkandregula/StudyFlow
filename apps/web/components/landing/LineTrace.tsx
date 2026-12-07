"use client";

import { useEffect, useRef } from "react";
import { SF_S, SF_F_STEM, SF_F_TOP, SF_F_MID, SF_CUT, SF_CUT_PATH, SF_VIEWBOX } from "../BrandMark";

/**
 * A decorative guide the comet rides before it reaches the mark. It lives in
 * its own square viewBox scaled with `slice`, so the scale stays uniform and
 * the comet's heading is a true angle rather than a stretched one.
 *
 * `slice` on a wide stage crops the vertical: at 16:9 only y 28–72 is on
 * screen, so the guide is drawn to stay inside that band. It leaves the frame
 * once, at the left edge, to enter from outside.
 */
const FLIGHT = "M-6 66C14 72 24 46 40 44C56 42 58 64 74 62C90 60 96 38 84 33C70 28 50 38 48 50";

/** Phase boundaries within the flight's own timeline. */
const LIFT_END = 0.1;    // page has become sky
const FLY_START = 0.06;  // comet enters
const TRACE_START = 0.4; // comet reaches the mark and starts leaving a line
const TRACE_END = 0.86;  // mark complete
const SETTLE_END = 0.94; // stroke at full weight, comet gone
/** How long the flight runs once the stage is in view. */
const FLIGHT_MS = 5200;
/** Scroll progress at which the zoom through the finished mark begins. */
const ZOOM_START = 0.35;
/** How much of the flight the comet spends dark either side of a lift. */
const LIFT_WINDOW = 0.04;
/** Centres of the five colour fields the flight crosses. */
const FIELDS = [0, 0.25, 0.5, 0.75, 1];

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** Progress across a window, 0 before it and 1 after. */
const ramp = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));

/**
 * The flight. A comet lifts out of the page, crosses a run of colour fields,
 * then reaches the SF mark and draws it stroke by stroke in its wake.
 *
 * The flight plays on its own clock, once the stage has settled into view, so
 * one scroll brings it up and it performs — rather than the viewer having to
 * crank it frame by frame through several screens of scrolling. Only the final
 * zoom through the finished mark stays tied to scroll, because that beat is the
 * handoff to the section below and should happen when the reader moves on.
 * Scrolling out and back replays it.
 *
 * Native scrolling only: nothing is pinned by script and the wheel is never
 * intercepted. Below 900px or under reduced motion the whole scene collapses to
 * a short static panel with the mark already drawn, so nobody waits on an
 * animation to reach the content.
 */
export function LineTrace() {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const flight = useRef<SVGPathElement>(null);
  const comet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = root.current, pane = stage.current;
    const mark = svg.current, guide = flight.current, spark = comet.current;
    if (!section || !pane || !mark || !guide || !spark) return;
    const media = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    // Direct children only: the mask's cut path must stay solid, not get dashed.
    const paths = Array.from(mark.querySelectorAll<SVGPathElement>(":scope > path"));
    let frame = 0;
    // The flight's own clock: `flown` is its progress, `tick` the rAF driving
    // it, `began` the timestamp it started at. Zero means it has not run yet.
    let flown = 0, tick = 0, began = 0;
    let lengths: number[] = [];
    let total = 1;
    let guideLength = 1;
    // Flight-progress positions of the lifts between the mark's strokes.
    let lifts: number[] = [];
    // Offset applied to every flight position so the guide's last point lands
    // exactly on the mark's first. The guide is decorative, so moving it whole
    // costs nothing and removes any jump at the handoff.
    let shiftX = 0, shiftY = 0;

    /** A point on a path in viewport pixels, honouring the SVG's own transform. */
    const at = (path: SVGPathElement, len: number) => {
      const p = path.getPointAtLength(len);
      const m = path.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
    };

    // Dash the strokes by their own measured length so the trace is exact for
    // whatever geometry the mark happens to carry.
    const measure = () => {
      lengths = paths.map(path => {
        const len = path.getTotalLength();
        path.style.strokeDasharray = `${len}`;
        path.style.setProperty("--len", `${len}`);
        return len;
      });
      total = Math.max(1, lengths.reduce((a, b) => a + b, 0));
      // Where each lift falls on the flight's clock. Measuring in progress
      // rather than in path length keeps the darkening the same duration at
      // every lift — a window sized as a fraction of the stroke is crossed in
      // a single frame on the mark's short bars.
      lifts = [];
      let run = 0;
      for (let i = 0; i < lengths.length - 1; i += 1) {
        run += lengths[i];
        lifts.push(TRACE_START + (run / total) * (TRACE_END - TRACE_START));
      }
      guideLength = Math.max(1, guide.getTotalLength());
      const end = at(guide, guideLength), start = at(paths[0], 0);
      shiftX = start.x - end.x;
      shiftY = start.y - end.y;
    };

    const update = () => {
      frame = 0;
      if (!media.matches) return;
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, rect.height - innerHeight);
      // Two clocks. `p` is the flight's own, so the comet performs at its own
      // pace; `sp` is the reader's scroll, and it owns only the exit.
      const sp = clamp01(-rect.top / travel);
      const p = flown;
      const out = ramp(sp, ZOOM_START, 1);

      section.style.setProperty("--lift", ramp(p, 0, LIFT_END).toFixed(4));
      // The label lives on the page's own background and must clear out before
      // the sky covers it, or it is left light-on-cream in the light theme.
      section.style.setProperty("--label", (1 - ramp(p, 0, 0.06)).toFixed(4));
      section.style.setProperty("--settle", ramp(p, TRACE_END, SETTLE_END).toFixed(4));
      section.style.setProperty("--zoom", out.toFixed(4));
      // Light floods late, so the mark is still legible for most of the zoom,
      // then resolves to the page's own ink so the sticky release is invisible
      // rather than a cut from a lit panel to the section below.
      section.style.setProperty("--flash", ramp(out, 0.72, 0.93).toFixed(4));
      section.style.setProperty("--close", ramp(out, 0.86, 1).toFixed(4));
      // Triangular cross-fade: each field owns a window and hands over to its
      // neighbour, so exactly one or two layers are ever visible.
      const step = FIELDS.length > 1 ? 1 / (FIELDS.length - 1) : 1;
      FIELDS.forEach((centre, i) => {
        section.style.setProperty(`--k${i}`, clamp01(1 - Math.abs(p - centre) / step).toFixed(4));
      });

      // The mark is drawn stroke by stroke in the comet's wake: each path is
      // dashed back by its own remaining share of the trace.
      const drawn = ramp(p, TRACE_START, TRACE_END) * total;
      let consumed = 0;
      paths.forEach((path, i) => {
        path.style.setProperty("--t", clamp01((drawn - consumed) / lengths[i]).toFixed(4));
        consumed += lengths[i];
      });

      const flying = p > FLY_START && p < SETTLE_END;
      if (!flying) spark.style.opacity = "0";
      else {
        let path: SVGPathElement, len: number, span: number;
        // The mark is four separate strokes, so the comet has to lift between
        // them. A lit comet teleporting across the frame reads as a glitch, so
        // it darkens into each lift and reignites on the next stroke — the
        // jump happens while there is nothing to see.
        let lit = 1;
        if (p < TRACE_START) {
          path = guide; span = guideLength; len = ramp(p, FLY_START, TRACE_START) * guideLength;
        } else {
          // Find which stroke of the mark the comet is on right now.
          let left = drawn, i = 0;
          while (i < lengths.length - 1 && left > lengths[i]) { left -= lengths[i]; i += 1; }
          path = paths[i]; span = lengths[i]; len = Math.min(left, span);
          const near = lifts.reduce((m, at) => Math.min(m, Math.abs(p - at)), 1);
          lit = clamp01(near / LIFT_WINDOW);
        }
        spark.style.opacity = (Math.min(1, ramp(p, FLY_START, FLY_START + 0.04))
          * (1 - ramp(p, TRACE_END, SETTLE_END)) * lit).toFixed(3);
        const head = at(path, len);
        // A point just behind gives the heading without any stored state.
        const back = at(path, Math.max(0, len - Math.max(1, span * 0.02)));
        const dx = p < TRACE_START ? shiftX : 0, dy = p < TRACE_START ? shiftY : 0;
        const angle = Math.atan2(head.y - back.y, head.x - back.x) * 180 / Math.PI;
        // The sticky stage, not the tall section, is the comet's containing
        // block: offsets have to come off the stage's own box.
        const box = pane.getBoundingClientRect();
        spark.style.transform = `translate(${(head.x + dx - box.left).toFixed(1)}px, ${(head.y + dy - box.top).toFixed(1)}px) rotate(${angle.toFixed(1)}deg)`;
        spark.style.setProperty("--speed", p < TRACE_START ? "1" : "0.55");
      }
    };
    const schedule = () => { if (!frame && !tick) frame = requestAnimationFrame(update); };

    /** Advance the flight on its own clock until it completes. */
    const step = (now: number) => {
      tick = 0;
      if (!began) began = now;
      flown = clamp01((now - began) / FLIGHT_MS);
      update();
      if (flown < 1) tick = requestAnimationFrame(step);
    };
    const play = () => { if (!began && !tick) tick = requestAnimationFrame(step); };
    /** Rewind once the stage is well clear, so a second visit performs again. */
    const rewind = () => {
      cancelAnimationFrame(tick); tick = 0; began = 0; flown = 0;
      schedule();
    };

    const sync = () => { section.classList.toggle("is-enhanced", media.matches); measure(); schedule(); };
    sync();

    // Start when the stage has actually settled into view, not when its first
    // pixel appears: the flight should play to someone looking at it.
    const seen = new IntersectionObserver(entries => {
      if (!media.matches) return;
      for (const entry of entries) {
        if (entry.intersectionRatio > 0.95) play();
        else if (!entry.isIntersecting) rewind();
      }
    }, { threshold: [0, 0.95] });
    seen.observe(pane);

    const fonts = document.fonts?.ready;
    if (fonts) fonts.then(sync).catch(() => {});
    media.addEventListener("change", sync);
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(tick);
      seen.disconnect();
      media.removeEventListener("change", sync);
      removeEventListener("scroll", schedule);
      removeEventListener("resize", sync);
    };
  }, []);

  return <section className="sf-trace" ref={root} aria-label="StudyFlow">
    <div className="sf-trace-stage" ref={stage}>
      <div className="sf-sky" aria-hidden="true">
        {FIELDS.map((_, i) => <i key={i} className={`sf-sky-${i}`} />)}
        <u className="sf-stars" />
      </div>
      <svg className="sf-flight" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path ref={flight} d={FLIGHT} fill="none" stroke="none" />
      </svg>
      <span className="sf-overline">ONE MARK. ONE HONEST READ ON THE WEEK.</span>
      <svg ref={svg} className="sf-trace-mark" viewBox={SF_VIEWBOX} fill="none" aria-hidden="true">
        <mask id="sf-trace-cut" maskUnits="userSpaceOnUse" x="7" y="4" width="95" height="95">
          <rect x="7" y="4" width="95" height="95" fill="#fff" />
          <path d={SF_CUT_PATH} stroke="#000" strokeWidth={SF_CUT} />
        </mask>
        <path d={SF_S} mask="url(#sf-trace-cut)" />
        <path d={SF_F_STEM} />
        <path d={SF_F_TOP} />
        <path d={SF_F_MID} />
      </svg>
      <div className="sf-comet" ref={comet} aria-hidden="true"><i /><b /></div>
      <div className="sf-trace-close" aria-hidden="true" />
      <a className="sf-trace-skip" href="#how-it-works">Skip ahead ↓</a>
    </div>
  </section>;
}
