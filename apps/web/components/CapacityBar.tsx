"use client";

import { formatHours } from "../lib/format";
import type { FlowHealth } from "../lib/types";

/**
 * The assessed window split into work already placed and the reserve still
 * usable. Both figures come from the assessment; no total is invented, and work
 * that did not fit is never drawn as a segment, because it is not part of the
 * window.
 */
export function capacityParts(assessment: FlowHealth) {
  const unplaced = Math.max(0, assessment.unscheduled_minutes);
  const placed = Math.max(0, assessment.required_minutes - unplaced);
  const reserve = Math.max(0, assessment.insertable_buffer_minutes);
  return { unplaced, placed, reserve, window: placed + reserve };
}

type Props = {
  assessment: FlowHealth;
  /**
   * Minutes that fill the full track width. Two bars shown side by side must be
   * given the same scale, otherwise each renders its own window at 100% and a
   * smaller window looks identical to a larger one.
   */
  scale?: number;
  compact?: boolean;
  label?: string;
};

export function CapacityBar({ assessment, scale, compact = false, label }: Props) {
  const { placed, reserve, unplaced, window } = capacityParts(assessment);
  const full = Math.max(scale ?? window, 1);
  if (window <= 0) return null;
  const pct = (value: number) => `${((value / full) * 100).toFixed(2)}%`;
  const status = assessment.status ?? "";
  return <div className={`flow-capacity${compact ? " is-compact" : ""}`} aria-hidden="true">
    <div className="flow-capacity-head">
      <span>{label ?? "ASSESSED WINDOW"}</span><span>{formatHours(window)} usable</span>
    </div>
    <div className="flow-capacity-track">
      <span className={`is-placed ${status}`} style={{ width: pct(placed) }} />
      <span className="is-reserve" style={{ width: pct(reserve) }} />
    </div>
    <div className="flow-capacity-key">
      <span><i className={`is-placed ${status}`} />Placed {formatHours(placed)}</span>
      <span><i className="is-reserve" />Reserve {formatHours(reserve)}</span>
      {unplaced > 0 && <span className="is-over"><i />Will not fit {formatHours(unplaced)}</span>}
    </div>
  </div>;
}
