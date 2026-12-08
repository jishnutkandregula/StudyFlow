"use client";

import { useEffect, useRef, useState } from "react";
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
const LIFT_END = 0.1;    // the field has settled
const FLY_START = 0.06;  // comet enters
const TRACE_START = 0.4; // comet reaches the mark and starts leaving a line
const TRACE_END = 0.86;  // mark complete
const SETTLE_END = 0.94; // stroke at full weight, comet gone
/** How long the flight runs, and how long the mark then opens into the site. */
const FLIGHT_MS = 5200;
const OPEN_MS = 2100;
/** How much of the flight the comet spends dark either side of a lift. */
const LIFT_WINDOW = 0.04;
/** Centres of the five colour fields the flight crosses. */
const FIELDS = [0, 0.25, 0.5, 0.75, 1];
/** The entry runs once per tab, like the curtain before it. */
const VISIT_KEY = "sf-entry-seen";
/** Long enough for the curtain to have finished before scrolling counts. */
const CURTAIN_MS = 3400;

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** Progress across a window, 0 before it and 1 after. */
const ramp = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
/** Smoothstep: eases in and out, so a cross-fade has no corners on it. */
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * The entry. The curtain opens onto a held gradient and an invitation; the
 * first scroll commits to the flight, which plays through and then opens into
 * the site itself.
 *
 * The page does not scroll while this runs — that is the point of it, and it is
 * the one place on the site where the wheel is taken. The cost is real, so the
 * escapes are too: a skip control is on screen the whole time, Escape ends it,
 * and it is shown once per tab. Below 900px or under reduced motion it never
 * mounts at all and the site is simply there.
 */
