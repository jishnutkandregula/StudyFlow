"use client";

import { useEffect, useRef } from "react";

/** Decorative, native-scroll transition. Essential copy stays in ordinary HTML. */
export function ScrollIdentity() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const section = root.current, output = canvas.current;
    if (!section || !output) return;
    const ctx = output.getContext("2d");
    if (!ctx) return;
    const media = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    let points: { x: number; y: number }[] = [];
    const paint = () => {
      frame = 0;
      if (!media.matches) return;
      const rect = section.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, -rect.top / Math.max(1, rect.height - innerHeight)));
      const spread = Math.sin(progress * Math.PI);
      ctx.clearRect(0, 0, 1200, 600);
      ctx.fillStyle = getComputedStyle(section).color;
      points.forEach((point, index) => {
        const angle = index * 2.39996;
        const radius = 35 + (index % 97) * 2;
        const startX = 600 + Math.cos(angle) * radius;
        const startY = 300 + Math.sin(angle) * radius;
        const ease = progress * progress * (3 - 2 * progress);
        const x = startX + (point.x - startX) * ease + Math.cos(angle) * spread * 200;
        const y = startY + (point.y - startY) * ease + Math.sin(angle) * spread * 130;
        ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const setup = () => {
      section.classList.toggle("is-enhanced", media.matches);
      const mask = document.createElement("canvas"); mask.width = 1200; mask.height = 600;
      const pen = mask.getContext("2d"); if (!pen) return;
      pen.font = "500 185px " + getComputedStyle(section).fontFamily;
      pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText("StudyFlow", 600, 300, 1100);
      const pixels = pen.getImageData(0, 0, 1200, 600).data;
      points = [];
      for (let y = 190; y < 410; y += 6) for (let x = 40; x < 1160; x += 6) {
        if (pixels[(y * 1200 + x) * 4 + 3] > 128) points.push({ x, y });
      }
      schedule();
    };
    let disposed = false;
    setup(); document.fonts.ready.then(() => { if (!disposed) setup(); });
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    media.addEventListener("change", setup); addEventListener("scroll", schedule, { passive: true }); addEventListener("resize", schedule);
    return () => { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); media.removeEventListener("change", setup); removeEventListener("scroll", schedule); removeEventListener("resize", schedule); };
  }, []);
  return <section className="sf-scroll-identity" ref={root} aria-label="StudyFlow"><div className="sf-identity-stage"><span className="sf-overline">FROM A CHANGING WEEK TO A CLEARER PICTURE</span><canvas ref={canvas} width={1200} height={600} aria-hidden="true" /><p className="sf-identity-fallback">StudyFlow</p><a href="#how-it-works">Explore the recovery engine ↓</a></div></section>;
}

export function EditorialReveal() {
  const root = useRef<HTMLElement>(null);
  return <section className="sf-manifesto" ref={root} onPointerMove={event => {
    if (!matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--reveal-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--reveal-y", `${event.clientY - rect.top}px`);
  }}><span className="sf-overline">A LITTLE HONESTY GOES A LONG WAY</span><p>A full calendar isn’t<br />always a <span>realistic plan.</span></p><div>Flow Health looks at deadlines, available time and your study limits together. When the work cannot fit, you deserve to know.</div><span className="sf-editorial-lens" aria-hidden="true" /></section>;
}
