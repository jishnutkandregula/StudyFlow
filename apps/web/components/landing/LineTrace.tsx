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

/** Phase boundaries in scroll progress. Shared by the script and the comments. */
const LIFT_END = 0.1;    // page has become sky
const FLY_START = 0.06;  // comet enters
const TRACE_START = 0.4; // comet reaches the mark and starts leaving a line
const TRACE_END = 0.86;  // mark complete
const SETTLE_END = 0.94; // stroke at full weight, comet gone
/** Centres of the five colour fields the flight crosses. */
const FIELDS = [0, 0.25, 0.5, 0.75, 1];

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** Progress across a window, 0 before it and 1 after. */
const ramp = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));

/**
 * Scroll-led flight. A comet lifts out of the page, crosses a run of colour
 * fields, then reaches the SF mark and draws it stroke by stroke in its wake;
 * the finished mark thickens, then the view zooms through it into the section
 * below.
 *
 * Native scrolling only: progress is read from the section's own rect, nothing
 * is pinned by script and the wheel is never intercepted. Below 900px or under
 * reduced motion the whole scene collapses to a short static panel with the
 * mark already drawn, so nobody is made to scroll through an animation.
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
    let lengths: number[] = [];
    let total = 1;
    let guideLength = 1;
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
      const p = clamp01(-rect.top / travel);

      section.style.setProperty("--lift", ramp(p, 0, LIFT_END).toFixed(4));
      // The label lives on the page's own background and must clear out before
      // the sky covers it, or it is left light-on-cream in the light theme.
      section.style.setProperty("--label", (1 - ramp(p, 0, 0.06)).toFixed(4));
      section.style.setProperty("--settle", ramp(p, TRACE_END, SETTLE_END).toFixed(4));
      section.style.setProperty("--zoom", ramp(p, SETTLE_END, 1).toFixed(4));
      // Light floods late, so the mark is still legible for most of the zoom,
      // then resolves to the page's own ink so the sticky release is invisible
      // rather than a cut from a lit panel to the section below.
      section.style.setProperty("--flash", ramp(p, 0.95, 0.985).toFixed(4));
      section.style.setProperty("--close", ramp(p, 0.975, 1).toFixed(4));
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
      spark.style.opacity = flying ? Math.min(1, ramp(p, FLY_START, FLY_START + 0.04) * (1 - ramp(p, TRACE_END, SETTLE_END))).toFixed(3) : "0";
      if (flying) {
        let path: SVGPathElement, len: number, span: number;
        if (p < TRACE_START) {
          path = guide; span = guideLength; len = ramp(p, FLY_START, TRACE_START) * guideLength;
        } else {
          // Find which stroke of the mark the comet is on right now.
          let left = drawn, i = 0;
          while (i < lengths.length - 1 && left > lengths[i]) { left -= lengths[i]; i += 1; }
          path = paths[i]; span = lengths[i]; len = Math.min(left, span);
        }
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
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const sync = () => { section.classList.toggle("is-enhanced", media.matches); measure(); schedule(); };

    sync();
    const fonts = document.fonts?.ready;
    if (fonts) fonts.then(sync).catch(() => {});
    media.addEventListener("change", sync);
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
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