export function LandingEntry() {
  const [show, setShow] = useState(false);
  const [armed, setArmed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const flight = useRef<SVGPathElement>(null);
  const comet = useRef<HTMLDivElement>(null);
  const decided = useRef(false);

  useEffect(() => {
    // Preserve the decision when React Strict Mode reruns effect setup.
    if (decided.current) return;
    decided.current = true;
    if (!matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)").matches) return;
    try {
      if (sessionStorage.getItem(VISIT_KEY)) return;
      sessionStorage.setItem(VISIT_KEY, "1");
    } catch { /* Storage failure may replay after reload; the escapes still work. */ }
    setShow(true);
  }, []);

  useEffect(() => {
    const stage = root.current;
    if (!show || !stage) return;
    const mark = svg.current, guide = flight.current, spark = comet.current;
    if (!mark || !guide || !spark) return;
    // Direct children only: the mask's cut path must stay solid, not get dashed.
    const paths = Array.from(mark.querySelectorAll<SVGPathElement>(":scope > path"));

    // The page is held still for the duration. Remember what to put back: a
    // reload part-way down the page must not leave the reader stranded.
    const html = document.documentElement;
    const previousOverflow = html.style.overflow;
    const previousBehavior = html.style.scrollBehavior;
    html.style.scrollBehavior = "auto";
    scrollTo(0, 0);
    html.style.overflow = "hidden";

    let raf = 0, began = 0, flown = 0, opened = 0, openedAt = 0;
    let lengths: number[] = [], lifts: number[] = [];
    let total = 1, guideLength = 1;
    // Offset applied to every flight position so the guide's last point lands
    // exactly on the mark's first. The guide is decorative, so moving it whole
    // costs nothing and removes any jump at the handoff.
    let shiftX = 0, shiftY = 0;
    let done = false;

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

    const paint = () => {
      const p = flown;
      stage.style.setProperty("--lift", ramp(p, 0, LIFT_END).toFixed(4));
      stage.style.setProperty("--settle", ramp(p, TRACE_END, SETTLE_END).toFixed(4));
      // The opening is a cross-fade, not a cut. The mark finishes its zoom
      // early; the light blooms behind it and then decays, so by the time the
      // overlay is mostly gone there is little left to switch off; and the
      // overlay's own fade runs long and eased, overlapping the decay. Each
      // stage hands to the next while the previous one is still going.
      stage.style.setProperty("--zoom", ease(ramp(opened, 0, 0.58)).toFixed(4));
      const bloom = ease(ramp(opened, 0.14, 0.44));
      stage.style.setProperty("--flash", (bloom * (1 - ease(ramp(opened, 0.46, 0.95)))).toFixed(4));
      stage.style.setProperty("--close", ease(ramp(opened, 0.34, 1)).toFixed(4));
      // Triangular cross-fade: each field owns a window and hands over to its
      // neighbour, so exactly one or two layers are ever visible.
      const step = FIELDS.length > 1 ? 1 / (FIELDS.length - 1) : 1;
      FIELDS.forEach((centre, i) => {
        stage.style.setProperty(`--k${i}`, clamp01(1 - Math.abs(p - centre) / step).toFixed(4));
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
          const near = lifts.reduce((m, boundary) => Math.min(m, Math.abs(p - boundary)), 1);
          lit = clamp01(near / LIFT_WINDOW);
        }
        spark.style.opacity = (Math.min(1, ramp(p, FLY_START, FLY_START + 0.04))
          * (1 - ramp(p, TRACE_END, SETTLE_END)) * lit).toFixed(3);
        const head = at(path, len);
        // A point just behind gives the heading without any stored state.
        const back = at(path, Math.max(0, len - Math.max(1, span * 0.02)));
        const dx = p < TRACE_START ? shiftX : 0, dy = p < TRACE_START ? shiftY : 0;
        const angle = Math.atan2(head.y - back.y, head.x - back.x) * 180 / Math.PI;
        const box = stage.getBoundingClientRect();
        spark.style.transform = `translate(${(head.x + dx - box.left).toFixed(1)}px, ${(head.y + dy - box.top).toFixed(1)}px) rotate(${angle.toFixed(1)}deg)`;
        spark.style.setProperty("--speed", p < TRACE_START ? "1" : "0.55");
      }
    };

    /** Put the page back exactly as it was and take the overlay away. */
    const release = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      html.style.overflow = previousOverflow;
      html.style.scrollBehavior = previousBehavior;
      setShow(false);
    };

    const step = (now: number) => {
      if (done) return;
      if (!began) began = now;
      flown = clamp01((now - began) / FLIGHT_MS);
      if (flown >= 1) {
        if (!openedAt) openedAt = now;
        opened = clamp01((now - openedAt) / OPEN_MS);
      }
      paint();
      if (opened >= 1) { release(); return; }
      raf = requestAnimationFrame(step);
    };

    const commit = () => {
      if (began || !stage.classList.contains("is-armed")) return;
      stage.classList.add("is-flying");
      raf = requestAnimationFrame(step);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { release(); return; }
      if ([" ", "ArrowDown", "PageDown", "Enter"].includes(event.key)) commit();
    };

    measure();
    paint();
    const fonts = document.fonts?.ready;
    if (fonts) fonts.then(() => { measure(); paint(); }).catch(() => {});
    // The curtain is still over this: scrolling at it should not spend the
    // flight on a screen nobody can see yet, and this overlay's own skip
    // control must not sit under the curtain's.
    //
    // Arm when the curtain actually goes, not on a matching timer. Those
    // usually coincide, but the reader can dismiss the curtain early — and on
    // a fixed timer that would leave the page held with no visible way out
    // for the remainder.
    const armNow = () => {
      if (stage.classList.contains("is-armed")) return;
      stage.classList.add("is-armed");
      setArmed(true);
    };
    let watch = 0;
    let arm = 0;
    if (document.querySelector(".sf-intro")) {
      watch = window.setInterval(() => {
        if (document.querySelector(".sf-intro")) return;
        clearInterval(watch); watch = 0; armNow();
      }, 120);
      // Backstop: the page must never stay held without a visible escape.
      arm = window.setTimeout(() => { clearInterval(watch); watch = 0; armNow(); }, CURTAIN_MS + 600);
    } else {
      arm = window.setTimeout(armNow, 60);
    }

    addEventListener("wheel", commit, { passive: true });
    addEventListener("touchmove", commit, { passive: true });
    addEventListener("keydown", onKey);
    addEventListener("resize", measure);
    return () => {
      clearTimeout(arm);
      clearInterval(watch);
      cancelAnimationFrame(raf);
      removeEventListener("wheel", commit);
      removeEventListener("touchmove", commit);
      removeEventListener("keydown", onKey);
      removeEventListener("resize", measure);
      html.style.overflow = previousOverflow;
      html.style.scrollBehavior = previousBehavior;
    };
  }, [show]);

  if (!show) return null;
  return <div className="sf-entry" ref={root}>
    <div className="sf-sky" aria-hidden="true">
      {FIELDS.map((_, i) => <i key={i} className={`sf-sky-${i}`} />)}
      <u className="sf-stars" />
    </div>
    <div className="sf-entry-drift" aria-hidden="true" />
    <svg className="sf-flight" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path ref={flight} d={FLIGHT} fill="none" stroke="none" />
    </svg>
    <svg ref={svg} className="sf-entry-mark" viewBox={SF_VIEWBOX} fill="none" aria-hidden="true">
      <mask id="sf-entry-cut" maskUnits="userSpaceOnUse" x="7" y="4" width="95" height="95">
        <rect x="7" y="4" width="95" height="95" fill="#fff" />
        <path d={SF_CUT_PATH} stroke="#000" strokeWidth={SF_CUT} />
      </mask>
      <path d={SF_S} mask="url(#sf-entry-cut)" />
      <path d={SF_F_STEM} />
      <path d={SF_F_TOP} />
      <path d={SF_F_MID} />
    </svg>
    <div className="sf-comet" ref={comet} aria-hidden="true"><i /><b /></div>
    <p className="sf-entry-invite" aria-live="polite">
      {armed ? <>START TO SCROLL <span aria-hidden="true">⌄</span></> : null}
    </p>
    {/* The effect owns the page's scroll state, so unmounting is enough:
        its cleanup puts overflow back exactly as it found it. */}
    <button className="sf-entry-skip" onClick={() => setShow(false)}>
      Skip to the site <span aria-hidden="true">↗</span>
    </button>
    <div className="sf-entry-close" aria-hidden="true" />
  </div>;
}
