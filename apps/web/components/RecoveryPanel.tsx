"use client";

import { useEffect, useRef, useState } from "react";
import { CapacityBar, capacityParts } from "./CapacityBar";
import { formatHours } from "../lib/format";
import { healthLabel } from "../lib/health";
import { planInputsKey, type PlanInputs } from "../lib/planApi";
import { previewRecovery, revalidateRecovery, recoveryRequest, type Disruption, type RecoveryOption, type RecoveryPreview, type RecoveryRequest } from "../lib/recoveryApi";
import type { FlowHealth, Plan } from "../lib/types";

type Props = { inputs: PlanInputs; plan: Plan | null; initial: Disruption; calendarWarning: boolean; onClose: () => void; onApply: (option: RecoveryOption) => void };
const status = (plan: Plan | null) => {
  const h = plan?.flow_health;
  return h?.status ? `${h.completeness === "partial" ? "Dated work: " : ""}${healthLabel[h.status]}` : "Not assessed";
};

/**
 * Flow Health before and after an option, as two bars on one scale.
 *
 * Both are drawn against the larger of the two windows. Letting each fill its
 * own track would render a shrunken window identically to the one it replaced,
 * which is the opposite of what this comparison is for — and when an option
 * changes nothing, the two bars should look the same.
 */
function CapacityCompare({ before, after }: { before?: FlowHealth | null; after?: FlowHealth | null }) {
  if (!before || !after) return null;
  const scale = Math.max(capacityParts(before).window, capacityParts(after).window);
  if (scale <= 0) return null;
  return <div className="recovery-compare">
    <CapacityBar assessment={before} scale={scale} compact label="NOW" />
    <CapacityBar assessment={after} scale={scale} compact label="AFTER THIS OPTION" />
  </div>;
}

