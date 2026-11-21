import { apiFetch } from "./http";
import { buildPlanRequest, type PlanInputs } from "./planApi";
import { serializeBusyTime } from "./busyTime";
import type { BusyBlock, LockedSession, Plan } from "./types";

export type Disruption =
  | { kind: "replan" }
  | { kind: "unavailable_day"; day: string }
  | { kind: "unavailable_interval" | "new_event"; interval: BusyBlock }
  | { kind: "more_time"; task_id: string; minutes: number }
  | { kind: "missed"; session: LockedSession };
export type Adjustments = { focus_minutes?: number; daily_caps?: Record<string, number>; unlock?: LockedSession[] };
export type RecoveryPatch = {
  tasks?: Array<{ id: string; estimated_minutes: number }>;
  preferences?: { focus_session_minutes: number };
  daily_cap_overrides?: Record<string, number>;
  blocked_dates?: string[];
  locked_sessions?: LockedSession[];
  busy_time?: BusyBlock[];
};
export type RecoveryOption = { id: string; family: string; title: string; patch: RecoveryPatch; plan: Plan; constraints: string[]; moved_sessions: number; explanation: string };
export type RecoveryPreview = { source_revision: string; assessment_version: number; as_of: string; expires_at: string; baseline: Plan | null; disrupted: Plan | null; options: RecoveryOption[]; conflicts: string[] };
export function recoveryRequest(inputs: PlanInputs, disruption: Disruption, adjustments: Adjustments) {
  const safe = "interval" in disruption ? { ...disruption, interval: serializeBusyTime([disruption.interval])[0] } : disruption;
  return { inputs: buildPlanRequest(inputs), assessment_version: 1, disruption: safe, adjustments };
}
export type RecoveryRequest = ReturnType<typeof recoveryRequest>;
export function previewRecovery(request: RecoveryRequest) {
  return apiFetch<RecoveryPreview>("/api/v1/recovery/preview", { method: "POST", json: request });
}
export function revalidateRecovery(request: RecoveryRequest, preview: RecoveryPreview, option: RecoveryOption) {
  return apiFetch<{ ready: boolean; preview: RecoveryPreview; option: RecoveryOption | null }>("/api/v1/recovery/revalidate", {
    method: "POST", json: { request, source_revision: preview.source_revision, as_of: preview.as_of, proposal_id: option.id },
  });
}

/** Apply only planner-owned fields; keep source, pace history and labels in the browser. */
export function applyRecoveryPatch(inputs: PlanInputs, patch: RecoveryPatch): PlanInputs {
  return {
    ...inputs,
    tasks: patch.tasks ? inputs.tasks.map(task => {
      const updated = patch.tasks!.find(t => t.id === task.id);
      return updated ? { ...task, estimated_minutes: updated.estimated_minutes } : task;
    }) : inputs.tasks,
    preferences: patch.preferences ? { ...inputs.preferences, focus_session_minutes: String(patch.preferences.focus_session_minutes) } : inputs.preferences,
    dailyCapOverrides: patch.daily_cap_overrides ?? inputs.dailyCapOverrides,
    blockedDates: patch.blocked_dates ?? inputs.blockedDates,
    lockedSessions: patch.locked_sessions ?? inputs.lockedSessions,
    busyTime: patch.busy_time ? patch.busy_time.map(block => {
      const original = inputs.busyTime.find(b => b.source === block.source && b.date === block.date && b.start_time === block.start_time && b.end_time === block.end_time && b.starts_at === block.starts_at && b.ends_at === block.ends_at);
      return original ?? block;
    }) : inputs.busyTime,
  };
}
