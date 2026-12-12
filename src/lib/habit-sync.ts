import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";

/**
 * S79: every place that writes a habit value (Habits page, dashboard, widget
 * dialog) refreshes the same set of queries, so a change made in one view shows
 * up in the others right away instead of after the 30 s stale time.
 */
export function invalidateHabitData() {
  for (const key of [
    "habits",
    "goals",
    "dreams",
    "habit_progress_today",
    "habit_progress_period",
    "habit_progress_all",
    "habit_progress_all_stats",
  ]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/**
 * S79: a habit pays out a reward at most once per day. Atomically flips
 * habit_progress.reward_claimed for today's row; only the first caller gets
 * `true`, so raising the value again later that day (5 → 5.5 chapters, a
 * second set of push-ups) doesn't spin the roulette again. Call it after the
 * day's progress row has been saved.
 */
export async function claimDailyReward(userId: string, habitId: number, date: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("habit_progress")
    .update({ reward_claimed: true })
    .eq("user_id", userId)
    .eq("habit_id", habitId)
    .eq("date", date)
    .eq("reward_claimed", false)
    .select("id");
  if (error) {
    console.error("Error claiming daily reward:", error);
    // Database not migrated yet (S79_reward_once_per_day.sql): keep the old
    // behaviour rather than never rewarding.
    return /reward_claimed/.test(error.message);
  }
  return (data?.length ?? 0) > 0;
}
