"use client";

import { useId } from "react";

/**
 * Split SF monogram, drawn as stroked centrelines rather than filled outlines.
 *
 * The F's stem crosses in front of the S, and the S is cut away where they meet
 * so the two read as woven rather than merged. Stroking centrelines also means
 * the scroll trace can draw this exact geometry with stroke-dashoffset instead
 * of carrying a second copy of the artwork.
 */
export const SF_S = "M60 26C60 17 52 11 40 11C27 11 18 18 18 28C18 38 27 43 40 46C54 49 63 55 63 66C63 78 53 86 40 86C27 86 18 79 18 69";
export const SF_F_STEM = "M66 92L66 17";
/** The weave cut, kept clear of the S's top terminal so only the lower
 *  crossing opens; cutting the full stem clipped the terminal into a stub. */
export const SF_CUT_PATH = "M66 94L66 36";
export const SF_F_TOP = "M61 17L93 17";
export const SF_F_MID = "M61 51L87 51";
/** Weight of the resolved mark, and the width of the cut that opens the weave. */
export const SF_STROKE = 5.5;
export const SF_CUT = 10.6;
export const SF_VIEWBOX = "7 4 95 95";

export function BrandMark({ className = "", weight = SF_STROKE }: { className?: string; weight?: number }) {
  // Unique per instance: several marks share a page and a repeated id would
  // make every one of them reuse the first mask.
  const cut = `sf-cut-${useId().replace(/:/g, "")}`;
  return <svg className={`sf-mark ${className}`} viewBox={SF_VIEWBOX} fill="none" aria-hidden="true">
    <mask id={cut} maskUnits="userSpaceOnUse" x="7" y="4" width="95" height="95">
      <rect x="7" y="4" width="95" height="95" fill="#fff" />
      <path d={SF_CUT_PATH} stroke="#000" strokeWidth={weight * 1.92} />
    </mask>
    <g stroke="currentColor" strokeWidth={weight} strokeLinecap="butt" strokeLinejoin="miter">
      <path className="sf-mark-s" d={SF_S} mask={`url(#${cut})`} />
      <path className="sf-mark-f" d={SF_F_STEM} />
      <path className="sf-mark-f" d={SF_F_TOP} />
      <path className="sf-mark-f" d={SF_F_MID} />
    </g>
  </svg>;
}
