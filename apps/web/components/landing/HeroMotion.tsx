"use client";

import { useEffect, useRef } from "react";
import { BrandMark } from "../BrandMark";

export function HeroMotion() {
  const art = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = art.current;
    if (!element) return;
    const media = matchMedia("(prefers-reduced-motion: no-preference) and (pointer: fine)");
    let frame = 0;
    let x = 0, y = 0;
    const paint = () => { frame = 0; element.style.setProperty("--pointer-x", `${x}deg`); element.style.setProperty("--pointer-y", `${y}deg`); };
    const move = (event: PointerEvent) => {
      if (!media.matches) return;
      const rect = element.getBoundingClientRect();
      x = ((event.clientX - rect.left) / rect.width - .5) * 9;
      y = -((event.clientY - rect.top) / rect.height - .5) * 9;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const reset = () => { x = y = 0; if (!frame) frame = requestAnimationFrame(paint); };
    element.addEventListener("pointermove", move); element.addEventListener("pointerleave", reset); media.addEventListener("change", reset);
    return () => { cancelAnimationFrame(frame); element.removeEventListener("pointermove", move); element.removeEventListener("pointerleave", reset); media.removeEventListener("change", reset); };
  }, []);
  return <div className="sf-hero-art" ref={art} aria-hidden="true"><div className="sf-light-field" /><div className="sf-sculpture"><span className="sf-sculpture-frame" /><BrandMark /><span className="sf-sculpture-floor" /></div><span className="sf-art-caption">A LITTLE STRUCTURE. ROOM TO BREATHE.</span></div>;
}
