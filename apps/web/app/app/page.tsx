"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CanvasErrorBoundary } from "../../components/canvas/CanvasErrorBoundary";
import { type CanvasImport, CanvasModal } from "../../components/canvas/CanvasModal";
import { ConnectionRibbon } from "../../components/ConnectionRibbon";
import { Icon } from "../../components/Icon";
import { Onboarding, type RhythmChoice } from "../../components/Onboarding";
import { PlanTimeline } from "../../components/PlanTimeline";
import { PreferencesPanel } from "../../components/PreferencesPanel";
import { Sidebar } from "../../components/Sidebar";
import { RecoveryPanel } from "../../components/RecoveryPanel";
import { applyRecoveryPatch, type Disruption, type RecoveryOption } from "../../lib/recoveryApi";
import { createSaveQueue } from "../../lib/saveQueue";
import { FlowHealthCard } from "../../components/FlowHealthCard";
import { TodayOverview } from "../../components/TodayOverview";
import { Topbar } from "../../components/Topbar";
import { WorkloadPanel } from "../../components/WorkloadPanel";
import { courseColorMap } from "../../lib/courseColors";
import { formatHours, plural, toDateKey, toLocalParts } from "../../lib/format";
import { importCalendarEvents, requestCalendarToken } from "../../lib/googleCalendar";
import { eventToBusy, replaceBusySource } from "../../lib/busyTime";
import { diffPlans, generatePlan, type PlanInputs, planInputsKey } from "../../lib/planApi";
import { deleteWorkspace, loadWorkspace, saveWorkspace, type WorkspaceState } from "../../lib/workspaceApi";
import type {
  BusyBlock,
  CalendarConnection,
  CanvasConnection,
  CompletedTask,
  DailyAvailability,
  EstimateSample,
  LockedSession,
  Plan,
  PlanChange,
  Preferences,
  ProtectedBlock,
  SaveStatus,
  Session,
  Task,
  PendingTask,
  Toast,
} from "../../lib/types";
import { buildSampleTasks, isSample } from "../../lib/sampleData";
import { useNow } from "../../lib/useNow";

const SAVE_DEBOUNCE_MS = 700;

const defaultWeek: DailyAvailability[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, day) => ({
  day_of_week: day,
  label,
  start_time: day < 5 ? "18:30:00" : "10:00:00",
  end_time: day < 5 ? "21:30:00" : "14:00:00",
  is_day_off: false,
}));

const defaultPreferences: Preferences = {
  sleep_start: "23:00:00",
  wake_time: "07:00:00",
  lunch_start: "12:00:00",
  lunch_end: "13:00:00",
  dinner_start: "18:00:00",
  dinner_end: "19:00:00",
  focus_session_minutes: "50",
  short_break_minutes: "10",
  max_study_minutes_per_day: "240",
};

