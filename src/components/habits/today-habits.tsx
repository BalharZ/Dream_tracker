import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NumberStepper } from "@/components/ui/number-stepper";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Check, CircleCheck } from "lucide-react";
import { Dream, Habit, Goal, Reward, isActiveHabit } from "@shared/schema";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { usePlan } from "@/hooks/use-plan";
import { recomputeProgress } from "@/lib/progress";
import { applySnowballGrowth } from "@/lib/snowball";
import { syncHabitReminders } from "@/lib/local-notifications";
import { habitFrequency, periodDoneCount, periodStart, weekStart } from "@/lib/frequency";
import { VoyageHero } from "@/components/habits/voyage-hero";
import { RewardRoulette } from "@/components/habits/reward-roulette";
import { claimDailyReward, invalidateHabitData } from "@/lib/habit-sync";
import { dayMet, isQuitHabit, limitLabel, QUIT_COLORS, quitDayState } from "@/lib/habit-direction";
import { habitColor } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Compact "fill today's habits" list for the Dashboard. Writing a value reuses
 * the exact same progress pipeline as the Habits page (upsert progress, update
 * the habit, recompute the goal/dream cascade) and, when the target is reached,
 * opens the same reward roulette.
 *
 * S86: also draws the voyage on top (boat = today's finished habits) and the
 * next step, because both need the on-screen values before their save lands.
 */
export function TodayHabits({ dreams, dreamsLoading }: { dreams?: Dream[]; dreamsLoading: boolean }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { isPro } = usePlan();
  const today = new Date();
  const dateStr = format(today, "yyyy-MM-dd");

  // Raw write used by both the mutation and the unmount flush. Kept as a plain
  // function (not tied to the mutation observer) so a pending save can still be
  // persisted after the component is torn down — e.g. the user edits a value on
  // the dashboard and immediately navigates away before the debounce fires.
  const saveProgress = async (habitId: number, value: number) => {
    const { error } = await supabase
      .from("habit_progress")
      .upsert(
        { habit_id: habitId, user_id: user!.id, date: dateStr, value },
        { onConflict: "habit_id,user_id,date" }
      );
    if (error) throw error;

    await supabase.from("habits").update({ current_value: value }).eq("id", habitId);
    await recomputeProgress(user!.id);
  };
  // Always points at the latest saveProgress so the unmount flush uses the
  // current user/date, not the closure from the mount render.
  const saveProgressRef = useRef(saveProgress);
  saveProgressRef.current = saveProgress;

  const { data: habits, isLoading } = useQuery({
    queryKey: ["habits", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("habits")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Habit[];
    },
    enabled: !!user,
  });

  const { data: goals } = useQuery({
    queryKey: ["goals", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("goals")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Goal[];
    },
    enabled: !!user,
  });

  const { data: rewards } = useQuery({
    queryKey: ["rewards", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rewards")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Reward[];
    },
    enabled: !!user,
  });

  const { data: todayProgress } = useQuery({
    queryKey: ["habit_progress_today", user?.id, dateStr],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("habit_progress")
        .select("habit_id, value")
        .eq("user_id", user!.id)
        .eq("date", dateStr);
      if (error) throw error;
      const map: Record<number, number> = {};
      (data || []).forEach((p) => {
        map[p.habit_id] = p.value;
      });
      return map;
    },
    enabled: !!user,
  });

  // S55: N× per week / month habits show how much of the period's quota is
  // done. Fetch from the start of this week or month, whichever is earlier.
  // S80: also reach back to yesterday, which quit habits fill in afterwards.
  const periodFrom = format(
    [weekStart(today), periodStart({ kind: "monthly", times: 1 }, today), subDays(today, 1)].reduce((a, b) =>
      a < b ? a : b,
    ),
    "yyyy-MM-dd",
  );
  const { data: periodProgress } = useQuery({
    queryKey: ["habit_progress_period", user?.id, periodFrom],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("habit_progress")
        .select("habit_id, date, value")
        .eq("user_id", user!.id)
        .gte("date", periodFrom);
      if (error) throw error;
      const map: Record<number, Record<string, number>> = {};
      (data || []).forEach((p) => ((map[p.habit_id] ||= {})[p.date] = p.value));
      return map;
    },
    enabled: !!user,
  });

  // Lazily apply due snowball increases (the dashboard is usually the first
  // page that loads habits). A write invalidates the query; the refetched
  // habits have nothing due, so this cannot loop.
  useEffect(() => {
    if (!habits || habits.length === 0) return;
    applySnowballGrowth(habits)
      .then((changed) => {
        if (changed) queryClient.invalidateQueries({ queryKey: ["habits"] });
      })
      .catch((error) => console.error("Error applying snowball growth:", error));
  }, [habits]);

  // Native app only: top up the rolling buffer of exact daily reminders. The
  // dashboard is the landing page, so this keeps reminders fresh even if the
  // user never opens the Habits page.
  useEffect(() => {
    if (habits) syncHabitReminders(habits, { weeklyReview: isPro });
  }, [habits, isPro]);

  // Local, editable copy of today's values keyed by habit id.
  const [values, setValues] = useState<Record<number, number | string>>({});
  const saveTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  // Values typed/tapped but not yet persisted, keyed by habit id. Used to keep
  // the server reseed from clobbering an in-flight edit and to flush pending
  // writes on unmount.
  const pending = useRef<Record<number, number>>({});

  // Seed from the server, but never overwrite a habit the user is mid-editing
  // (its debounced save hasn't landed yet), otherwise the value would visibly
  // jump back and feel like it didn't save.
  useEffect(() => {
    if (!todayProgress) return;
    setValues((prev) => {
      const next: Record<number, number | string> = { ...todayProgress };
      for (const id of Object.keys(pending.current)) {
        next[Number(id)] = prev[Number(id)];
      }
      return next;
    });
  }, [todayProgress]);

  const [showRoulette, setShowRoulette] = useState(false);
  const [rouletteHabit, setRouletteHabit] = useState<Habit | null>(null);

  const updateProgress = useMutation({
    mutationFn: async ({ habitId, value }: { habitId: number; value: number }) => {
      await saveProgress(habitId, value);
    },
    onSuccess: () => invalidateHabitData(),
    onError: (error) => {
      console.error("Error saving today's habit:", error);
      toast({
        variant: "destructive",
        title: "Couldn't save",
        description: "Your change wasn't saved. Check your connection and try again.",
      });
    },
  });

  const habitHasRewards = (habitId: number) =>
    (rewards || []).some((r) => {
      try {
        const chances = JSON.parse(r.habit_chances || "{}");
        return chances[habitId] !== undefined;
      } catch {
        return false;
      }
    });

  const commit = (habit: Habit, value: number) => {
    if (saveTimers.current[habit.id]) clearTimeout(saveTimers.current[habit.id]);
    delete pending.current[habit.id];
    updateProgress.mutate(
      { habitId: habit.id, value },
      {
        // S79: the roulette waits for the save, then asks the server whether
        // today's reward for this habit is still unclaimed (once per day).
        onSuccess: async () => {
          if (value < habit.target_value || !habitHasRewards(habit.id)) return;
          if (await claimDailyReward(user!.id, habit.id, dateStr)) {
            setRouletteHabit(habit);
            setShowRoulette(true);
          }
        },
      },
    );
  };

  // S79: habits whose number the user typed / stepped since the last confirm.
  // For them ✓ (or Enter) confirms the typed value — 5 stays 5, 0 stays 0 —
  // instead of overwriting it with the target.
  const edited = useRef<Set<number>>(new Set());

  const toNumber = (raw: number | string) =>
    raw === "" || typeof raw === "string" ? Number(String(raw).replace(",", ".")) || 0 : raw;

  const handleChange = (habit: Habit, raw: number | string) => {
    setValues((prev) => ({ ...prev, [habit.id]: raw }));
    const numeric = toNumber(raw);
    edited.current.add(habit.id);
    pending.current[habit.id] = numeric;
    if (saveTimers.current[habit.id]) clearTimeout(saveTimers.current[habit.id]);
    saveTimers.current[habit.id] = setTimeout(() => commit(habit, numeric), 700);
  };

  const confirmTyped = (habit: Habit) => {
    edited.current.delete(habit.id);
    commit(habit, toNumber(values[habit.id] ?? 0));
  };

  const markDone = (habit: Habit) => {
    if (edited.current.has(habit.id)) {
      confirmTyped(habit);
      return;
    }
    // Untouched: ✓ fills the target, but never lowers a value already above it.
    const current = toNumber(values[habit.id] ?? 0);
    const next = Math.max(current, habit.target_value);
    setValues((prev) => ({ ...prev, [habit.id]: next }));
    commit(habit, next);
  };

  // Flush any debounced-but-uncommitted edits when the component unmounts (e.g.
  // the user edits a value then immediately switches tab). Writes go straight
  // through saveProgress so they don't depend on the mutation still being
  // mounted; the query cache refreshes on the next visit.
  useEffect(() => {
    const timers = saveTimers.current;
    const pendingRef = pending.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
      Object.entries(pendingRef).forEach(([id, value]) => {
        saveProgressRef.current(Number(id), value).catch((error) =>
          console.error("Error flushing pending habit save:", error)
        );
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only show habits whose goal still exists (mirrors the Habits page filter).
  const visibleHabits = (habits || []).filter((habit) => {
    if (!isActiveHabit(habit)) return false;
    if (!habit.goal_id) return true;
    return goals?.some((goal) => goal.id === habit.goal_id);
  });

  // S86: today's steps. Habits to quit are judged after the day ends, and an
  // N× per week / month habit with its quota met needs nothing more today.
  const steps = visibleHabits.filter((habit) => !isQuitHabit(habit)).map((habit) => {
    const value = toNumber(values[habit.id] ?? 0);
    const freq = habitFrequency(habit);
    const done = value >= habit.target_value;
    const quotaMet =
      freq.kind !== "daily" &&
      periodDoneCount(habit, freq, periodProgress?.[habit.id] || {}, today, { date: dateStr, value }) >= freq.times;
    return { habit, value, done, due: done || !quotaMet };
  }).filter((step) => step.due);
  const nextStep = todayProgress && periodProgress ? steps.find((step) => !step.done) : undefined;

  // The boat sails to the unfinished dream with the most active habits.
  const dreamIdOf = (habit: Habit) => goals?.find((goal) => goal.id === habit.goal_id)?.dream_id;
  const habitCount = (dream: Dream) => visibleHabits.filter((habit) => dreamIdOf(habit) === dream.id).length;
  const heroDream = [...(dreams || [])].sort(
    (a, b) => Number((a.progress || 0) >= 100) - Number((b.progress || 0) >= 100) || habitCount(b) - habitCount(a),
  )[0];

  return (
    <>
    {isLoading || dreamsLoading ? (
      <Skeleton className="-mx-4 -mt-6 h-[260px] rounded-none sm:mx-0 sm:mt-0 sm:rounded-2xl" />
    ) : (
      <VoyageHero dream={heroDream} done={steps.filter((step) => step.done).length} total={steps.length} />
    )}

    {nextStep && (
      <section className="flex items-center gap-3 rounded-2xl bg-navy p-4 text-white shadow-card">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-white/75">Next step</p>
          <h2 className="break-words text-lg font-semibold leading-snug">{nextStep.habit.name}</h2>
          <p className="text-sm text-white/75">
            {nextStep.value > 0
              ? `${nextStep.value} of ${nextStep.habit.target_value} ${nextStep.habit.unit}`
              : `${nextStep.habit.target_value} ${nextStep.habit.unit}`}
          </p>
        </div>
        <Button
          variant="gold"
          className="shrink-0"
          onClick={() => markDone(nextStep.habit)}
          aria-label={`Mark ${nextStep.habit.name} done`}
        >
          <Check className="mr-1.5 h-4 w-4" />
          Done
        </Button>
      </section>
    )}

    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <CircleCheck className="h-5 w-5 text-primary" />
          Today's habits
        </CardTitle>
        <span className="text-sm text-muted-foreground">{format(today, "EEEE, MMM d")}</span>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : visibleHabits.length ? (
          <div className="divide-y">
            {visibleHabits.map((habit) => {
              if (isQuitHabit(habit)) {
                return (
                  <QuitHabitRow
                    key={habit.id}
                    habit={habit}
                    values={periodProgress?.[habit.id] || {}}
                    todayValue={todayProgress?.[habit.id]}
                    hasRewards={habitHasRewards(habit.id)}
                    onReward={() => {
                      setRouletteHabit(habit);
                      setShowRoulette(true);
                    }}
                  />
                );
              }
              const value = values[habit.id] ?? 0;
              const numeric = typeof value === "string" ? Number(value) || 0 : value;
              const done = numeric >= habit.target_value;
              const freq = habitFrequency(habit);
              // Count today's on-screen value, even before its save lands.
              const periodDone =
                freq.kind === "daily"
                  ? null
                  : periodDoneCount(habit, freq, periodProgress?.[habit.id] || {}, today, {
                      date: dateStr,
                      value: numeric,
                    });
              return (
                <div
                  key={habit.id}
                  className="space-y-2 py-3 first:pt-0 last:pb-0 sm:flex sm:items-center sm:gap-6 sm:space-y-0"
                >
                  <div className="min-w-0 sm:flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-baseline gap-2 font-semibold">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: habitColor(habit.color) }} />
                        <span className="min-w-0 break-words">{habit.name}</span>
                      </div>
                      {periodDone !== null && freq.kind !== "daily" && (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={
                            periodDone >= freq.times
                              ? { backgroundColor: habitColor(habit.color), color: "#fff" }
                              : { backgroundColor: `${habitColor(habit.color)}22`, color: habitColor(habit.color) }
                          }
                          title={`Days done this ${freq.kind === "weekly" ? "week" : "month"}`}
                        >
                          {periodDone >= freq.times ? "✓ " : ""}
                          {Math.min(periodDone, freq.times)}/{freq.times} this {freq.kind === "weekly" ? "week" : "month"}
                        </span>
                      )}
                    </div>
                    <div className="pl-[18px] text-xs text-muted-foreground">
                      Target: {habit.target_value} {habit.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:w-72 sm:shrink-0">
                    <NumberStepper
                      value={value}
                      onChange={(v) => handleChange(habit, v)}
                      onEnter={() => confirmTyped(habit)}
                      min={0}
                      className="flex-1"
                      inputClassName="h-9"
                      aria-label={`Today's ${habit.name}`}
                    />
                    <Button
                      size="icon"
                      variant={done ? "gold" : "outline"}
                      className="shrink-0"
                      onClick={() => markDone(habit)}
                      aria-label={`Mark ${habit.name} done`}
                      title="Mark target reached"
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-6 text-center">
            <h3 className="font-medium mb-1">No habits yet</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Add a habit to start tracking it here.
            </p>
            <Link href="/habits">
              <Button>Get Started</Button>
            </Link>
          </div>
        )}
      </CardContent>

      {rouletteHabit && (
        <RewardRoulette
          show={showRoulette}
          onClose={() => {
            setShowRoulette(false);
            setRouletteHabit(null);
          }}
          habit={rouletteHabit}
          rewards={rewards || []}
        />
      )}
    </Card>
    </>
  );
}

/**
 * S80: dashboard row of a habit to quit. A day is judged as a whole, so the
 * row lets you fill in yesterday (default while yesterday is still empty) or
 * today's running count. Empty stays empty — only a typed number, or ✓ on an
 * empty field ("none"), records the day.
 */
function QuitHabitRow({
  habit,
  values,
  todayValue,
  hasRewards,
  onReward,
}: {
  habit: Habit;
  values: Record<string, number>;
  todayValue: number | undefined;
  hasRewards: boolean;
  onReward: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const yesterdayStr = format(subDays(new Date(), 1), "yyyy-MM-dd");
  const logged: Record<string, number | undefined> = {
    [yesterdayStr]: values[yesterdayStr],
    [todayStr]: todayValue ?? values[todayStr],
  };
  const [day, setDay] = useState<string>(logged[yesterdayStr] == null ? yesterdayStr : todayStr);
  const [draft, setDraft] = useState<number | string>("");
  const saved = logged[day];

  // Show the saved number of the chosen day (a logged 0 shows as 0).
  useEffect(() => {
    setDraft(saved ?? "");
  }, [day, saved]);

  const save = useMutation({
    mutationFn: async (value: number) => {
      const { error } = await supabase
        .from("habit_progress")
        .upsert({ habit_id: habit.id, user_id: user!.id, date: day, value }, { onConflict: "habit_id,user_id,date" });
      if (error) throw error;
      if (day === todayStr) await supabase.from("habits").update({ current_value: value }).eq("id", habit.id);
      await recomputeProgress(user!.id);
      return value;
    },
    onSuccess: async (value) => {
      invalidateHabitData();
      // A finished day within the limit earns the reward (once per day).
      if (day < todayStr && dayMet(habit, value) && hasRewards && (await claimDailyReward(user!.id, habit.id, day))) {
        onReward();
      }
    },
    onError: () =>
      toast({
        variant: "destructive",
        title: "Couldn't save",
        description: "Your change wasn't saved. Check your connection and try again.",
      }),
  });

  const commit = () => {
    const n = draft === "" ? 0 : Number(String(draft).replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return;
    setDraft(n);
    save.mutate(n);
  };

  const shown = draft === "" ? undefined : Number(String(draft).replace(",", ".")) || 0;
  const state = quitDayState(habit, draft === "" ? saved : shown);
  const isSaved = saved != null && shown === saved;
  const color = QUIT_COLORS[state];

  return (
    <div
      className="space-y-2 py-3 first:pt-0 last:pb-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-2 font-semibold">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: habitColor(habit.color) }} />
            <span className="min-w-0 break-words">🚭 {habit.name}</span>
          </div>
          <div className="pl-[18px] text-xs text-muted-foreground">Limit: {limitLabel(habit)} a day</div>
        </div>
        <div className="flex shrink-0 gap-1" role="radiogroup" aria-label="Which day">
          {[
            { key: yesterdayStr, label: "Yesterday" },
            { key: todayStr, label: "Today" },
          ].map((d) => {
            const st = quitDayState(habit, logged[d.key]);
            return (
              <button
                key={d.key}
                type="button"
                role="radio"
                aria-checked={day === d.key}
                onClick={() => setDay(d.key)}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                  day === d.key ? "border-foreground/40 bg-background" : "border-transparent opacity-70",
                )}
                style={{ color: QUIT_COLORS[st] }}
                title={st === "ok" ? "Within the limit" : st === "over" ? "Over the limit" : "Not filled in"}
              >
                {st === "ok" ? "✓ " : st === "over" ? "✗ " : ""}
                {d.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="text-xs font-medium" style={{ color }}>
        {state === "empty"
          ? day === yesterdayStr
            ? "How many yesterday? Not filled in yet — counts as not done."
            : "How many so far today?"
          : state === "ok"
            ? day === todayStr
              ? "Within the limit so far"
              : "✓ Within the limit"
            : "✗ Over the limit"}
        {!isSaved && draft !== "" && " · not saved yet"}
      </div>
      <div className="flex items-center gap-2">
        <NumberStepper
          value={draft}
          onChange={setDraft}
          onEnter={commit}
          min={0}
          placeholder="–"
          className="flex-1"
          inputClassName="h-9"
          aria-label={`${habit.name} ${day === todayStr ? "today" : "yesterday"}`}
        />
        <Button
          size="icon"
          variant={isSaved ? "default" : "outline"}
          className="shrink-0"
          style={isSaved ? { backgroundColor: color } : undefined}
          onClick={commit}
          disabled={save.isPending}
          aria-label={`Save ${habit.name}`}
          title="Save (empty = none)"
        >
          <Check className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
