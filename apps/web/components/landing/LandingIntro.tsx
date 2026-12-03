"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { SF_S, SF_F_STEM, SF_F_TOP, SF_F_MID, SF_CUT_PATH, SF_VIEWBOX } from "../BrandMark";

const VISIT_KEY = "sf-intro-seen";

/**
 * The mark drawn rather than placed: a hairline traces each stroke, then the
 * strokes thicken into the real weight. `pathLength="100"` normalises every
 * path, so one set of keyframes drives all four and the two curtain copies stay
 * in step without measuring anything.
 */
function IntroMark({ suffix }: { suffix: string }) {
  const cut = `sf-intro-cut-${suffix}`;
  const delay = (d: string) => ({ "--d": d }) as CSSProperties;
  return <svg className="sf-intro-mark" viewBox={SF_VIEWBOX} fill="none" aria-hidden="true">
    <mask id={cut} maskUnits="userSpaceOnUse" x="9" y="6" width="84" height="84">
      <rect x="9" y="6" width="84" height="84" fill="#fff" />
      <path className="sf-intro-cut" d={SF_CUT_PATH} stroke="#000" />
    </mask>
    <g className="sf-intro-strokes">
      <path d={SF_S} pathLength="100" mask={`url(#${cut})`} style={delay("0s")} />
      <path d={SF_F_STEM} pathLength="100" style={delay(".14s")} />
      <path d={SF_F_TOP} pathLength="100" style={delay(".24s")} />
      <path d={SF_F_MID} pathLength="100" style={delay(".32s")} />
    </g>
  </svg>;
}

export function LandingIntro() {
  const [show, setShow] = useState(false);
  const uid = useId().replace(/:/g, "");
  const playThisMount = useRef<boolean | null>(null);
  useEffect(() => {
    // A visit lasts for this tab's session. Storage failure must never block entry.
    // Preserve the decision when React Strict Mode reruns effect setup.
    if (playThisMount.current === null) {
      playThisMount.current = true;
      try {
        playThisMount.current = !sessionStorage.getItem(VISIT_KEY);
        sessionStorage.setItem(VISIT_KEY, "1");
      } catch { /* Storage failure can replay after reload; entry still times out. */ }
    }
    if (!playThisMount.current) return;
    setShow(true);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dismiss = () => setShow(false);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" || event.key === "Tab") dismiss(); };
    const timer = window.setTimeout(dismiss, motion.matches ? 180 : 2700);
    motion.addEventListener("change", dismiss);
    window.addEventListener("keydown", key);
    return () => { clearTimeout(timer); window.removeEventListener("keydown", key); motion.removeEventListener("change", dismiss); };
  }, []);
  if (!show) return null;
  return <div className="sf-intro">
    <div className="sf-curtain sf-curtain-left" aria-hidden="true"><IntroMark suffix={`${uid}l`} /></div>
    <div className="sf-curtain sf-curtain-right" aria-hidden="true"><IntroMark suffix={`${uid}r`} /></div>
    <div className="sf-intro-caption" aria-hidden="true">STUDYFLOW</div>
    <button className="sf-intro-skip" onClick={() => setShow(false)}>Skip intro <span aria-hidden="true">↗</span></button>
  </div>;
}
