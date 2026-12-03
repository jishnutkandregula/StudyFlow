"use client";

import { useEffect, useRef } from "react";

/** Canvas backing-store size. Rendered at 2x for crisp sub-pixel dots. */
const W = 2400, H = 1200;
/** Sampling step across the glyph mask. Smaller = denser field. */
const STEP = 6;

type Dot = {
  tx: number; ty: number;   // resolved position, inside the wordmark
  sx: number; sy: number;   // scattered origin
  cos: number; sin: number; // per-dot drift direction, precomputed
  size: number; alpha: number;
};

/** Decorative, native-scroll transition. Essential copy stays in ordinary HTML. */
export function ScrollIdentity() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const section = root.current, output = canvas.current;
    if (!section || !output) return;
    const ctx = output.getContext("2d", { alpha: true });
    if (!ctx) return;
    const media = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    let dots: Dot[] = [];
    let ink = "#f0eeeb";

    const paint = () => {
      frame = 0;
      if (!media.matches || !dots.length) return;
      const rect = section.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, -rect.top / Math.max(1, rect.height - innerHeight)));
      // Dots arrive from a scatter, bulge outward mid-scroll, then settle into the wordmark.
      const spread = Math.sin(progress * Math.PI);
      const ease = progress * progress * (3 - 2 * progress);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = ink;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const x = d.sx + (d.tx - d.sx) * ease + d.cos * spread * 300;
        const y = d.sy + (d.ty - d.sy) * ease + d.sin * spread * 195;
        // Dots fade in as they resolve, so the scatter reads as haze not static.
        ctx.globalAlpha = d.alpha * (0.3 + 0.7 * ease);
        // fillRect is markedly cheaper than arc() at this count and visually
        // identical below ~3px.
        ctx.fillRect(x, y, d.size, d.size);
      }
      ctx.globalAlpha = 1;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };

    const setup = () => {
      section.classList.toggle("is-enhanced", media.matches);
      if (!media.matches) return;
      const style = getComputedStyle(section);
      ink = style.color;
      const mask = document.createElement("canvas"); mask.width = W; mask.height = H;
      const pen = mask.getContext("2d", { willReadFrequently: true }); if (!pen) return;
      pen.font = `500 370px ${style.fontFamily}`;
      pen.textAlign = "center"; pen.textBaseline = "middle";
      pen.fillText("StudyFlow", W / 2, H / 2, W - 200);
      const pixels = pen.getImageData(0, 0, W, H).data;
      dots = [];
      let n = 0;
      for (let y = 380; y < 820; y += STEP) for (let x = 80; x < W - 80; x += STEP) {
        if (pixels[(y * W + x) * 4 + 3] <= 128) continue;
        // Deterministic per-dot jitter breaks up the sampling lattice, so the
        // field reads as an organic dust rather than a visible grid.
        const j = Math.sin(n * 12.9898) * 43758.5453;
        const jx = ((j - Math.floor(j)) - 0.5) * STEP * 1.6;
        const k = Math.sin(n * 78.233) * 43758.5453;
        const jy = ((k - Math.floor(k)) - 0.5) * STEP * 1.6;
        const angle = n * 2.39996;            // golden-angle scatter
        const radius = 70 + (n % 193) * 3.4;
        dots.push({
          tx: x + jx, ty: y + jy,
          sx: W / 2 + Math.cos(angle) * radius,
          sy: H / 2 + Math.sin(angle) * radius,
          cos: Math.cos(angle), sin: Math.sin(angle),
          size: 1.5 + (n % 5) * 0.55,
          alpha: 0.5 + (n % 7) * 0.072,
        });
        n++;
      }
      schedule();
    };

    let disposed = false;
    setup(); document.fonts.ready.then(() => { if (!disposed) setup(); });
    const observer = new MutationObserver(setup);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    media.addEventListener("change", setup); addEventListener("scroll", schedule, { passive: true }); addEventListener("resize", schedule);
    return () => { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); media.removeEventListener("change", setup); removeEventListener("scroll", schedule); removeEventListener("resize", schedule); };
  }, []);
  return <section className="sf-scroll-identity" ref={root} aria-label="StudyFlow"><div className="sf-identity-stage"><span className="sf-overline">FROM A CHANGING WEEK TO A CLEARER PICTURE</span><canvas ref={canvas} width={W} height={H} aria-hidden="true" /><p className="sf-identity-fallback">StudyFlow</p><a href="#how-it-works">Explore the recovery engine ↓</a></div></section>;
}

/**
 * Light editorial panel. A dark lens follows a fine pointer and reveals an
 * alternate line. Both layers are ordinary text, so the essential copy below
 * stays readable without hover, and the lens is purely decorative.
 */
export function EditorialReveal() {
  return <section className="sf-manifesto" onPointerMove={event => {
    if (!matchMedia("(min-width: 900px) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--reveal-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--reveal-y", `${event.clientY - rect.top}px`);
  }}>
    <div className="sf-manifesto-copy">
      <span className="sf-overline">A LITTLE HONESTY GOES A LONG WAY</span>
      <p>A full calendar isn’t<br />always <span>a realistic plan.</span></p>
      <div>Flow Health looks at deadlines, available time and your study limits together. When the work cannot fit, you deserve to know.</div>
    </div>
    {/* Everything is repeated verbatim except the closing phrase, which is set
        to the same character length so the centred lines stay registered and
        the lens reads as a word swap rather than two headlines colliding. */}
    <div className="sf-editorial-lens" aria-hidden="true">
      <div className="sf-manifesto-copy">
        <span className="sf-overline">A LITTLE HONESTY GOES A LONG WAY</span>
        <p>A full calendar isn’t<br />always <span>a doable week.</span></p>
        <div>Flow Health looks at deadlines, available time and your study limits together. When the work cannot fit, you deserve to know.</div>
      </div>
    </div>
  </section>;
}
