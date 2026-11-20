import type { Plan, PlanHealth } from "./types";

/** Accept old saved workspaces and responses while API/web deployments roll out. */
export type StoredPlan = Omit<Plan, "health"> & { health: PlanHealth | "not_recoverable" };

export function normalizePlan(plan: StoredPlan): Plan {
  return { ...plan, health: plan.health === "not_recoverable" ? "overloaded" : plan.health };
}

export const healthLabel: Record<PlanHealth, string> = {
  on_track: "On track",
  tight: "Tight",
  at_risk: "At risk",
  overloaded: "Overloaded",
};

/** Ordered worst-last so a change can be described as better or worse. */
const order: PlanHealth[] = ["on_track", "tight", "at_risk", "overloaded"];

export function healthTrend(before: PlanHealth, after: PlanHealth): "better" | "worse" | "same" {
  const delta = order.indexOf(after) - order.indexOf(before);
  return delta < 0 ? "better" : delta > 0 ? "worse" : "same";
}
