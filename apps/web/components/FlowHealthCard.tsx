"use client";

import { useEffect, useState } from "react";
import { formatHours } from "../lib/format";
import { healthLabel } from "../lib/health";
import type { PendingTask, Plan, Task } from "../lib/types";

type Props = {
  plan: Plan | null; stale: boolean; loading: boolean; timezone: string | null;
  calendarWarning?: boolean; pending: PendingTask[]; tasks: Task[];
  onTimezone: (zone: string) => void; onGenerate: () => void;
  onDate: (id: string, date: string) => void; onRemove: (id: string) => void;
};

/**
 * How the assessed window divides between work already placed and the reserve
 * still usable, with anything that did not fit shown outside the bar rather
 * than inside it.
 *
 * The window is placed + reserve, both of which the assessment reports; no
 * total is invented. Hidden from assistive tech because the figures below
 * state the same three numbers exactly.
 */
function CapacityBar({ assessment }: { assessment: NonNullable<Plan["flow_health"]> }) {
  const unplaced = Math.max(0, assessment.unscheduled_minutes);
  const placed = Math.max(0, assessment.required_minutes - unplaced);
  const reserve = Math.max(0, assessment.insertable_buffer_minutes);
  const window = placed + reserve;
  if (window <= 0) return null;
  const pct = (value: number) => `${((value / window) * 100).toFixed(2)}%`;
  return <div className="flow-capacity" aria-hidden="true">
    <div className="flow-capacity-head">
      <span>ASSESSED WINDOW</span><span>{formatHours(window)} usable</span>
    </div>
    <div className="flow-capacity-track">
      <span className={`is-placed ${assessment.status ?? ""}`} style={{ width: pct(placed) }} />
      <span className="is-reserve" style={{ width: pct(reserve) }} />
    </div>
    <div className="flow-capacity-key">
      <span><i className={`is-placed ${assessment.status ?? ""}`} />Placed {formatHours(placed)}</span>
      <span><i className="is-reserve" />Reserve {formatHours(reserve)}</span>
      {unplaced > 0 && <span className="is-over"><i />Will not fit {formatHours(unplaced)}</span>}
    </div>
  </div>;
}

