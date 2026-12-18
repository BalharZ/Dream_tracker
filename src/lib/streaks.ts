import { format } from "date-fns";
import type { Habit } from "@shared/schema";
import { dayMet } from "@/lib/habit-direction";

/**
 * Daily streaks, computed purely from habit_progress rows. (The old binary
 * "consolidated after 21 days" badge was replaced by habit strength, S53 —
 * see src/lib/habit-strength.ts.)
 */

/** Day's values for one habit keyed by "yyyy-MM-dd". */
export type ValuesByDate = Record<string, number>;

/**
 * Number of consecutive days (ending today, or yesterday when today is not
 * met yet — an unfinished today doesn't break the streak) on which the habit
 * met its current target.
 */
export function computeStreak(
  habit: Habit,
  valuesByDate: ValuesByDate,
  today: Date = new Date(),
): number {
  const d = new Date(today);
  d.setHours(0, 0, 0, 0);
  // S80: raw values — for a quit habit an empty day is not the same as 0.
  if (!dayMet(habit, valuesByDate[format(d, "yyyy-MM-dd")])) {
    d.setDate(d.getDate() - 1);
  }
  let streak = 0;
  // Hard cap (10 years of days) so a malformed map can never loop forever.
  for (let i = 0; i < 3650; i++) {
    if (!dayMet(habit, valuesByDate[format(d, "yyyy-MM-dd")])) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}
