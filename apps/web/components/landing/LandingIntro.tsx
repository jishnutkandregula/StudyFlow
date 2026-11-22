"use client";

import { useEffect, useRef, useState } from "react";
import { BrandMark } from "../BrandMark";

const VISIT_KEY = "sf-intro-seen";

export function LandingIntro() {
  const [show, setShow] = useState(false);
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
    <div className="sf-curtain sf-curtain-left" aria-hidden="true"><BrandMark /></div>
    <div className="sf-curtain sf-curtain-right" aria-hidden="true"><BrandMark /></div>
    <div className="sf-intro-resolve" aria-hidden="true"><BrandMark /></div>
    <div className="sf-intro-caption" aria-hidden="true">STUDYFLOW</div>
    <button className="sf-intro-skip" onClick={() => setShow(false)}>Skip intro <span aria-hidden="true">↗</span></button>
  </div>;
}