export function FlowHealthCard({ plan, stale, loading, timezone, pending, tasks, onTimezone, onGenerate, onDate, onRemove, calendarWarning }: Props) {
  const [suggested, setSuggested] = useState("");
  const [zoneInput, setZoneInput] = useState(timezone ?? "");
  const [error, setError] = useState("");
  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setSuggested(detected); setZoneInput(timezone ?? detected);
  }, [timezone]);
  const assessment = plan?.flow_health;
  const outdated = stale || Boolean(assessment && assessment.assessment_version !== 1);
  const partial = Boolean(calendarWarning) || pending.length > 0 || assessment?.completeness === "partial";
  const dated = (value: string) => new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: assessment?.timezone ?? timezone ?? undefined,
  }).format(new Date(value));
  const label = !timezone ? "Confirm timezone" : outdated ? "Needs reassessment" :
    assessment?.status ? `${partial ? "Dated work: " : ""}${healthLabel[assessment.status]}` :
    plan ? "Replan to assess capacity" : "Ready to assess";
  function confirmZone() {
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: zoneInput }).format();
      onTimezone(zoneInput); setError("");
    } catch { setError("Enter a valid timezone, such as America/Los_Angeles."); }
  }
  return <section className="flow-health-card" aria-labelledby="flow-health-title">
    <div className="flow-health-heading">
      <div><span className="eyebrow">YOUR ACADEMIC CAPACITY</span><h2 id="flow-health-title">Flow Health</h2></div>
      <span className={`health-badge ${!outdated && !partial && timezone ? assessment?.status ?? "" : ""}`}>{label}</span>
    </div>
    {!timezone ? <p>Confirm the timezone for existing deadlines and study hours. Your saved plan stays in place until you replan.</p> :
      outdated ? <p>Your inputs changed or an uncompleted session has passed. These figures describe the previous plan; replan for a current assessment.</p> :
      <p>{assessment?.summary ?? (plan ? `${healthLabel[plan.health]} was the previous schedule status. Replan to calculate usable reserve.` : "Add coursework, then assess what realistically fits around your commitments.")}</p>}
    <details open={!timezone || Boolean(timezone && suggested && timezone !== suggested)}>
      <summary>Workspace timezone{timezone ? ` · ${timezone}` : ""}</summary>
      {timezone && suggested !== timezone && <p>Session times below are shown in your device timezone, {suggested}. Study hours and manual deadlines remain in {timezone}; imported instants are preserved.</p>}
      <div className="flow-timezone"><label>Timezone<input value={zoneInput} onChange={e => setZoneInput(e.target.value)} placeholder="America/Los_Angeles" /></label>
      <button className="secondary-button" onClick={confirmZone} disabled={loading}>Confirm timezone</button></div>
      <small>Changing this reinterprets manual wall times. Review them before replanning.</small>
      {error && <p role="alert">{error}</p>}
    </details>
    {calendarWarning && <p role="status">Calendar refresh failed. This assessment uses the last successful import; new commitments may be missing.</p>}
    {assessment && <>
      <p className="flow-period">Assessed {dated(assessment.horizon_start)} – {dated(assessment.horizon_end)} · {assessment.timezone}</p>
      <CapacityBar assessment={assessment} />
      <dl className="flow-metrics">
        <div><dt>Dated workload</dt><dd>{formatHours(assessment.required_minutes)}</dd></div>
        <div><dt>Usable reserve</dt><dd>{formatHours(assessment.insertable_buffer_minutes)}</dd></div>
        <div><dt>Not placed</dt><dd>{formatHours(assessment.unscheduled_minutes)}</dd></div>
      </dl>
      {assessment.bottleneck && <p>Limiting deadline: <strong>{dated(assessment.bottleneck.deadline)}</strong></p>}
      {assessment.limitations.map(text => <p key={text}>{text}</p>)}
      <details><summary>See why</summary>
        <p>Capacity is an upper bound after commitments, breaks and daily limits. Reserve counts additional focus blocks that fit without moving this plan. Estimates remain estimates.</p>
        <ul className="flow-breakdown">{assessment.deadlines.map(d => <li key={d.deadline}>
          <strong>By {dated(d.deadline)}</strong>
          <span>{formatHours(d.required_minutes)} needed · at most {formatHours(d.capacity_upper_bound_minutes)} capacity · {formatHours(d.insertable_buffer_minutes)} usable reserve</span>
          <span>{d.task_ids.map(id => tasks.find(t => t.id === id)?.title ?? id).join(", ")}</span>
        </li>)}</ul>
        <details><summary>Daily capacity</summary><ul className="flow-breakdown">{assessment.daily.map(d => <li key={d.date}>
          <strong>{d.date}</strong><span>{formatHours(d.scheduled_minutes)} scheduled · {formatHours(d.insertable_buffer_minutes)} reserve · {formatHours(d.daily_cap_minutes)} daily limit</span>
        </li>)}</ul></details>
      </details>
    </>}
    {pending.length > 0 && <section aria-label="Needs a deadline"><h3>Needs a deadline ({pending.length})</h3>
      <p>These assignments are saved but excluded from capacity totals.</p>
      <ul className="flow-breakdown">{pending.map(t => <li key={t.id}><strong>{t.course} · {t.title}</strong>
        <span>{formatHours(t.estimated_minutes)} estimated</span>
        <label>Due date<input type="date" aria-label={`Due date for ${t.title}`} onChange={e => { if (e.target.value) onDate(t.id, e.target.value); }} /></label>
        <button className="text-button" onClick={() => onRemove(t.id)}>Remove {t.title}</button>
      </li>)}</ul></section>}
    <button className="glow-button" onClick={onGenerate} disabled={loading || !timezone || (!tasks.length && !pending.length)}>{loading ? "Assessing…" : "Assess my plan"}</button>
  </section>;
}
