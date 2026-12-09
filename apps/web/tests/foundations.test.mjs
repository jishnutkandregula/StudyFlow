import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPlanRequest, generatePlan } from "../lib/planApi.ts";
import { loadWorkspace, saveWorkspace } from "../lib/workspaceApi.ts";
import { replaceBusySource } from "../lib/busyTime.ts";
import { healthLabel, healthTrend } from "../lib/health.ts";

const busy = { date: "2026-11-20", start_time: "10:00:00", end_time: "11:00:00", label: "Private appointment", source: "google", extraPrivateField: "private metadata" };
const inputs = {
  tasks: [], availability: [], protectedBlocks: [], busyTime: [busy], lockedSessions: [], blockedDates: [],
  preferences: { sleep_start: "23:00", wake_time: "07:00", lunch_start: "12:00", lunch_end: "13:00", dinner_start: "18:00", dinner_end: "19:00", focus_session_minutes: "50", short_break_minutes: "10", max_study_minutes_per_day: "180" },
};
const legacyPlan = {
  health: "not_recoverable", health_reason: "Work cannot fit", sessions: [], unscheduled: [],
  scheduled_minutes: 0, requested_minutes: 90, available_minutes: 0, risk: "high", warnings: [], explanation: "Example",
};

test("planner payload strips titles and unknown event fields without mutating browser data", () => {
  const body = buildPlanRequest(inputs);
  assert.deepEqual(body.busy_time, [{ date: busy.date, start_time: busy.start_time, end_time: busy.end_time, source: "google", label: "Calendar event" }]);
  assert.equal(busy.label, "Private appointment");
  assert.equal(JSON.stringify(body).includes("private metadata"), false);
});

test("outbound planning and workspace-save requests never contain calendar titles", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(url.includes("plans") ? legacyPlan : { saved_at: "2026-11-20T12:00:00Z" }));
  });
  const plan = await generatePlan(inputs);
  await saveWorkspace({ ...inputs, completed: [], calendar: null, plan, planKey: "", estimateHistory: [], onboardedAt: null });
  assert.equal(plan.health, "overloaded");
  assert.equal(calls.length, 2);
  for (const { init } of calls) {
    assert.equal(init.body.includes("Private appointment"), false);
    assert.equal(init.body.includes("private metadata"), false);
    assert.equal(init.headers["X-StudyFlow-Request"], "1");
    assert.equal(init.credentials, "same-origin");
  }
});

test("old saved workspace loads as Overloaded and preserves the plan", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
    workspace: { version: 1, tasks: [], completed: [], availability: [], preferences: {}, protected_blocks: [], busy_time: [], locked_sessions: [], blocked_dates: [], calendar: null, plan: legacyPlan, plan_key: "old-key" },
    canvas: null, saved_at: null,
  })));
  const loaded = await loadWorkspace();
  assert.deepEqual(loaded.state.plan, { ...legacyPlan, health: "overloaded" });
  assert.equal(healthLabel[loaded.state.plan.health], "Overloaded");
  assert.equal(healthTrend("at_risk", loaded.state.plan.health), "worse");
});

test("removing a duplicated Google event leaves Canvas coverage protected", () => {
  const canvas = { ...busy, source: "canvas", label: "Canvas event" };
  const both = replaceBusySource([busy], "canvas", [canvas, canvas]);
  assert.equal(both.length, 2);
  assert.deepEqual(replaceBusySource(both, "google", []), [canvas]);
  assert.deepEqual(replaceBusySource(both, "canvas", []), [busy]);
});

test("an invalid lock returns the actionable server message", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ detail: "Unlock the conflicting session and replan." }), { status: 422 }));
  await assert.rejects(generatePlan(inputs), /Unlock the conflicting session/);
});

test("workspace roundtrip preserves assessment, timezone, undated work and imported instants", async (t) => {
  const task = { id: "lab", title: "Lab", course: "CS", due_date: "2026-11-20", due_time: "12:00", due_at: "2026-11-20T20:00:00Z", estimated_minutes: 60, priority: 3, course_weight: 1 };
  const pending = { ...task, id: "undated", due_date: null, due_time: null, due_at: null };
  const assessment = { assessment_version: 1, status: "tight", completeness: "partial", insertable_buffer_minutes: 25 };
  let stored;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.method === "PUT") {
      stored = JSON.parse(init.body);
      return new Response(JSON.stringify({ saved_at: "2026-11-20T12:00:00Z" }));
    }
    return new Response(JSON.stringify({ workspace: stored, canvas: null, saved_at: null }));
  });
  await saveWorkspace({ ...inputs, timezone: "America/Los_Angeles", pendingTasks: [pending], tasks: [task], completed: [], calendar: null, plan: { ...legacyPlan, health: "tight", flow_health: assessment }, planKey: "new-key", estimateHistory: [], onboardedAt: null });
  const { state } = await loadWorkspace();
  assert.equal(state.timezone, "America/Los_Angeles");
  assert.deepEqual(state.pendingTasks, [pending]);
  assert.deepEqual(state.plan.flow_health, assessment);
  assert.equal(state.tasks[0].due_at, task.due_at);
  const request = buildPlanRequest({ ...inputs, ...state, availability: state.availability ?? inputs.availability });
  assert.deepEqual(request.pending_task_ids, ["undated"]);
  assert.equal(request.tasks[0].due_at, task.due_at);
});

test("repeated-hour busy events preserve both distinct absolute intervals", async () => {
  const { dedupeBusy, serializeBusyTime, eventToBusy } = await import("../lib/busyTime.ts");
  const first = { ...busy, date: "2027-11-07", start_time: "01:15:00", end_time: "01:45:00", starts_at: "2027-11-07T08:15:00Z", ends_at: "2027-11-07T08:45:00Z" };
  const second = { ...first, starts_at: "2027-11-07T09:15:00Z", ends_at: "2027-11-07T09:45:00Z" };
  assert.equal(dedupeBusy([first, second, first]).length, 2);
  assert.equal(serializeBusyTime([second])[0].starts_at, second.starts_at);
  const spanning = eventToBusy("2027-11-07T01:45:00-07:00", "2027-11-07T01:15:00-08:00", "private", "google");
  assert.equal(spanning.reduce((sum, b) => sum + (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000, 0), 30);
});

test("the planner is told what kind of work a task is", () => {
  // The planner labels an exam's sessions as preparation, which it can only
  // do if the category reaches it. It did not: the payload builder dropped
  // the field, so the labelling worked in unit tests and never once on a
  // real plan.
  const body = buildPlanRequest({
    ...inputs,
    tasks: [{
      id: "a", title: "Final Exam", course: "MATH-19B-01", due_date: "2026-12-09",
      due_time: "16:00", due_at: null, estimated_minutes: 240, priority: 3,
      course_weight: 1, source: "canvas", category: "exam",
    }],
  });
  assert.equal(body.tasks[0].category, "exam");
});
