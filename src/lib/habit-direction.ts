import type { Habit } from "@shared/schema";

/**
 * S80: habits you build vs habits you quit.
 *
 * - build: target_value is the goal; a day is met when value >= target.
 * - quit:  target_value is the daily LIMIT (10 cigarettes → limit 9); a day is
 *          met only when it was logged AND value <= limit. 0 logged is a
 *          success, a day with no entry is a miss — "nothing filled in" must
 *          never pass as "nothing smoked". Quit habits are daily, judged per
 *          whole day, so they are usually filled in the morning for yesterday.
 */
export type HabitDirection = "build" | "quit";

type DirectionHabit = Pick<Habit, "target_value"> & { direction?: HabitDirection | null };

export const isQuitHabit = (habit: { direction?: HabitDirection | null }) => habit.direction === "quit";

/** Build habits: target, at least 1 (0 targets count any logged amount as done). */
export const buildTarget = (habit: Pick<Habit, "target_value">) => (habit.target_value > 0 ? habit.target_value : 1);

/** Quit habits: the daily limit (0 = none at all). */
export const quitLimit = (habit: Pick<Habit, "target_value">) => Math.max(0, habit.target_value || 0);

/**
 * Was the day a success? `value` must be the raw entry: undefined/null when
 * the day was not filled in (callers must not turn a missing day into 0).
 */
export function dayMet(habit: DirectionHabit, value: number | null | undefined): boolean {
  if (isQuitHabit(habit)) return value != null && value <= quitLimit(habit);
  return (value || 0) >= buildTarget(habit);
}

export type QuitDayState = "ok" | "over" | "empty";

/** Quit habit day: within the limit, over it, or not filled in. */
export function quitDayState(habit: DirectionHabit, value: number | null | undefined): QuitDayState {
  if (value == null) return "empty";
  return value <= quitLimit(habit) ? "ok" : "over";
}

/** Colours shared by every quit-habit view (dashboard, table, stats). */
export const QUIT_COLORS = { ok: "#16a34a", over: "#dc2626", empty: "#9CA3AF" } as const;

/** "≤ 9 cigarettes" / "0 cigarettes" — how a quit habit's limit reads. */
export function limitLabel(habit: Pick<Habit, "target_value" | "unit">): string {
  const unit = habit.unit ? ` ${habit.unit}` : "";
  const limit = quitLimit(habit);
  return limit === 0 ? `0${unit} (none)` : `≤ ${limit}${unit}`;
}
