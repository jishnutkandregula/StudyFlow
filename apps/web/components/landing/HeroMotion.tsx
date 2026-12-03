"use client";

import { useEffect, useRef, useState } from "react";

/** Decorative media never delays the intro or supplies product information. */
export function HeroMotion() {
  const art = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [loadVideo, setLoadVideo] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const element = art.current;
    if (!element) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    let visible = false;
    const update = () => {
      const shouldPlay = visible && !document.hidden && !motion.matches && !connection?.saveData && !paused;
      if (shouldPlay) {
        setLoadVideo(true);
        void video.current?.play().catch(() => setPlaying(false));
      } else {
        video.current?.pause();
        if (motion.matches) setPlaying(false);
      }
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }, { threshold: .1 });
    observer.observe(element);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => { observer.disconnect(); motion.removeEventListener("change", update); document.removeEventListener("visibilitychange", update); video.current?.pause(); };
  }, [paused, loadVideo]);
  return <div className="sf-hero-art sf-generated-art" ref={art}>
    <div className="sf-generated-frame" aria-hidden="true">
      {/* Local optimized poster also covers failed or disabled video. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/media/sf-sculpture.webp" alt="" width="900" height="900" fetchPriority="high" />
      {loadVideo && <video ref={video} src="/media/sf-ambient.mp4" poster="/media/sf-sculpture.webp" muted loop playsInline preload="none" tabIndex={-1} onPlaying={() => setPlaying(true)} onError={() => setPlaying(false)} style={{ opacity: playing ? 1 : 0 }} />}
    </div>
    <span className="sf-art-caption">A LITTLE STRUCTURE. ROOM TO BREATHE.</span>
    {loadVideo && <button className="sf-motion-toggle" onClick={() => setPaused(value => !value)} aria-pressed={paused}>{paused ? "Play ambient motion" : "Pause ambient motion"}</button>}
  </div>;
}