export function RecoveryPanel({ inputs, plan, initial, calendarWarning, onClose, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const epoch = useRef(0);
  const key = planInputsKey(inputs);
  const latestKey = useRef(key); latestKey.current = key;
  const [kind, setKind] = useState<Disruption["kind"]>(initial.kind);
  const [taskId, setTaskId] = useState("task_id" in initial ? initial.task_id : inputs.tasks[0]?.id ?? "");
  const [minutes, setMinutes] = useState("minutes" in initial ? initial.minutes : 30);
  const [day, setDay] = useState("day" in initial ? initial.day : "");
  const [from, setFrom] = useState("18:00");
  const [to, setTo] = useState("21:00");
  const [missedIndex, setMissedIndex] = useState(() => initial.kind === "missed" ? String(plan?.sessions.findIndex(s => s.task_id === initial.session.task_id && s.starts_at === initial.session.starts_at) ?? -1) : "");
  const [shorter, setShorter] = useState(false);
  const [focus, setFocus] = useState(25);
  const [caps, setCaps] = useState<Array<{ day: string; minutes: number }>>([]);
  const [unlock, setUnlock] = useState<number[]>([]);
  const [result, setResult] = useState<{ preview: RecoveryPreview; request: RecoveryRequest; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { epoch.current++; previous?.focus(); };
  }, []);
  useEffect(() => { epoch.current++; setResult(null); setBusy(false); }, [key]);
  function invalidate() { epoch.current++; setResult(null); setMessage(""); setBusy(false); }
  function disruption(): Disruption {
    if (kind === "unavailable_day") {
      if (!day) throw new Error("Choose the day you cannot study.");
      return { kind, day };
    }
    if (kind === "more_time") {
      if (!taskId || !Number.isInteger(minutes) || minutes <= 0) throw new Error("Choose an assignment and a positive number of minutes.");
      return { kind, task_id: taskId, minutes };
    }
    if (kind === "missed") {
      const s = plan?.sessions[Number(missedIndex)];
      if (missedIndex === "" || !s) throw new Error("Choose the session you missed.");
      return { kind, session: { task_id: s.task_id, starts_at: s.starts_at, ends_at: s.ends_at } };
    }
    if (kind === "unavailable_interval" || kind === "new_event") {
      if (!day || !from || !to || to <= from) throw new Error("Choose a date and an end time after the start time. Split overnight commitments by day.");
      return { kind, interval: { date: day, start_time: `${from}:00`, end_time: `${to}:00`, source: "manual", label: "Calendar event" } };
    }
    return { kind: "replan" };
  }
  async function preview() {
    const mine = ++epoch.current;
    setBusy(true); setMessage(""); setResult(null);
    try {
      if (!inputs.timezone) throw new Error("Confirm your workspace timezone first.");
      if (caps.some(c => !c.day || !Number.isInteger(c.minutes))) throw new Error("Choose a date and cap for each selected day.");
      if (new Set(caps.map(c => c.day)).size !== caps.length) throw new Error("Choose each cap date only once.");
      const request = recoveryRequest(inputs, disruption(), {
        ...(shorter ? { focus_minutes: focus } : {}),
        daily_caps: Object.fromEntries(caps.map(c => [c.day, c.minutes])),
        unlock: unlock.map(i => inputs.lockedSessions[i]),
      });
      const response = await previewRecovery(request);
      if (mine !== epoch.current || key !== latestKey.current) return;
      setResult({ preview: response, request, key });
      setMessage(`${response.options.length} computed option${response.options.length === 1 ? "" : "s"}. Your workspace has not changed.`);
    } catch (error) {
      if (mine === epoch.current) setMessage(error instanceof Error ? error.message : "Could not preview recovery.");
    } finally { if (mine === epoch.current) setBusy(false); }
  }
  async function apply(option: RecoveryOption) {
    if (!result || result.key !== latestKey.current) { setMessage("Your inputs changed. Preview again."); return; }
    const mine = ++epoch.current;
    setBusy(true); setMessage("Checking this option against the current time…");
    try {
      const response = await revalidateRecovery(result.request, result.preview, option);
      if (mine !== epoch.current || result.key !== latestKey.current) return;
      if (!response.ready || !response.option) {
        setResult({ ...result, preview: response.preview });
        setMessage("The plan changed while you reviewed it. Check the updated options and select Apply again.");
      } else { onApply(response.option); }
    } catch (error) {
      if (mine === epoch.current) setMessage(error instanceof Error ? error.message : "Could not verify this option. Your plan is unchanged.");
    } finally { if (mine === epoch.current) setBusy(false); }
  }
  const previewed = result?.key === key ? result.preview : null;
  return <dialog ref={dialog} className="recovery-panel" aria-labelledby="recovery-title" onCancel={e => { e.preventDefault(); onClose(); }}>
    <header className="recovery-heading"><div><p className="kicker">RECOVERY</p><h2 id="recovery-title">See what can change.</h2></div><button autoFocus className="quiet-action" onClick={onClose}>Cancel</button></header>
    <p>Every option is computed around your commitments. Nothing changes until you Apply.</p>
    {calendarWarning && <p role="note">Calendar refresh failed. Options use the last successful import; new commitments may be missing.</p>}
    <fieldset disabled={busy} onChange={invalidate}>
      <legend>What changed?</legend>
      <label>Situation<select value={kind} onChange={e => setKind(e.target.value as Disruption["kind"])}>
        <option value="replan">Review my current workload</option><option value="missed">I missed a session</option>
        <option value="unavailable_day">I can't study that day</option><option value="unavailable_interval">I can't study during these hours</option>
        <option value="more_time">An assignment needs more time</option><option value="new_event">A new commitment appeared</option>
      </select></label>
      {kind === "missed" && <label>Missed session<select value={missedIndex} onChange={e => setMissedIndex(e.target.value)}><option value="">Select a session</option>{plan?.sessions.map((s, i) => <option key={`${s.task_id}-${s.starts_at}`} value={i}>{s.task_title} · {new Date(s.starts_at).toLocaleString()}</option>)}</select></label>}
      {kind === "more_time" && <><label>Assignment<select value={taskId} onChange={e => setTaskId(e.target.value)}>{inputs.tasks.map(t => <option value={t.id} key={t.id}>{t.course} · {t.title}</option>)}</select></label><label>Additional remaining minutes<input type="number" min={1} max={10080} value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></label></>}
      {["unavailable_day", "unavailable_interval", "new_event"].includes(kind) && <label>Date in {inputs.timezone}<input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>}
      {["unavailable_interval", "new_event"].includes(kind) && <div className="field-grid"><label>From<input type="time" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="time" value={to} onChange={e => setTo(e.target.value)} /></label></div>}
      <details><summary>Changes I'm willing to consider</summary>
        <label className="recovery-check"><input type="checkbox" checked={shorter} onChange={e => setShorter(e.target.checked)} />Shorter focus sessions</label>
        {shorter && <label>Preferred focus minutes<input type="number" min={25} max={Number(inputs.preferences.focus_session_minutes) - 1} value={focus} onChange={e => setFocus(Number(e.target.value))} /></label>}
        <p>Extra daily capacity uses only your existing free time. It does not shorten sleep, meals or breaks.</p>
        {caps.map((cap, i) => <div className="recovery-cap" key={i}><label>Day<input type="date" value={cap.day} onChange={e => setCaps(c => c.map((v, j) => i === j ? { ...v, day: e.target.value } : v))} /></label><label>New cap (minutes)<input type="number" min={60} max={720} value={cap.minutes} onChange={e => setCaps(c => c.map((v, j) => i === j ? { ...v, minutes: Number(e.target.value) } : v))} /></label><button className="text-button" onClick={() => { invalidate(); setCaps(c => c.filter((_, j) => j !== i)); }}>Remove</button></div>)}
        <button className="quiet-action" onClick={() => { invalidate(); setCaps(c => [...c, { day: "", minutes: Math.min(720, Number(inputs.preferences.max_study_minutes_per_day) + 30) }]); }}>Choose a day for extra capacity</button>
        {inputs.lockedSessions.length > 0 && <><p>Allow these specific sessions to move:</p>{inputs.lockedSessions.map((s, i) => <label className="recovery-check" key={`${s.task_id}-${s.starts_at}`}><input type="checkbox" checked={unlock.includes(i)} onChange={e => setUnlock(current => e.target.checked ? [...current, i] : current.filter(n => n !== i))} />Unlock {inputs.tasks.find(t => t.id === s.task_id)?.title ?? s.task_id} · {new Date(s.starts_at).toLocaleString()}</label>)}</>}
      </details>
    </fieldset>
    <button className="glow-button" disabled={busy || !inputs.timezone} onClick={() => void preview()}>{busy ? "Calculating…" : "Preview recovery options"}</button>
    <p role="status" aria-live="polite">{message}</p>
    {previewed && <section aria-label="Computed recovery options">
      <p>Current constraints: <strong>{status(previewed.baseline)}</strong><br />After this change: <strong>{status(previewed.disrupted)}</strong></p>
      {previewed.conflicts.map(c => <p key={c} className="recovery-warning">{c}</p>)}
      {!previewed.options.length && <p>No valid option was found within these constraints. Review conflicting locks or your available time.</p>}
      {previewed.options.length > 0 && previewed.options.every(o => (o.plan.flow_health?.unscheduled_minutes ?? 0) > 0) && <p>No option places all the dated work. You can apply a partial plan, but the remaining workload still needs a constraint change.</p>}
      {previewed.options.map(option => <article className="recovery-option" key={option.id}>
        <h3>{option.title}</h3><strong>{status(previewed.disrupted)} → {status(option.plan)}</strong>
        <p>{option.explanation}</p>
        <CapacityCompare before={previewed.disrupted?.flow_health} after={option.plan.flow_health} />
        <p>{formatHours(option.plan.flow_health?.unscheduled_minutes ?? 0)} not placed · {formatHours(option.plan.flow_health?.bottleneck?.insertable_buffer_minutes ?? 0)} reserve at the limiting deadline · {option.moved_sessions} sessions moved or added</p>
        {option.plan.flow_health?.bottleneck && <p>Limiting deadline: {new Date(option.plan.flow_health.bottleneck.deadline).toLocaleString(undefined, { timeZone: inputs.timezone ?? undefined })} ({inputs.timezone})</p>}
        <ul>{option.constraints.map(c => <li key={c}>{c}</li>)}</ul>
        {option.plan.flow_health?.limitations.map(c => <p key={c}>{c}</p>)}
        {option.plan.unscheduled.length > 0 && <details><summary>What still doesn't fit</summary><ul>{option.plan.unscheduled.map(t => <li key={t.task_id}>{t.task_title}: {formatHours(t.remaining_minutes)} unplaced. {t.reason}</li>)}</ul></details>}
        <details><summary>Review session times</summary><ul>{option.plan.sessions.map(s => <li key={`${s.task_id}-${s.starts_at}`}>{s.task_title} · {new Date(s.starts_at).toLocaleString()} · {s.minutes} minutes{s.locked ? " · locked" : ""}</li>)}</ul><small>Session times use your device timezone.</small></details>
        <button className="glow-button" disabled={busy} onClick={() => void apply(option)}>Apply this option</button>
      </article>)}
    </section>}
  </dialog>;
}
