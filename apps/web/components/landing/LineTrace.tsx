"use client";

import { useEffect, useRef } from "react";
import { SF_PATH_S, SF_PATH_F } from "../BrandMark";

/**
 * Scroll-led line-to-logo scene. A luminous stroke traces the SF outline while
 * the panel warms from the page ink to a dusk gradient, then the mark settles.
 *
 * Native scrolling only: progress is read from the section's own rect, nothing
 * is pinned by script and the wheel is never intercepted. Below 900px or under
 * reduced motion the whole scene collapses to a short static panel with the
 * mark already drawn, so nobody is made to scroll through an animation.
 */
export function LineTrace() {
  const root = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const section = root.current, mark = svg.current;
    if (!section || !mark) return;
    const media = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    const paths = Array.from(mark.querySelectorAll("path"));
    let frame = 0;

    // Dash the strokes by their own measured length so the trace is exact for
    // whatever geometry the mark happens to carry.
    const measure = () => paths.forEach(path => {
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      path.style.setProperty("--len", `${len}`);
    });

    const update = () => {
      frame = 0;
      if (!media.matches) return;
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, rect.height - innerHeight);
      const progress = Math.max(0, Math.min(1, -rect.top / travel));
      // The stroke draws over the first two thirds; the last third holds the
      // finished mark so it is not snatched away the moment it completes.
      const trace = Math.max(0, Math.min(1, progress / 0.66));
      section.style.setProperty("--trace", trace.toFixed(4));
      section.style.setProperty("--warm", Math.min(1, progress / 0.4).toFixed(4));
      section.style.setProperty("--settle", Math.max(0, (progress - 0.72) / 0.28).toFixed(4));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const sync = () => { section.classList.toggle("is-enhanced", media.matches); measure(); schedule(); };

    sync();
    const fonts = document.fonts?.ready;
    if (fonts) fonts.then(sync).catch(() => {});
    media.addEventListener("change", sync);
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", sync);
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
    };
  }, []);

  return <section className="sf-trace" ref={root} aria-label="StudyFlow">
    <div className="sf-trace-stage">
      <span className="sf-overline">ONE MARK. ONE HONEST READ ON THE WEEK.</span>
      <svg ref={svg} className="sf-trace-mark" viewBox="0 0 80 64" fill="none" aria-hidden="true">
        <path d={SF_PATH_S} />
        <path d={SF_PATH_F} />
      </svg>
      <a className="sf-trace-skip" href="#how-it-works">Skip ahead ↓</a>
    </div>
  </section>;
}