export default function StudyFlowApp() {
  const now = useNow();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dailyCapOverrides, setDailyCapOverrides] = useState<Record<string, number>>({});
  const [recovery, setRecovery] = useState<Disruption | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const saves = useRef(createSaveQueue(saveWorkspace));
  const [timezone, setTimezone] = useState<string | null>(null);
  const [pendingTasks, setPendingTasks] = useState<PendingTask[]>([]);
  const [calendarWarning, setCalendarWarning] = useState(false);
  const planRequest = useRef(0);
  const [availability, setAvailability] = useState(defaultWeek);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [protectedBlocks, setProtectedBlocks] = useState<ProtectedBlock[]>([]);
  const [busyTime, setBusyTime] = useState<BusyBlock[]>([]);
  const [lockedSessions, setLockedSessions] = useState<LockedSession[]>([]);
  const [blockedDates, setBlockedDates] = useState<string[]>([]);
  const [completed, setCompleted] = useState<CompletedTask[]>([]);
  const [estimateHistory, setEstimateHistory] = useState<EstimateSample[]>([]);
  const [change, setChange] = useState<PlanChange | null>(null);
  const [onboardedAt, setOnboardedAt] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState(false);

  const [plan, setPlan] = useState<Plan | null>(null);
  const [planKey, setPlanKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [showCapture, setShowCapture] = useState(false);

  const [calendar, setCalendar] = useState<CalendarConnection | null>(null);
  const [calendarImporting, setCalendarImporting] = useState(false);
  const [canvas, setCanvas] = useState<CanvasConnection | null>(null);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ state: "loading" });
  const hydrated = saveStatus.state !== "loading";
  const lastSavedJson = useRef<string | null>(null);

  const inputs: PlanInputs = { dailyCapOverrides, timezone, pendingTasks, tasks, availability, protectedBlocks, busyTime, preferences, lockedSessions, blockedDates };
  const todayKey = now ? toLocalParts(now.toISOString(), timezone).date : null;
  const currentKey = planInputsKey(inputs);
  const stale = Boolean(plan) && (currentKey !== planKey || Boolean(now && plan?.sessions.some(s => new Date(s.ends_at) <= now)));
  const latestInputKey = useRef(currentKey);
  latestInputKey.current = currentKey;
  const courseColor = useMemo(() => courseColorMap(tasks.map((task) => task.course)), [tasks]);
  const canvasTasks = tasks.filter((task) => task.source === "canvas");

  // Load this browser's saved workspace once. The server starts a session if there isn't one.
  useEffect(() => {
    let cancelled = false;
    loadWorkspace()
      .then(({ state, canvas: savedCanvas, savedAt }) => {
        if (cancelled) return;
        if (state) {
          if (state.tasks) setTasks(state.tasks);
          setTimezone(state.timezone ?? null);
          setDailyCapOverrides(state.dailyCapOverrides ?? {});
          setPendingTasks(state.pendingTasks ?? []);
          if (state.completed) setCompleted(state.completed);
          if (state.estimateHistory) setEstimateHistory(state.estimateHistory);
          if (state.availability) setAvailability(state.availability);
          if (state.preferences) setPreferences({ ...defaultPreferences, ...state.preferences });
          if (state.protectedBlocks) setProtectedBlocks(state.protectedBlocks);
          if (state.busyTime) setBusyTime(state.busyTime);
          if (state.lockedSessions) setLockedSessions(state.lockedSessions);
          if (state.blockedDates) setBlockedDates(state.blockedDates);
          setCalendar(state.calendar ?? null);
          setPlan(state.plan ?? null);
          setPlanKey(state.planKey ?? "");
          setOnboardedAt(state.onboardedAt ?? null);
        }
        setCanvas(savedCanvas);
        // First-run setup is only for a brand-new, empty workspace, and not when the
        // student arrived from the landing page's "Try a sample week" link.
        const fromSample = new URLSearchParams(window.location.search).get("sample") === "1";
        const empty = !state?.tasks?.length && !state?.pendingTasks?.length && !savedCanvas && !state?.calendar;
        setOnboarding(!fromSample && empty && !state?.onboardedAt);
        setLoaded(true);
        setSaveStatus({ state: "saved", at: savedAt });
      })
      .catch(() => {
        if (cancelled) return;
        setSaveStatus({ state: "error", message: "Couldn’t load your saved workspace." });
        setToast({ text: "Couldn’t load your saved workspace. Changes won’t be saved until the API is reachable.", tone: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const workspace: WorkspaceState = {
    dailyCapOverrides, timezone, pendingTasks,
    tasks,
    completed,
    availability,
    preferences,
    protectedBlocks,
    busyTime,
    lockedSessions,
    blockedDates,
    calendar,
    plan,
    planKey,
    estimateHistory,
    onboardedAt,
  };
  const workspaceJson = JSON.stringify(workspace);
  const latestWorkspace = useRef(workspace);
  latestWorkspace.current = workspace;

  // Autosave: debounce changes, then PUT the whole workspace. Skips the initial load.
  useEffect(() => {
    if (!loaded || deleting) return;
    if (lastSavedJson.current === null) {
      lastSavedJson.current = workspaceJson;
      return;
    }
    // Even an Undo back to the last saved value must queue a write: an older
    // changed snapshot may still be in flight. This effect only runs on changes.
    const id = window.setTimeout(() => {
      if (deletingRef.current) return;
      const value = latestWorkspace.current;
      const sentJson = JSON.stringify(value);
      setSaveStatus({ state: "saving" });
      saves.current.enqueue(value)
        .then((at) => {
          if (!at || deletingRef.current) return;
          lastSavedJson.current = sentJson;
          if (JSON.stringify(latestWorkspace.current) === sentJson) setSaveStatus({ state: "saved", at });
        })
        .catch((error) => {
          if (!deletingRef.current && JSON.stringify(latestWorkspace.current) === sentJson) setSaveStatus({ state: "error", message: error instanceof Error ? error.message : "Save failed." });
        });
    }, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [workspaceJson, loaded, deleting]);

  // The landing page's "Try a sample week" link opens /app?sample=1. Load the demo
  // once the saved workspace is in, and only if this browser has no coursework yet.
  const sampleChecked = useRef(false);
  useEffect(() => {
    if (!loaded || sampleChecked.current) return;
    sampleChecked.current = true;
    if (new URLSearchParams(window.location.search).get("sample") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    if (!tasks.length && !pendingTasks.length) handleLoadSample();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, right after load
  }, [loaded]);

  async function handleDeleteData() {
    deletingRef.current = true;
    setDeleting(true);
    planRequest.current++;
    setRecovery(null);
    try {
      await saves.current.pauseAndDrain();
      await deleteWorkspace();
    } catch (error) {
      setToast({ text: error instanceof Error ? error.message : "Couldn’t delete your data.", tone: "error" });
      deletingRef.current = false;
      saves.current.resume();
      setDeleting(false);
      return;
    }
    // Start completely fresh: a reload creates a new, empty session.
    window.location.reload();
  }

  useEffect(() => {
    if (!toast || toast.tone === "error") return;
    const id = window.setTimeout(() => setToast(null), toast.action ? 9000 : 6000);
    return () => window.clearTimeout(id);
  }, [toast]);

  /**
   * The single path to a new plan. `cause` describes what the student did, so the
   * plan view can say what changed; `undo` restores the state from before the action.
   */
  async function runPlan(next: PlanInputs, cause: string | null, notice?: { text: string; undo: () => void }) {
    if (!next.tasks.length && !next.pendingTasks?.length) {
      setPlan(null);
      setChange(null);
      if (notice) setToast({ text: notice.text, tone: "info", action: { label: "Undo", onClick: notice.undo } });
      return;
    }
    if (!next.timezone) {
      setToast({ text: "Confirm your workspace timezone in Flow Health before planning.", tone: "info", action: notice ? { label: "Undo", onClick: notice.undo } : undefined });
      document.getElementById("flow-health-title")?.scrollIntoView({ block: "center" });
      return;
    }
    const requestId = ++planRequest.current;
    const previous = plan;
    setLoading(true);
    if (!notice) setToast(null);
    try {
      const result = await generatePlan(next);
      if (requestId !== planRequest.current || planInputsKey(next) !== latestInputKey.current) return;
      setPlan(result);
      setPlanKey(planInputsKey(next));
      setChange(previous && cause ? diffPlans(previous, result, cause) : null);
      setToast(
        notice
          ? { text: notice.text, tone: "info", action: { label: "Undo", onClick: notice.undo } }
          : {
              text: result.sessions.length
                ? `Plan ready: ${plural(result.sessions.length, "focus session")} around your commitments.`
                : "No sessions fit before your deadlines. See what didn’t fit below.",
              tone: "info",
            },
      );
    } catch (error) {
      if (requestId !== planRequest.current || planInputsKey(next) !== latestInputKey.current) return;
      setToast({
        text: error instanceof Error ? error.message : "Couldn’t build a plan.",
        tone: "error",
        action: notice ? { label: "Undo", onClick: notice.undo } : undefined,
      });
    } finally {
      if (requestId === planRequest.current) setLoading(false);
    }
  }

  function handleGenerate() {
    if (!tasks.length && !pendingTasks.length) {
      setToast({ text: "Add or import at least one assignment first.", tone: "error" });
      return;
    }
    void runPlan(inputs, plan ? "Replanned with your changes" : null);
  }

  function setPlanningInputs(next: PlanInputs) {
    setTasks(next.tasks); setPendingTasks(next.pendingTasks ?? []);
    setTimezone(next.timezone ?? null); setPreferences(next.preferences);
    setAvailability(next.availability); setProtectedBlocks(next.protectedBlocks);
    setBusyTime(next.busyTime); setLockedSessions(next.lockedSessions);
    setBlockedDates(next.blockedDates); setDailyCapOverrides(next.dailyCapOverrides ?? {});
  }

  /** Restore the full workspace touched by an applied proposal, including capacity settings. */
  function snapshot() {
    const saved = workspace;
    return () => {
      if (deletingRef.current) return;
      planRequest.current++;
      setLoading(false);
      setPlanningInputs(saved);
      setEstimateHistory(saved.estimateHistory);
      setCompleted(saved.completed);
      setCalendar(saved.calendar);
      setOnboardedAt(saved.onboardedAt);
      setPlan(saved.plan);
      setPlanKey(saved.planKey);
      setChange(null);
      setToast({ text: "Undone.", tone: "info" });
    };
  }

  function openRecovery(disruption: Disruption) {
    planRequest.current++;
    setLoading(false);
    setRecovery(disruption);
  }

  function handleApplyRecovery(option: RecoveryOption) {
    if (deletingRef.current) return;
    const undo = snapshot();
    const next = applyRecoveryPatch(inputs, option.patch);
    planRequest.current++;
    setPlanningInputs(next);
    setPlan(option.plan);
    setPlanKey(planInputsKey(next));
    setChange(plan ? diffPlans(plan, option.plan, option.title) : null);
    setRecovery(null);
    setToast({ text: `${option.title}. ${option.constraints.join(" ")}`, tone: "info", action: { label: "Undo", onClick: undo } });
  }

  function applyAndReplan(
    patch: { tasks?: Task[]; lockedSessions?: LockedSession[]; blockedDates?: string[]; completed?: CompletedTask[] },
    cause: string,
    text: string,
  ) {
    const undo = snapshot();
    if (patch.tasks) setTasks(patch.tasks);
    if (patch.lockedSessions) setLockedSessions(patch.lockedSessions);
    if (patch.blockedDates) setBlockedDates(patch.blockedDates);
    if (patch.completed) setCompleted(patch.completed);
    void runPlan({ ...inputs, ...patch }, cause, { text, undo });
  }

  const sameSlot = (lock: LockedSession, session: Session) =>
    lock.task_id === session.task_id && lock.starts_at === session.starts_at;

  /**
   * Finishing a task teaches StudyFlow the student's pace: StudyFlow's first estimate vs.
   * the focus time actually logged. Only tasks with both numbers count.
   */
  function learnFrom(task: Task, actualMinutes: number) {
    if (!task.original_estimate || !task.category || actualMinutes < 15 || task.source === "sample") return;
    setEstimateHistory((history) => [
      ...history,
      { category: task.category!, course: task.course, estimated_minutes: task.original_estimate!, actual_minutes: actualMinutes },
    ].slice(-300));
  }

  function finishTask(task: Task, logged: number, locks: LockedSession[], cause: string, text: string) {
    applyAndReplan(
      {
        tasks: tasks.filter((item) => item.id !== task.id),
        lockedSessions: locks.filter((lock) => lock.task_id !== task.id),
        completed: [{ id: task.id, title: task.title, course: task.course }, ...completed],
      },
      cause,
      text,
    );
    learnFrom(task, logged);
  }

  function handleSessionDone(session: Session) {
    const task = tasks.find((item) => item.id === session.task_id);
    if (!task) return;
    const left = task.estimated_minutes - session.minutes;
    const logged = (task.logged_minutes ?? 0) + session.minutes;
    const locks = lockedSessions.filter((lock) => !sameSlot(lock, session));
    if (left < 15) {
      finishTask(task, logged, locks, `Finished “${task.title}”`, `${task.title} is finished. Its remaining sessions were freed up.`);
    } else {
      applyAndReplan(
        {
          tasks: tasks.map((item) => (item.id === task.id ? { ...item, estimated_minutes: left, logged_minutes: logged } : item)),
          lockedSessions: locks,
        },
        `Logged ${session.minutes}m on “${task.title}”`,
        `Nice. ${formatHours(left)} left on ${task.title}.`,
      );
    }
  }

  /** Done before the plan expected: free the remaining time, and learn from it. */
  function handleFinishEarly(taskId: string) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    const logged = task.logged_minutes ?? 0;
    finishTask(
      task,
      logged,
      lockedSessions,
      `Finished “${task.title}” early`,
      logged >= 15
        ? `${task.title} is done in ${formatHours(logged)}. StudyFlow will remember your pace.`
        : `${task.title} is done. Its remaining sessions were freed up.`,
    );
  }

  function handleMoreTime(session: Session) {
    const task = tasks.find((item) => item.id === session.task_id);
    if (!task) return;
    applyAndReplan(
      { tasks: tasks.map((item) => (item.id === task.id ? { ...item, estimated_minutes: item.estimated_minutes + 30 } : item)) },
      `“${task.title}” needs 30 more minutes`,
      `${task.title} is now estimated at ${formatHours(task.estimated_minutes + 30)}.`,
    );
  }

  function handleToggleLock(session: Session) {
    const locked = lockedSessions.some((lock) => sameSlot(lock, session));
    applyAndReplan(
      {
        lockedSessions: locked
          ? lockedSessions.filter((lock) => !sameSlot(lock, session))
          : [...lockedSessions, { task_id: session.task_id, starts_at: session.starts_at, ends_at: session.ends_at }],
      },
      locked ? `Unlocked “${session.task_title}”` : `Locked “${session.task_title}”`,
      locked ? "Unlocked. StudyFlow can move this session again." : "Locked. This session stays put through every replan.",
    );
  }

  function handleSkipToday() {
    if (!todayKey) return;
    applyAndReplan({ blockedDates: [...blockedDates, todayKey] }, "Took today off", "Today is off. Its work moved to later days.");
  }

  function handleUnskipToday() {
    if (!todayKey) return;
    applyAndReplan({ blockedDates: blockedDates.filter((day) => day !== todayKey) }, "Back on for today", "Today is available again.");
  }

  async function handleConnectCalendar() {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) {
      setToast({ text: "Add NEXT_PUBLIC_GOOGLE_CLIENT_ID to apps/web/.env.local to enable Google Calendar.", tone: "error" });
      return;
    }
    setCalendarImporting(true);
    setToast(null);
    try {
      const token = await requestCalendarToken(clientId);
      const imported = await importCalendarEvents(token);
      // Only timed events that really take the student's time block study time (see
      // blocksTime). All-day items are skipped: assignments come from Canvas, not the calendar.
      const google = imported.events.flatMap((event) =>
        eventToBusy(event.start!.dateTime!, event.end!.dateTime!, event.title, "google"),
      );
      const busy = replaceBusySource(busyTime, "google", google);
      setBusyTime(busy);
      setCalendarWarning(false);
      setCalendar({ busyEvents: google.length, calendarsScanned: imported.calendarsScanned, lastSynced: new Date() });
      setToast({
        text: `Google Calendar synced: ${plural(google.length, "event")} from ${plural(imported.calendarsScanned, "calendar")} will be protected.`,
        tone: "info",
      });
    } catch (error) {
      setCalendarWarning(true);
      setToast({ text: error instanceof Error ? error.message : "Google Calendar could not connect.", tone: "error" });
    } finally {
      setCalendarImporting(false);
    }
  }

  const hasSample = tasks.some(isSample);

  /** Load the labelled demo week and plan it immediately, so the whole flow is visible at once. */
  function handleLoadSample() {
    if (pendingTasks.length || tasks.some(t => t.source !== "sample")) {
      setToast({text: "Your coursework is already here. Sample data won't replace it.", tone: "info"});
      return;
    }
    const sampleZone = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    setTimezone(sampleZone);
    const sample = buildSampleTasks(new Date());
    const next = { ...inputs, timezone: sampleZone, tasks: sample, lockedSessions: [], blockedDates: [] };
    setTasks(sample);
    setLockedSessions([]);
    setBlockedDates([]);
    setCompleted([]);
    void runPlan(next, null);
  }

  /** Remove sample data (and anything attached to it) so it never mixes with real coursework. */
  function withoutSample(current: Task[]): Task[] {
    if (!current.some(isSample)) return current;
    const sampleIds = new Set(current.filter(isSample).map((task) => task.id));
    setLockedSessions((locks) => locks.filter((lock) => !sampleIds.has(lock.task_id)));
    setCompleted((done) => done.filter((item) => !sampleIds.has(item.id)));
    return current.filter((task) => !isSample(task));
  }

  function handleClearSample() {
    const remaining = withoutSample(tasks);
    setTasks(remaining);
    if (!remaining.length) {
      setPlan(null);
      setPlanKey("");
      setChange(null);
    }
    setToast({ text: "Sample data cleared.", tone: "info" });
  }

  function handleCanvasImport({ tasks: imported, pending, reviewedIds, busy }: CanvasImport) {
    const reviewed = new Set(reviewedIds);
    setPendingTasks(current => [...current.filter(t => !reviewed.has(t.id)), ...pending]);
    // Class meetings from the Canvas feed replace the previous Canvas busy time.
    if (busy) setBusyTime((current) => replaceBusySource(current, "canvas", busy));
    if (hasSample) setToast({ text: "Sample data cleared so it doesn’t mix with your real coursework.", tone: "info" });
    setTasks([...withoutSample(tasks).filter((task) => !reviewed.has(task.id)), ...imported]);
  }

  const closeCanvas = useCallback(() => setCanvasOpen(false), []);

  function handleApplyRhythm(choice: RhythmChoice) {
    setAvailability(choice.availability);
    setPreferences((current) => ({ ...current, ...choice.preferences }));
  }

  function finishOnboarding(next: "plan" | "add" | "dashboard" | "sample") {
    setOnboarding(false);
    setOnboardedAt(new Date().toISOString());
    if (next === "plan") handleGenerate();
    if (next === "sample") handleLoadSample();
    if (next === "add") {
      setShowCapture(true);
      window.setTimeout(() => document.getElementById("work")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  // Anything imported, pending or planned counts: the overview has something
  // real to lead with in all three cases.
  const hasWork = tasks.length > 0 || pendingTasks.length > 0 || Boolean(plan);

  return (
    <main className="flow-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <div className="ambient ambient-three" />
      <div className="grain" />
      <Sidebar studentName={canvas?.displayName ?? null} saveStatus={saveStatus} now={now} />

      <section className={`workspace${hydrated ? "" : " is-loading"}`} aria-busy={!hydrated}>
        <Topbar now={now} loading={loading} hasTasks={tasks.length > 0} hasPlan={Boolean(plan)} stale={stale} onGenerate={handleGenerate} />

        <div className="toast-region" aria-live="polite">
          {toast && (
            <div className={`toast ${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"}>
              <Icon name={toast.tone === "error" ? "alert" : "check"} />
              <span>{toast.text}</span>
              {toast.action && (
                <button className="toast-action" onClick={toast.action.onClick}>
                  <Icon name="undo" />{toast.action.label}
                </button>
              )}
              <button onClick={() => setToast(null)} aria-label="Dismiss"><Icon name="x" /></button>
            </div>
          )}
        </div>

        {hasSample && (
          <div className="sample-banner" role="note">
            <Icon name="spark" />
            <span>
              <strong>Sample data.</strong> A made-up week so you can try the planner. Nothing here is real.
            </span>
            <button className="ghost-button" onClick={() => setCanvasOpen(true)}>Use my Canvas</button>
            <button className="text-button" onClick={handleClearSample}>Clear sample</button>
          </div>
        )}

        {/* A student who has work opens on their next move, not on status.
            The capacity read and the connection prompts matter, but they are
            not what someone came here for — and before this they filled the
            first screen while "Lab 6 · Shortest paths" sat below the fold.
            With nothing imported yet the order flips: then connecting is the
            next move, and the overview has only its empty state to offer. */}
        {hasWork ? <>
        <TodayOverview
          now={now}
          tasks={tasks}
          plan={plan}
          loading={loading}
          courseColor={courseColor}
          onGenerate={handleGenerate}
          onOpenCanvas={() => setCanvasOpen(true)}
          onAddManual={() => {
            setShowCapture(true);
            document.getElementById("work")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          onLoadSample={handleLoadSample}
          onDone={handleSessionDone}
        />

        <FlowHealthCard plan={plan} stale={stale} loading={loading} timezone={timezone}
          pending={pendingTasks} tasks={tasks} calendarWarning={calendarWarning}
          onTimezone={zone => {
            setTimezone(zone);
            setTasks(current => current.map(t => t.due_at ? {...t, due_date: toLocalParts(t.due_at, zone).date, due_time: toLocalParts(t.due_at, zone).time} : t));
          }} onGenerate={handleGenerate}
          onDate={(id, due_date) => {
            const item = pendingTasks.find(t => t.id === id);
            if (!item) return;
            setTasks(current => [...withoutSample(current), { ...item, due_date, due_time: null }]);
            setPendingTasks(current => current.filter(t => t.id !== id));
          }}
          onRemove={id => {
            const saved = pendingTasks;
            setPendingTasks(current => current.filter(t => t.id !== id));
            setToast({ text: "Pending assignment removed.", tone: "info", action: { label: "Undo", onClick: () => setPendingTasks(saved) } });
          }} />
        <button className="quiet-action recovery-open" disabled={!loaded || deleting || !timezone || (!tasks.length && !pendingTasks.length)} onClick={() => openRecovery({ kind: "replan" })}>Review recovery options</button>
        <ConnectionRibbon
          now={now}
          calendar={calendar}
          calendarImporting={calendarImporting}
          canvas={canvas}
          canvasAssignments={canvasTasks.length}
          onConnectCalendar={handleConnectCalendar}
          onOpenCanvas={() => setCanvasOpen(true)}
        />

        </> : <>
        <ConnectionRibbon
          now={now}
          calendar={calendar}
          calendarImporting={calendarImporting}
          canvas={canvas}
          canvasAssignments={canvasTasks.length}
          onConnectCalendar={handleConnectCalendar}
          onOpenCanvas={() => setCanvasOpen(true)}
        />

        <TodayOverview
          now={now}
          tasks={tasks}
          plan={plan}
          loading={loading}
          courseColor={courseColor}
          onGenerate={handleGenerate}
          onOpenCanvas={() => setCanvasOpen(true)}
          onAddManual={() => {
            setShowCapture(true);
            document.getElementById("work")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          onLoadSample={handleLoadSample}
          onDone={handleSessionDone}
        />

        <FlowHealthCard plan={plan} stale={stale} loading={loading} timezone={timezone}
          pending={pendingTasks} tasks={tasks} calendarWarning={calendarWarning}
          onTimezone={zone => {
            setTimezone(zone);
            setTasks(current => current.map(t => t.due_at ? {...t, due_date: toLocalParts(t.due_at, zone).date, due_time: toLocalParts(t.due_at, zone).time} : t));
          }} onGenerate={handleGenerate}
          onDate={(id, due_date) => {
            const item = pendingTasks.find(t => t.id === id);
            if (!item) return;
            setTasks(current => [...withoutSample(current), { ...item, due_date, due_time: null }]);
            setPendingTasks(current => current.filter(t => t.id !== id));
          }}
          onRemove={id => {
            const saved = pendingTasks;
            setPendingTasks(current => current.filter(t => t.id !== id));
            setToast({ text: "Pending assignment removed.", tone: "info", action: { label: "Undo", onClick: () => setPendingTasks(saved) } });
          }} />
        <button className="quiet-action recovery-open" disabled={!loaded || deleting || !timezone || (!tasks.length && !pendingTasks.length)} onClick={() => openRecovery({ kind: "replan" })}>Review recovery options</button>
        </>}

        {plan?.warnings.length ? (
          <section className="warnings" aria-label="Warnings">
            {plan.warnings.map((warning) => <p key={warning}><span>!</span>{warning}</p>)}
          </section>
        ) : null}

        <section className="content-grid">
          <PlanTimeline
            now={now}
            plan={plan}
            stale={stale}
            loading={loading}
            change={change}
            todayBlocked={Boolean(todayKey && blockedDates.includes(todayKey))}
            courseColor={courseColor}
            onGenerate={handleGenerate}
            onDismissChange={() => setChange(null)}
            onDone={handleSessionDone}
            onMissed={session => openRecovery({ kind: "missed", session: { task_id: session.task_id, starts_at: session.starts_at, ends_at: session.ends_at } })}
            onMoreTime={handleMoreTime}
            onToggleLock={handleToggleLock}
            onSkipToday={handleSkipToday}
            onUnskipToday={handleUnskipToday}
          />
          <WorkloadPanel
            now={now}
            tasks={tasks}
            courseColor={courseColor}
            showCapture={showCapture}
            onToggleCapture={() => setShowCapture((current) => !current)}
            onAdd={(task) => {
              setTasks([...withoutSample(tasks), task]);
              setShowCapture(false);
              setToast({
                text: hasSample ? `${task.title} added. Sample data was cleared.` : `${task.title} added. Replan when you’re ready.`,
                tone: "info",
              });
            }}
            onRemove={(id) => {
              setTasks((current) => current.filter((task) => task.id !== id));
              setLockedSessions((current) => current.filter((lock) => lock.task_id !== id));
            }}
            onFinish={handleFinishEarly}
            onEstimateChange={(id, minutes) =>
              setTasks((current) => current.map((task) => (task.id === id ? { ...task, estimated_minutes: minutes } : task)))
            }
            completed={completed}
          />
        </section>

        <PreferencesPanel
          manualBusy={busyTime.filter(block => block.source === "manual")}
          onRemoveManualBusy={block => setBusyTime(current => current.filter(item => item !== block))}
          dailyCapOverrides={dailyCapOverrides}
          onRemoveDailyCap={day => setDailyCapOverrides(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== day)))}
          availability={availability}
          onAvailabilityChange={(day, changes) => setAvailability((current) => current.map((item) => (item.day_of_week === day ? { ...item, ...changes } : item)))}
          preferences={preferences}
          onPreferencesChange={setPreferences}
          protectedBlocks={protectedBlocks}
          onProtectedBlocksChange={setProtectedBlocks}
          onDeleteData={handleDeleteData}
        />
      </section>

      {recovery && <RecoveryPanel inputs={inputs} plan={plan} initial={recovery} calendarWarning={calendarWarning} onClose={() => setRecovery(null)} onApply={handleApplyRecovery} />}
      {onboarding && hydrated && (
        <Onboarding
          canvas={canvas}
          canvasAssignments={canvasTasks.length}
          calendar={calendar}
          calendarImporting={calendarImporting}
          taskCount={tasks.length}
          onApplyRhythm={handleApplyRhythm}
          onOpenCanvas={() => setCanvasOpen(true)}
          onConnectCalendar={handleConnectCalendar}
          onLoadSample={() => finishOnboarding("sample")}
          onFinish={finishOnboarding}
        />
      )}
      {canvasOpen && (
        <CanvasErrorBoundary onClose={closeCanvas}>
          <CanvasModal
            now={now}
            connection={canvas}
            existingTasks={[...canvasTasks, ...pendingTasks]}
            timezone={timezone}
            completedIds={completed.map((item) => item.id)}
            onClose={closeCanvas}
            onConnected={setCanvas}
            onDisconnected={() => setCanvas(null)}
            onImport={handleCanvasImport}
          />
        </CanvasErrorBoundary>
      )}
    </main>
  );
}
