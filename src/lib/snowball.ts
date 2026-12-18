import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";
import { supabase } from "@/lib/supabase";
import type { Habit } from "@shared/schema";
import { habitFrequency } from "@/lib/frequency";
import { dayMet, isQuitHabit } from "@/lib/habit-direction";

/**
 * Snowball habits: target_value holds the current target and is re-evaluated
 * every interval_days. At each interval boundary the past interval is scored:
 *   - hit the target on >= GROW_RATE of the days  → target + step_value
 *   - hit it on <  SHRINK_RATE of the days         → target - step_value
 *   - anything in between                          → target stays
 * so the bar rises when the habit is easy and drops when it is too hard.
 * last_increase_at (falling back to created_at) anchors the schedule, so the
 * evaluation runs lazily whenever habits are loaded — no cron needed.
 * Weekly habits are scored by the summed amount instead of per-day hits.
 *
 * S80 quit habits run the snowball in reverse: target_value is the daily
 * limit, a "hit" is a filled-in day within the limit (an empty day is a miss).
 * Doing well ("up") lowers the limit by step_value, down to 0; failing or not
 * filling it in ("down") raises it by step_value, so a limit you keep blowing
 * (or stop logging) loosens instead of staying out of reach.
 */

export const GROW_RATE = 0.8;
export const SHRINK_RATE = 0.5;

export function isSnowball(habit: Habit): boolean {
  return (
    habit.habit_type === "snowball" &&
    (habit.step_value ?? 0) > 0 &&
    (habit.interval_days ?? 0) > 0
  );
}

const anchorDate = (habit: Habit): Date =>
  startOfDay(new Date(habit.last_increase_at || habit.created_at));

/** Whole intervals elapsed since the last increase (0 = nothing due). */
function dueIncrements(habit: Habit, today: Date): number {
  const days = differenceInCalendarDays(today, anchorDate(habit));
  if (days <= 0) return 0;
  return Math.floor(days / habit.interval_days!);
}

/** Days remaining until the next scheduled increase (null for non-snowball). */
export function daysUntilNextIncrease(habit: Habit, today = new Date()): number | null {
  if (!isSnowball(habit)) return null;
  const days = differenceInCalendarDays(startOfDay(today), anchorDate(habit));
  return Math.max(0, habit.interval_days! - (days % habit.interval_days!));
}

export type SnowballVerdict = "up" | "hold" | "down";

/**
 * Score one finished interval [start, start + interval_days) against the
 * target that applied during it. Days without a logged value count as missed.
 */
export function scoreInterval(
  habit: Habit,
  target: number,
  start: Date,
  values: Record<string, number>,
): SnowballVerdict {
  const days = habit.interval_days!;
  let hits = 0;
  let total = 0;
  const scored = { ...habit, target_value: target };
  for (let i = 0; i < days; i++) {
    const raw = values[format(addDays(start, i), "yyyy-MM-dd")];
    total += raw || 0;
    if (dayMet(scored, raw)) hits++;
  }
  if (isQuitHabit(habit)) {
    const rate = hits / days;
    return rate >= GROW_RATE ? "up" : rate < SHRINK_RATE ? "down" : "hold";
  }
  // Legacy "weekly" = the target is a weekly total; "Nx per week" = N
  // sessions that each meet the target (S55); "Nx per month" = N per ~30 days.
  const freq = habitFrequency(habit);
  const rate =
    habit.frequency === "weekly"
      ? target > 0 ? total / (target * (days / 7)) : 1
      : freq.kind === "weekly"
        ? hits / Math.max(1, (days * freq.times) / 7)
        : freq.kind === "monthly"
          ? hits / Math.max(1, (days * freq.times) / 30)
          : hits / days;
  if (rate >= GROW_RATE) return "up";
  if (rate < SHRINK_RATE) return "down";
  return "hold";
}

/** Lowest the bar may drop to: one step (never zero or negative); a quit limit may reach 0. */
const minTarget = (habit: Habit) => (isQuitHabit(habit) ? 0 : Math.max(habit.step_value || 1, 1));

/** New target after a verdict: build habits grow on "up", quit limits shrink. */
function nextTarget(habit: Habit, target: number, verdict: SnowballVerdict): number {
  if (verdict === "hold") return target;
  const step = habit.step_value!;
  const tighter = verdict === "up";
  const delta = isQuitHabit(habit) ? (tighter ? -step : step) : tighter ? step : -step;
  return Math.max(minTarget(habit), target + delta);
}

/**
 * Evaluate all finished intervals and persist the new target. The anchor
 * moves by whole intervals (not to "today"), so the cadence stays stable even
 * when the app is opened late. Returns true when anything was written, so the
 * caller can invalidate the habits query.
 */
export async function applySnowballGrowth(habits: Habit[]): Promise<boolean> {
  const today = startOfDay(new Date());
  const due = habits
    .filter(isSnowball)
    .map((h) => ({ habit: h, intervals: dueIncrements(h, today) }))
    .filter(({ intervals }) => intervals > 0);
  if (due.length === 0) return false;

  const earliest = due
    .map(({ habit }) => anchorDate(habit))
    .reduce((a, b) => (a < b ? a : b));
  const { data, error } = await supabase
    .from("habit_progress")
    .select("habit_id, date, value")
    .in("habit_id", due.map(({ habit }) => habit.id))
    .gte("date", format(earliest, "yyyy-MM-dd"))
    .lt("date", format(today, "yyyy-MM-dd"));
  if (error) throw error;
  const byHabit: Record<number, Record<string, number>> = {};
  (data || []).forEach((p) => {
    (byHabit[p.habit_id] ||= {})[p.date] = p.value;
  });

  const updates = due.map(({ habit, intervals }) => {
    let target = habit.target_value || 0;
    let start = anchorDate(habit);
    for (let i = 0; i < intervals; i++) {
      target = nextTarget(habit, target, scoreInterval(habit, target, start, byHabit[habit.id] || {}));
      start = addDays(start, habit.interval_days!);
    }
    return supabase
      .from("habits")
      .update({ target_value: target, last_increase_at: format(start, "yyyy-MM-dd") })
      .eq("id", habit.id);
  });
  await Promise.all(updates);
  return true;
}

/** Manual "+step / −step now" buttons: change the target now and restart the interval. */
export async function adjustSnowballNow(habit: Habit, dir: "up" | "down"): Promise<number> {
  const step = habit.step_value || 0;
  const current = habit.target_value || 0;
  const newTarget = dir === "up" ? current + step : Math.max(minTarget(habit), current - step);
  const { error } = await supabase
    .from("habits")
    .update({
      target_value: newTarget,
      last_increase_at: format(new Date(), "yyyy-MM-dd"),
    })
    .eq("id", habit.id);
  if (error) throw error;
  return newTarget;
}
