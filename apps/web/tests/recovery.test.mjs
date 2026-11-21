import assert from "node:assert/strict";
import { test } from "node:test";
import { createSaveQueue } from "../lib/saveQueue.ts";
import { applyRecoveryPatch, recoveryRequest, previewRecovery, revalidateRecovery } from "../lib/recoveryApi.ts";
import { planInputsKey } from "../lib/planApi.ts";

const inputs = {
  tasks: [{ id: "lab", title: "Lab", course: "CS", due_date: "2026-11-20", estimated_minutes: 60, original_estimate: 60, logged_minutes: 25, source: "canvas", category: "lab" }],
  pendingTasks: [], timezone: "America/Los_Angeles", dailyCapOverrides: {}, availability: [], protectedBlocks: [], lockedSessions: [], blockedDates: [],
  busyTime: [{ date: "2026-11-20", start_time: "10:00", end_time: "11:00", source: "google", label: "PRIVATE EVENT", secret: "private metadata" }],
  preferences: { sleep_start: "23:00", wake_time: "07:00", lunch_start: "12:00", lunch_end: "13:00", dinner_start: "18:00", dinner_end: "19:00", focus_session_minutes: "50", short_break_minutes: "10", max_study_minutes_per_day: "240" },
};
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

test("writes serialize applied and undone snapshots, even when the first save is slow", async () => {
  const gate = deferred(); const calls = [];
  const queue = createSaveQueue(async value => { calls.push(value); if (value === "before") await gate.promise; return value; });
  const first = queue.enqueue("before");
  const applied = queue.enqueue("applied");
  const undone = queue.enqueue("undone");
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(calls, ["before"]);
  gate.resolve();
  assert.deepEqual(await Promise.all([first, applied, undone]), ["before", "applied", "undone"]);
  assert.deepEqual(calls, ["before", "applied", "undone"]);
});

test("deletion drains the active write and cancels pending saves", async () => {
  const gate = deferred(); const calls = [];
  const queue = createSaveQueue(async value => { calls.push(value); await gate.promise; return value; });
  const first = queue.enqueue("active");
  await Promise.resolve(); await Promise.resolve();
  const queued = queue.enqueue("must not recreate data");
  const drain = queue.pauseAndDrain();
  gate.resolve(); await drain;
  calls.push("delete");
  assert.equal(await first, "active"); assert.equal(await queued, null);
  assert.equal(await queue.enqueue("after delete"), null);
  assert.deepEqual(calls, ["active", "delete"]);
});

test("failed save does not prevent the newer workspace from saving", async () => {
  const calls = [];
  const queue = createSaveQueue(async value => { calls.push(value); if (value === 1) throw new Error("offline"); return value; });
  const failed = queue.enqueue(1); const newer = queue.enqueue(2);
  await assert.rejects(failed, /offline/); assert.equal(await newer, 2);
  assert.deepEqual(calls, [1, 2]);
});

test("recovery payloads strip calendar titles on preview and revalidation", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => { requests.push(JSON.parse(init.body)); return new Response(JSON.stringify({ options: [] })); });
  const original = JSON.stringify(inputs);
  const request = recoveryRequest(inputs, { kind: "new_event", interval: inputs.busyTime[0] }, {});
  await previewRecovery(request);
  await revalidateRecovery(request, { source_revision: "revision", as_of: "2026-11-20T10:00:00Z" }, { id: "option" });
  for (const payload of requests) {
    assert.equal(JSON.stringify(payload).includes("PRIVATE EVENT"), false);
    assert.equal(JSON.stringify(payload).includes("private metadata"), false);
  }
  assert.equal(JSON.stringify(inputs), original);
});

test("Apply preserves pace data and original snapshot for exact Undo", () => {
  const original = structuredClone(inputs);
  const beforeKey = planInputsKey(inputs);
  const next = applyRecoveryPatch(inputs, { tasks: [{ id: "lab", estimated_minutes: 90 }], preferences: { focus_session_minutes: 25 }, daily_cap_overrides: { "2026-11-20": 300 }, blocked_dates: ["2026-11-21"] });
  assert.equal(next.tasks[0].estimated_minutes, 90);
  assert.equal(next.tasks[0].original_estimate, 60);
  assert.equal(next.tasks[0].logged_minutes, 25);
  assert.equal(next.tasks[0].source, "canvas");
  assert.equal(next.preferences.short_break_minutes, "10");
  assert.notEqual(planInputsKey(next), beforeKey);
  assert.deepEqual(inputs, original);
  assert.equal(planInputsKey(original), beforeKey);
});

test("manual unavailable hours survive a Google refresh", async () => {
  const { replaceBusySource } = await import("../lib/busyTime.ts");
  const manual = { ...inputs.busyTime[0], source: "manual", label: "Calendar event" };
  assert.deepEqual(replaceBusySource([...inputs.busyTime, manual], "google", []), [manual]);
});
