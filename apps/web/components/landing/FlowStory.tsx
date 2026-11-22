"use client";

import { useEffect, useRef, useState } from "react";
import { BrandMark } from "../BrandMark";

const chapters = [
  { label: "Understand", title: "Know where\nyou stand.", copy: "Flow Health compares your workload with the time you actually have. Deadlines, commitments, breaks and daily limits all matter.", detail: "A plan should tell you when the work cannot fit." },
  { label: "Explore", title: "A changed day.\nA clearer choice.", copy: "Missed a session? Lost an evening? Preview the effect before changing your plan. See what moves, what stays protected and what still won’t fit.", detail: "Your limits stay in place unless you choose to change them." },
  { label: "Recover", title: "Make the next\nmove yours.", copy: "Review a computed recovery option, then Apply when it works for you. Every change has a summary. Undo takes you back.", detail: "No silent changes. No promise that every week is recoverable." },
];

/** Native scrolling with a sticky stage; there is no wheel/touch interception. */
export function FlowStory() {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [enhanced, setEnhanced] = useState(false);
  useEffect(() => {
    const query = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!root.current || !query.matches) return;
      const rect = root.current.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height - innerHeight)));
      setActive(Math.min(2, Math.floor(progress * 3)));
      root.current.style.setProperty("--story-progress", String(progress));
    };
    const scroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const change = () => { setEnhanced(query.matches); scroll(); };
    change();
    query.addEventListener("change", change);
    addEventListener("scroll", scroll, { passive: true });
    addEventListener("resize", scroll);
    return () => { cancelAnimationFrame(frame); query.removeEventListener("change", change); removeEventListener("scroll", scroll); removeEventListener("resize", scroll); };
  }, []);
  function select(index: number) {
    if (!root.current || !enhanced) return;
    const top = scrollY + root.current.getBoundingClientRect().top;
    window.scrollTo({ top: top + (root.current.offsetHeight - innerHeight) * ((index + .1) / 3), behavior: "smooth" });
  }
  return <section id="how-it-works" className={`sf-story${enhanced ? " is-enhanced" : ""}`} ref={root} aria-label="How academic recovery works">
    <div className="sf-story-stage">
      <div className="sf-section-label"><span>01 / THE RECOVERY ENGINE</span><a href="#sample">Skip to the sample week ↘</a></div>
      <div className="sf-chapters">
        {chapters.map((chapter, index) => <article className={`sf-chapter${active === index ? " is-active" : ""}`} key={chapter.label} aria-hidden={enhanced && active !== index ? true : undefined} inert={enhanced && active !== index ? true : undefined}>
          <div className="sf-chapter-copy"><span className="sf-overline">0{index + 1} — {chapter.label}</span><h2>{chapter.title}</h2><p>{chapter.copy}</p><small>{chapter.detail}</small></div>
          <div className={`sf-chapter-art art-${index}`} aria-hidden="true">
            {index === 0 ? <div className="sf-health-orbit"><div className="sf-orbit o1" /><div className="sf-orbit o2" /><div className="sf-orbit o3" /><div className="sf-orbit-core"><BrandMark /><span>FLOW HEALTH</span></div><span className="sf-orbit-label l1">Your workload</span><span className="sf-orbit-label l2">Your commitments</span><span className="sf-orbit-label l3">Your capacity</span></div> :
              index === 1 ? <div className="sf-disruption"><span className="sf-example-label">AN EVERYDAY CHANGE</span><div className="sf-message">“I can’t study tonight.”</div><div className="sf-recovery-path"><span>Review the impact</span><i /><span>Compare your options</span><i /><span>Keep your limits visible</span></div></div> :
                <div className="sf-proposal"><span className="sf-example-label">THE REVIEW BEFORE APPLY</span><div className="sf-proposal-mark"><BrandMark /></div><h3>A plan you understand.</h3><ul><li>Flow Health before and after</li><li>Every session that changes</li><li>Work still outside your capacity</li></ul><span className="sf-proposal-footer">Review → Apply → Undo if needed</span></div>}
          </div>
        </article>)}
      </div>
      {enhanced && <nav className="sf-chapter-nav" aria-label="Recovery chapters">{chapters.map((chapter, index) => <button key={chapter.label} onClick={() => select(index)} aria-current={active === index ? "step" : undefined}><span>0{index + 1}</span>{chapter.label}<i /></button>)}</nav>}
    </div>
  </section>;
}
