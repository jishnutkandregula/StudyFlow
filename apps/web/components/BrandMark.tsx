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
export const SF_S = "M58 30C58 22 50 16 39 16C28 16 19 22 19 31C19 40 28 44 39 46C50 48 59 52 59 61C59 70 50 76 39 76C28 76 19 70 19 62";
export const SF_F_STEM = "M62 84L62 22";
/** The weave cut, kept clear of the S's top terminal so only the lower
 *  crossing opens; cutting the full stem clipped the terminal into a stub. */
export const SF_CUT_PATH = "M62 86L62 38";
export const SF_F_TOP = "M56 22L88 22";
export const SF_F_MID = "M56 50L82 50";
/** Weight of the resolved mark, and the width of the cut that opens the weave. */
export const SF_STROKE = 12;
export const SF_CUT = 23;
export const SF_VIEWBOX = "9 6 84 84";

export function BrandMark({ className = "" }: { className?: string }) {
  // Unique per instance: several marks share a page and a repeated id would
  // make every one of them reuse the first mask.
  const cut = `sf-cut-${useId().replace(/:/g, "")}`;
  return <svg className={`sf-mark ${className}`} viewBox={SF_VIEWBOX} fill="none" aria-hidden="true">
    <mask id={cut} maskUnits="userSpaceOnUse" x="9" y="6" width="84" height="84">
      <rect x="9" y="6" width="84" height="84" fill="#fff" />
      <path d={SF_CUT_PATH} stroke="#000" strokeWidth={SF_CUT} />
    </mask>
    <g stroke="currentColor" strokeWidth={SF_STROKE} strokeLinecap="butt" strokeLinejoin="miter">
      <path className="sf-mark-s" d={SF_S} mask={`url(#${cut})`} />
      <path className="sf-mark-f" d={SF_F_STEM} />
      <path className="sf-mark-f" d={SF_F_TOP} />
      <path className="sf-mark-f" d={SF_F_MID} />
    </g>
  </svg>;
}
