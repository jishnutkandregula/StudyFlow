"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SF_S, SF_F_STEM, SF_F_TOP, SF_F_MID, SF_CUT_PATH, SF_VIEWBOX } from "../BrandMark";

const VISIT_KEY = "sf-intro-seen";

/**
 * One copy of the mark at a given weight. The reference reveals its monogram by
 * a horizontal wipe travelling bottom to top — contour first, then the solid
 * letterform rising through it — rather than by tracing each stroke end to end.
 * Two of these stacked give that read: a hairline copy and a full-weight copy,
 * each clipped by its own rising `inset()`.
 *
 * The clip lives on the wrapping element, not the <g>: percentage insets on an
 * SVG group resolve against the group's own bbox, which moves as the geometry
 * changes. A div's box is the stage, and the stage does not move.
 */
function MarkCopy({ suffix, weight, cut }: { suffix: string; weight: number; cut: number }) {
  const id = `sf-intro-cut-${suffix}`;
  return <svg viewBox={SF_VIEWBOX} fill="none" aria-hidden="true">
    <mask id={id} maskUnits="userSpaceOnUse" x="7" y="4" width="95" height="95">
      <rect x="7" y="4" width="95" height="95" fill="#fff" />
      <path d={SF_CUT_PATH} stroke="#000" strokeWidth={cut} />
    </mask>
    <g strokeWidth={weight}>
      <path d={SF_S} mask={`url(#${id})`} />
      <path d={SF_F_STEM} />
      <path d={SF_F_TOP} />
      <path d={SF_F_MID} />
    </g>
  </svg>;
}

function IntroMark({ suffix }: { suffix: string }) {
  return <div className="sf-intro-mark" aria-hidden="true">
    <div className="sf-intro-layer sf-intro-hair"><MarkCopy suffix={`${suffix}h`} weight={1.1} cut={2.2} /></div>
    <div className="sf-intro-layer sf-intro-solid"><MarkCopy suffix={`${suffix}s`} weight={5.5} cut={10.6} /></div>
  </div>;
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
    const timer = window.setTimeout(dismiss, motion.matches ? 180 : 3400);
    motion.addEventListener("change", dismiss);
    window.addEventListener("keydown", key);
    return () => { clearTimeout(timer); window.removeEventListener("keydown", key); motion.removeEventListener("change", dismiss); };
  }, []);
  if (!show) return null;
  return <div className="sf-intro">
    <div className="sf-curtain sf-curtain-left" aria-hidden="true"><IntroMark suffix={`${uid}l`} /></div>
    <div className="sf-curtain sf-curtain-right" aria-hidden="true"><IntroMark suffix={`${uid}r`} /></div>
    {/* Light finds the seam before the halves part: the reference opens on a
        bright hairline at dead centre, then that line becomes the gap. */}
    <div className="sf-intro-seam" aria-hidden="true" />
    <div className="sf-intro-caption" aria-hidden="true">STUDYFLOW</div>
    <div className="sf-intro-credit" aria-hidden="true">
      <span>DESIGNED &amp; DEVELOPED BY</span>
      <span>JISHNU KANDREGULA</span>
    </div>
    <button className="sf-intro-skip" onClick={() => setShow(false)}>Skip intro <span aria-hidden="true">↗</span></button>
  </div>;
}
