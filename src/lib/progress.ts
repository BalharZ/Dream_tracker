import { supabase } from "@/lib/supabase";
import { conversionFactor } from "@/lib/units";
import { dayMet, isQuitHabit } from "@/lib/habit-direction";
import { refreshHabitsWidget } from "@/lib/widget-refresh";
import type { Goal, Habit, HabitProgress } from "@shared/schema";

/**
 * Recompute the cascade habit -> goal -> dream and persist the results.
 *
 * Model:
 *  - habit contribution = sum of all habit_progress.value rows for that habit;
 *    S80 quit habits (limits) contribute the number of days within the limit
 *    instead — summing cigarettes would make smoking more look like progress
 *  - leaf goal (no subgoals): progress = min(100, fulfilled / final_count * 100)
 *    where fulfilled = sum of contributions of habits linked to the goal
 *  - parent goal (has subgoals): progress = weighted average of its subgoals
 *    weighted by each subgoal's final_count (falls back to a simple average)
 *  - dream: progress = average of its root goals (parent_goal_id === null)
 *
 * Only rows whose progress actually changed are written back, to keep the
 * number of Supabase round-trips minimal.
 */
export async function recomputeProgress(userId: string): Promise<void> {
  const [goalsRes, habitsRes, progressRes, dreamsRes] = await Promise.all([
    supabase.from("goals").select("*").eq("user_id", userId),
    supabase.from("habits").select("*").eq("user_id", userId),
    supabase.from("habit_progress").select("habit_id, value").eq("user_id", userId),
    supabase.from("dreams").select("id, progress").eq("user_id", userId),
  ]);

  if (goalsRes.error) throw goalsRes.error;
  if (habitsRes.error) throw habitsRes.error;
  if (progressRes.error) throw progressRes.error;
  if (dreamsRes.error) throw dreamsRes.error;

  const goals = (goalsRes.data || []) as Goal[];
  const habits = (habitsRes.data || []) as Habit[];
  const progress = (progressRes.data || []) as Pick<HabitProgress, "habit_id" | "value">[];
  const habitById = new Map(habits.map((h) => [h.id, h]));
  const dreams = (dreamsRes.data || []) as { id: number; progress: number }[];

  // Sum of progress values per habit.
  const fulfilledByHabit = new Map<number, number>();
  for (const p of progress) {
    const h = habitById.get(p.habit_id);
    const amount = h && isQuitHabit(h) ? (dayMet(h, p.value) ? 1 : 0) : p.value || 0;
    fulfilledByHabit.set(p.habit_id, (fulfilledByHabit.get(p.habit_id) || 0) + amount);
  }

  // Sum of habit contributions per goal, converted into the goal's unit
  // when the habit tracks a different time unit (e.g. minutes vs hours).
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const fulfilledByGoal = new Map<number, number>();
  for (const h of habits) {
    if (h.goal_id == null) continue;
    const factor = isQuitHabit(h) ? 1 : conversionFactor(h.unit, goalById.get(h.goal_id)?.unit);
    const contribution = (fulfilledByHabit.get(h.id) || 0) * factor;
    fulfilledByGoal.set(h.goal_id, (fulfilledByGoal.get(h.goal_id) || 0) + contribution);
  }

  // Children grouped by parent goal id.
  const childrenByParent = new Map<number, Goal[]>();
  for (const g of goals) {
    if (g.parent_goal_id == null) continue;
    const list = childrenByParent.get(g.parent_goal_id) || [];
    list.push(g);
    childrenByParent.set(g.parent_goal_id, list);
  }

  const clampPct = (n: number) => Math.max(0, Math.min(100, n));

  // Absolute fulfilled amount for a goal in its own unit: the sum of habits
  // linked directly to it plus everything fulfilled in its subgoals. This lets
  // a parent goal count habits attached straight to it (not just the average of
  // its subgoals). With no direct habits it reduces to the old weighted average,
  // because a parent's final_count is the auto-sum of its subgoals' final_counts.
  const absoluteFulfilled = (goal: Goal): number => {
    const direct = fulfilledByGoal.get(goal.id) || 0;
    const children = childrenByParent.get(goal.id) || [];
    return direct + children.reduce((acc, c) => acc + absoluteFulfilled(c), 0);
  };

  const goalProgress = new Map<number, number>();
  const computeGoal = (goal: Goal): number => {
    if (goalProgress.has(goal.id)) return goalProgress.get(goal.id)!;
    const denom = goal.final_count > 0 ? goal.final_count : 0;
    const result = denom > 0 ? clampPct((absoluteFulfilled(goal) / denom) * 100) : 0;
    goalProgress.set(goal.id, result);
    return result;
  };

  for (const g of goals) computeGoal(g);

  // Dream progress = average of its root goals.
  const rootGoalsByDream = new Map<number, Goal[]>();
  for (const g of goals) {
    if (g.parent_goal_id != null) continue;
    const list = rootGoalsByDream.get(g.dream_id) || [];
    list.push(g);
    rootGoalsByDream.set(g.dream_id, list);
  }

  // Persist goal progress changes. Progress is kept to 2 decimals so a goal
  // of 1000 h shows 0.09 % after 55 minutes instead of a flat 0 %.
  const goalWrites = goals
    .filter((g) => !sameStored(goalProgress.get(g.id) ?? 0, g.progress ?? 0))
    .map((g) => writeProgress("goals", g.id, goalProgress.get(g.id) ?? 0));

  // Persist dream progress changes.
  const dreamWrites = dreams
    .map((d) => {
      const roots = rootGoalsByDream.get(d.id) || [];
      const value = roots.length > 0
        ? clampPct(roots.reduce((acc, g) => acc + (goalProgress.get(g.id) ?? 0), 0) / roots.length)
        : 0;
      return { id: d.id, value, prev: d.progress ?? 0 };
    })
    .filter((d) => !sameStored(d.value, d.prev))
    .map((d) => writeProgress("dreams", d.id, d.value));

  await Promise.all([...goalWrites, ...dreamWrites]);
}

/* ------------------------------------------- decimal progress (S81) */

// goals.progress / dreams.progress become numeric with
// supabase/sql/S81_decimal_progress.sql. Until that runs the columns are
// integers and Postgres rejects 0.09 (22P02): then fall back to whole
// numbers for the rest of the session, exactly as before.
let decimalColumns = true;

const toStored = (n: number) => (decimalColumns ? Math.round(n * 100) / 100 : Math.round(n));
const sameStored = (a: number, b: number) => toStored(a) === toStored(Number(b) || 0);

async function writeProgress(table: "goals" | "dreams", id: number, value: number): Promise<void> {
  if (decimalColumns) {
    const { error } = await supabase.from(table).update({ progress: toStored(value) }).eq("id", id);
    if (!error) return;
    if (error.code !== "22P02") {
      console.error(`Saving ${table} progress failed:`, error);
      return;
    }
    decimalColumns = false;
  }
  const { error } = await supabase.from(table).update({ progress: Math.round(value) }).eq("id", id);
  if (error) console.error(`Saving ${table} progress failed:`, error);
}
