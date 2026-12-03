"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { SF_S, SF_F_STEM, SF_F_TOP, SF_F_MID, SF_CUT_PATH, SF_CUT, SF_STROKE } from "../BrandMark";

/** Extrusion steps. Enough to read as a solid body without flooding the DOM. */
const DEPTH = 34;
/** Per-step offset, in viewBox units, pointing away from the light. */
const STEP_X = 0.25, STEP_Y = 0.29;
/** Widened to contain the extruded body, which the mark's own box crops. */
const SCULPT_VIEWBOX = "8 2 101 101";

/** Dark face of the extruded body, nearest step to furthest. */
function depthTone(i: number) {
  const t = i / (DEPTH - 1);
  const c = (near: number, far: number) => Math.round(near + (far - near) * t);
  return `rgb(${c(66, 15)} ${c(64, 14)} ${c(76, 20)})`;
}

/**
 * Hero sculpture, built from the real SF vector rather than a generated image,
 * so it stays sharp at any size and matches the mark exactly.
 *
 * The body is the mark repeated along an offset vector to extrude it, with a
 * cool edge above-left and a warm edge below-right peeking out from under the
 * face. All decorative: it carries no product information, and the light sweep
 * and parallax both stop under reduced motion.
 */
export function HeroMotion() {
  const art = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const uid = useId().replace(/:/g, "");
  const cut = `sf-sc-cut-${uid}`, mark = `sf-sc-mark-${uid}`, face = `sf-sc-face-${uid}`;

  useEffect(() => {
    const element = art.current;
    if (!element) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const fine = matchMedia("(pointer: fine)");
    let frame = 0;
    const sync = () => setStill(motion.matches);
    sync();
    const move = (event: PointerEvent) => {
      if (motion.matches || !fine.matches) return;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const box = element.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        element.style.setProperty("--px", `${(-x * 14).toFixed(2)}deg`);
        element.style.setProperty("--py", `${(y * 10).toFixed(2)}deg`);
      });
    };
    const reset = () => { element.style.removeProperty("--px"); element.style.removeProperty("--py"); };
    motion.addEventListener("change", sync);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", reset);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", sync);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", reset);
    };
  }, []);

  const body = <>
    <path d={SF_S} mask={`url(#${cut})`} />
    <path d={SF_F_STEM} />
    <path d={SF_F_TOP} />
    <path d={SF_F_MID} />
  </>;

  return <div className={`sf-hero-art sf-sculpt-art${paused || still ? " is-still" : ""}`} ref={art}>
    <div className="sf-sculpt-stage" aria-hidden="true">
      <span className="sf-sculpt-glow" />
      <svg className="sf-sculpt" viewBox={SCULPT_VIEWBOX} fill="none"
        style={{ "--px": "-7deg", "--py": "4deg" } as CSSProperties}>
        <defs>
          <mask id={cut} maskUnits="userSpaceOnUse" x="7" y="4" width="95" height="95">
            <rect x="7" y="4" width="95" height="95" fill="#fff" />
            <path d={SF_CUT_PATH} stroke="#000" strokeWidth={SF_CUT} />
          </mask>
          <linearGradient id={face} x1="0" y1=".12" x2="1" y2=".88">
            <stop offset="0" stopColor="var(--sf-sc-face-a)" />
            <stop offset=".52" stopColor="var(--sf-sc-face-b)" />
            <stop offset="1" stopColor="var(--sf-sc-face-c)" />
          </linearGradient>
          <g id={mark}>{body}</g>
        </defs>
        <g strokeWidth={SF_STROKE} strokeLinecap="butt" strokeLinejoin="miter">
          {/* Extruded body, far step first so nearer steps paint over it. */}
          {Array.from({ length: DEPTH }, (_, n) => DEPTH - 1 - n).map(i =>
            <use key={i} href={`#${mark}`} x={(i + 1) * STEP_X} y={(i + 1) * STEP_Y} stroke={depthTone(i)} />)}
          {/* Warm bounce below-right and cool key above-left, each left as a
              sliver once the face paints over the rest. */}
          <use href={`#${mark}`} x={0.62} y={0.68} stroke="var(--sf-sc-warm)" />
          <use href={`#${mark}`} x={-0.38} y={-0.42} stroke="var(--sf-sc-cool)" />
          <use href={`#${mark}`} stroke={`url(#${face})`} />
        </g>
      </svg>
      <span className="sf-sculpt-floor" />
      <span className="sf-sculpt-sweep" />
    </div>
    <span className="sf-art-caption">A LITTLE STRUCTURE. ROOM TO BREATHE.</span>
    {!still && <button className="sf-motion-toggle" onClick={() => setPaused(v => !v)} aria-pressed={paused}>
      {paused ? "Play ambient motion" : "Pause ambient motion"}
    </button>}
  </div>;
}
