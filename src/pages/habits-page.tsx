import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Habit, Goal, Reward, isActiveHabit } from "@shared/schema";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { Archive, ArchiveRestore, BarChart3, ChevronRight, Flame, Trash2, TrendingUp } from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import { HabitForm } from "@/components/habits/habit-form";
import { NumberStepper } from "@/components/ui/number-stepper";
import { RewardRoulette } from "@/components/habits/reward-roulette";
import { HabitStatsDialog } from "@/components/habits/habit-stats";
import { recomputeProgress } from "@/lib/progress";
import { applySnowballGrowth } from "@/lib/snowball";
import { computeStreak } from "@/lib/streaks";
import { frequencyLabel, habitFrequency, periodDoneCount } from "@/lib/frequency";
import { StrengthChip } from "@/components/habits/habit-strength";
import { WeeklyRewardsDialog } from "@/components/habits/weekly-rewards-dialog";
import { FREE_LIMITS, usePlan } from "@/hooks/use-plan";
import { ToastAction } from "@/components/ui/toast";
import { parseHabitChances, weeklyChanceKey } from "@/lib/habit-chances";
import { cancelHabitReminder, syncHabitReminders } from "@/lib/local-notifications";
import { claimDailyReward, invalidateHabitData } from "@/lib/habit-sync";
import { cn } from "@/lib/utils";
import { dayMet, isQuitHabit, limitLabel, QUIT_COLORS, quitDayState } from "@/lib/habit-direction";

type ProgressMap = Record<number, Record<string, number>>;

// One fixed height for both halves of the History table (names/target on the
// left, dates on the right), so the rows always line up — whatever wraps.
const ROW_HEIGHT = "h-14 overflow-hidden";

function HabitsPage() {
  const { user } = useAuth();
  const { isPro, openPaywall } = usePlan();
  const [habitToEdit, setHabitToEdit] = useState<Habit | null>(null);
  const [selectedHabit, setSelectedHabit] = useState<Habit | null>(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [editProgressDialogOpen, setEditProgressDialogOpen] = useState(false);
  const [progressMap, setProgressMap] = useState<ProgressMap>({});

  const { data: habits, isLoading } = useQuery({
    queryKey: ["habits", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("habits").select("*").eq("user_id", user!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Habit[];
    },
    enabled: !!user,
  });

  // Lazily apply due snowball increases whenever habits load. A successful
  // write invalidates the query; the refetched habits have nothing due, so
  // this cannot loop.
  useEffect(() => {
    if (!habits || habits.length === 0) return;
    applySnowballGrowth(habits)
      .then((changed) => {
        if (changed) queryClient.invalidateQueries({ queryKey: ["habits"] });
      })
      .catch((error) => console.error("Error applying snowball growth:", error));
  }, [habits]);

  // Native app only: keep the on-device daily reminders in sync with the
  // habits that want one (covers reinstall and edits from other devices).
  useEffect(() => {
    if (habits) syncHabitReminders(habits, { weeklyReview: isPro });
  }, [habits, isPro]);

  useEffect(() => {
    if (!habits || habits.length === 0) return;
    const loadProgress = async () => {
      try {
        const { data, error } = await supabase
          .from("habit_progress")
          .select("habit_id, date, value")
          .in("habit_id", habits.map(h => h.id));
        if (error) throw error;
        const newProgressMap: ProgressMap = {};
        data?.forEach(p => {
          if (!newProgressMap[p.habit_id]) newProgressMap[p.habit_id] = {};
          newProgressMap[p.habit_id][p.date] = p.value;
        });
        setProgressMap(newProgressMap);
      } catch (error) {
        console.error("Error loading habit progress:", error);
      }
    };
    loadProgress();
  }, [habits]);

  const [showRewardRoulette, setShowRewardRoulette] = useState(false);
  const [selectedHabitForReward, setSelectedHabitForReward] = useState<Habit | null>(null);
  const [noRewardAlertHabit, setNoRewardAlertHabit] = useState<number | null>(null);
  const [hiddenAlerts, setHiddenAlerts] = useState<number[]>([]);
  const [numberOfDays, setNumberOfDays] = useState(30);
  const [statsOpen, setStatsOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  // S56: weekly roulette (shown right away, or queued behind the daily one)
  // and the weekly-rewards editor.
  const [weeklyRouletteHabit, setWeeklyRouletteHabit] = useState<Habit | null>(null);
  const [pendingWeeklyHabit, setPendingWeeklyHabit] = useState<Habit | null>(null);
  const [weeklyEditorHabit, setWeeklyEditorHabit] = useState<Habit | null>(null);
  const { toast } = useToast();

  const daysToShow = Array.from({ length: numberOfDays }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - i);
    return date;
  }).sort((a, b) => b.getTime() - a.getTime());

  const { data: goals } = useQuery({
    queryKey: ["goals", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("goals").select("*").eq("user_id", user!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Goal[];
    },
    enabled: !!user,
  });

  const { data: rewards } = useQuery({
    queryKey: ["rewards", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("rewards").select("*").eq("user_id", user!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Reward[];
    },
    enabled: !!user,
  });

  const deleteHabit = useMutation({
    mutationFn: async (habitId: number) => {
      const { error } = await supabase.from("habits").delete().eq("id", habitId);
      if (error) throw error;
    },
    onSuccess: (_, habitId) => {
      // The native alarm re-arms itself daily — it must be cancelled here,
      // or a deleted habit keeps reminding (owner report 2026-12-29).
      cancelHabitReminder(habitId);
      queryClient.invalidateQueries({ queryKey: ["habits"] });
      setHabitToEdit(null);
    },
  });

  // S51: archive = hide but keep history; restore clears the flag again.
  const setArchived = useMutation({
    mutationFn: async ({ habitId, archived }: { habitId: number; archived: boolean }) => {
      const { error } = await supabase
        .from("habits")
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq("id", habitId);
      if (error) throw error;
    },
    onSuccess: (_, { habitId, archived }) => {
      if (archived) cancelHabitReminder(habitId);
      queryClient.invalidateQueries({ queryKey: ["habits"] });
      setHabitToEdit(null);
      toast({ title: archived ? "Habit archived" : "Habit restored" });
    },
    onError: (error: Error) => {
      // The column only exists after supabase/sql/S51_habit_archive.sql ran.
      const missingColumn = /archived_at/.test(error.message);
      toast({
        title: "Archive failed",
        description: missingColumn
          ? "The database is not ready for the archive yet (run S51_habit_archive.sql)."
          : error.message,
        variant: "destructive",
      });
    },
  });

  const updateProgress = useMutation({
    mutationFn: async ({ habitId, value, date }: { habitId: number; value: number; date: string }) => {
      setProgressMap(prev => ({
        ...prev,
        [habitId]: { ...(prev[habitId] || {}), [date]: value }
      }));

      const { error } = await supabase
        .from("habit_progress")
        .upsert(
          { habit_id: habitId, user_id: user!.id, date, value },
          { onConflict: "habit_id,user_id,date" }
        );
      if (error) throw error;

      await supabase.from("habits").update({ current_value: value }).eq("id", habitId);

      await recomputeProgress(user!.id);
    },
    // S79: also refresh the dashboard's today/period queries so a value set
    // here (e.g. back to 0) shows there immediately.
    onSuccess: () => invalidateHabitData(),
  });

  // S80: "not filled in" is not the same as 0 (it matters for quit habits),
  // so a day's entry can be removed again.
  const clearProgress = useMutation({
    mutationFn: async ({ habitId, date }: { habitId: number; date: string }) => {
      setProgressMap(prev => {
        const days = { ...(prev[habitId] || {}) };
        delete days[date];
        return { ...prev, [habitId]: days };
      });
      const { error } = await supabase
        .from("habit_progress")
        .delete()
        .eq("habit_id", habitId)
        .eq("user_id", user!.id)
        .eq("date", date);
      if (error) throw error;
      await recomputeProgress(user!.id);
    },
    onSuccess: () => invalidateHabitData(),
    onError: (error: Error) => {
      toast({ variant: "destructive", title: "Couldn't clear the day", description: error.message });
    },
  });

  const [lastUpdate, setLastUpdate] = useState<{
    habitId: number;
    value: number;
    date: string;
    timeout: NodeJS.Timeout | null;
  } | null>(null);

  const handleHabitProgress = async (habitId: number, value: number, date: string, target?: number) => {
    const habit = habits?.find(h => h.id === habitId);
    if (!habit) return;

    if (lastUpdate && lastUpdate.habitId === habitId && lastUpdate.date === date && lastUpdate.timeout) {
      clearTimeout(lastUpdate.timeout);
    }

    // S55/S56: the moment a N× per week/month habit reaches its quota —
    // celebrate; a weekly one also spins the weekly roulette (after the daily
    // one) or offers to set weekly rewards up.
    const freq = habitFrequency(habit);
    let periodJustCompleted = false;
    if (freq.kind !== "daily") {
      const values = progressMap[habitId] || {};
      const day = new Date(date + "T00:00:00");
      const before = periodDoneCount(habit, freq, values, day);
      const after = periodDoneCount(habit, freq, values, day, { date, value });
      periodJustCompleted = before < freq.times && after >= freq.times;
    }
    const weekJustCompleted = periodJustCompleted && freq.kind === "weekly";
    const weeklyRewards = (rewards || []).filter(
      (r) => parseHabitChances(r.habit_chances)[weeklyChanceKey(habitId)] !== undefined,
    );
    if (periodJustCompleted && freq.kind !== "daily") {
      const period = freq.kind === "weekly" ? "week" : "month";
      toast({
        title: `${freq.kind === "weekly" ? "Week" : "Month"} complete! 🎉`,
        description: `${habit.name}: ${freq.times}× this ${period} — the whole ${period} is filled in.`,
        action:
          weeklyRewards.length === 0 ? (
            <ToastAction altText="Add a weekly reward" onClick={() => setWeeklyEditorHabit(habit)}>
              Add weekly reward
            </ToastAction>
          ) : undefined,
      });
    }
    const spinWeekly = weekJustCompleted && weeklyRewards.length > 0;

    const saved = updateProgress
      .mutateAsync({ habitId, value, date })
      .then(() => true)
      .catch((error) => {
        console.error("Error saving habit progress:", error);
        return false;
      });

    // The dialog passes the habit's target as the win threshold; for
    // sub-exercise habits the value is the summed quantity across units (owner
    // #2), which is measured against the same target_value.
    const threshold = target ?? habit.target_value;
    // S80: a quit habit earns its reward for a finished day within the limit
    // (yesterday or earlier) — today could still go over.
    const reached = isQuitHabit(habit)
      ? dayMet(habit, value) && date < format(new Date(), "yyyy-MM-dd")
      : threshold > 0 && value >= threshold;

    const timeout = setTimeout(async () => {
      // S79: one daily reward per habit and day — ask the server after the
      // save has landed (the claim flips a flag on that day's progress row).
      const eligible =
        reached &&
        (await saved) &&
        (rewards || []).some((r) => parseHabitChances(r.habit_chances)[habitId] !== undefined) &&
        (await claimDailyReward(user!.id, habitId, date));
      if (eligible) {
        setSelectedHabitForReward(habit);
        setShowRewardRoulette(true);
        // The weekly roulette follows once the daily one is closed.
        if (spinWeekly) setPendingWeeklyHabit(habit);
        return;
      }
      if (spinWeekly) setWeeklyRouletteHabit(habit);
    }, 800);

    setLastUpdate({ habitId, value, date, timeout });
  };

  useEffect(() => {
    const saved = localStorage.getItem('hiddenRewardAlerts');
    if (saved) {
      try {
        setHiddenAlerts(JSON.parse(saved));
      } catch {
        setHiddenAlerts([]);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('hiddenRewardAlerts', JSON.stringify(hiddenAlerts));
  }, [hiddenAlerts]);

  if (isLoading) {
    return <div>Loading...</div>;
  }

  // Habits shown in the table: active, and their goal (if any) still exists.
  const tableHabits = (habits || []).filter((habit) => {
    if (!isActiveHabit(habit)) return false;
    if (!habit.goal_id) return true;
    return goals?.some((goal) => goal.id === habit.goal_id);
  });
  const archivedHabits = (habits || []).filter((habit) => !isActiveHabit(habit));

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2">Habits</h1>
          <p className="text-muted-foreground">
            Build daily habits that lead to your goals
          </p>
        </div>

        <HabitForm
          goals={goals || []}
          rewards={rewards || []}
          habit={habitToEdit}
          onSuccess={() => {
            setHabitToEdit(null);
          }}
          onClose={() => setHabitToEdit(null)}
          onDelete={habitToEdit ? () => deleteHabit.mutate(habitToEdit.id) : undefined}
          onArchive={habitToEdit ? () => setArchived.mutate({ habitId: habitToEdit.id, archived: true }) : undefined}
          onWeeklyRewards={habitToEdit ? () => setWeeklyEditorHabit(habitToEdit) : undefined}
          activeHabitCount={(habits || []).filter(isActiveHabit).length}
        />
      </div>

      <Card className="overflow-hidden -mx-6 rounded-none border-x-0 sm:mx-0 sm:rounded-lg sm:border-x">
        <CardContent className="p-0 sm:p-6">
          <div className="flex items-center justify-between mb-4 px-3 pt-4 sm:px-0 sm:pt-0">
            <h2 className="text-lg font-semibold">History</h2>
          </div>

          <div className="relative">
            {/* Horizontally scrollable grid */}
            <div className="flex overflow-x-auto">
              {/* Habit + Target columns — scroll together with the date grid,
                  so the whole table moves sideways as one (owner request). */}
              <div className="flex-shrink-0 border-r bg-card">
                {/* Header row */}
                <div className="flex border-b">
                  <div className="w-44 sm:w-56 px-2 sm:px-3 py-3 text-sm font-medium text-muted-foreground">Habit</div>
                  <div className="w-14 sm:w-20 px-2 py-3 text-sm font-medium text-muted-foreground text-center">Target</div>
                </div>
                {/* Data rows */}
                {tableHabits.map((habit) => {
                  const streak = computeStreak(habit, progressMap[habit.id] || {});
                  return (
                  <div
                    key={habit.id}
                    className={cn("flex border-b", ROW_HEIGHT)}
                    style={{
                      backgroundColor: `${habit.color}10`,
                      borderLeft: `4px solid ${habit.color}`
                    }}
                  >
                    <div className="w-44 sm:w-56 px-2 sm:px-3 flex items-center gap-1 min-w-0">
                      <Button
                        variant="link"
                        className="h-auto p-0 text-left min-w-0"
                        style={{ color: habit.name ? habit.color : undefined }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setHabitToEdit(habit);
                        }}
                      >
                        {habit.name ? (
                          <div className="font-bold text-sm leading-tight truncate">{habit.name}</div>
                        ) : (
                          <div className="text-sm italic leading-tight truncate text-muted-foreground">
                            (bez názvu – klikni pro úpravu)
                          </div>
                        )}
                      </Button>
                      <StrengthChip habit={habit} values={progressMap[habit.id] || {}} />
                      {habitFrequency(habit).kind === "daily" && streak > 0 ? (
                        <span
                          title={`Streak: ${streak} day${streak === 1 ? "" : "s"} in a row`}
                          aria-label={`Streak ${streak} days`}
                          className="flex-shrink-0 flex items-center gap-0.5 text-orange-500"
                        >
                          <Flame className="h-3.5 w-3.5" />
                          <span className="text-[10px] font-semibold leading-none">{streak}</span>
                        </span>
                      ) : null}
                    </div>
                    {/* Target: just the number (+ arrow for snowball) — unit and
                        frequency stay out so the cell never wraps (owner). */}
                    <div
                      className="w-14 sm:w-20 px-1 flex items-center justify-center cursor-pointer hover:bg-black/5"
                      style={{ color: habit.color }}
                      title={
                        isQuitHabit(habit)
                          ? `Limit ${limitLabel(habit)} a day — klikni pro úpravu návyku`
                          : `${habit.target_value} ${habit.unit || ""} · ${frequencyLabel(habitFrequency(habit))} — klikni pro úpravu návyku`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        setHabitToEdit(habit);
                      }}
                    >
                      <span className="text-base font-bold leading-none flex items-center gap-0.5 whitespace-nowrap">
                        {isQuitHabit(habit) && <span className="text-xs font-semibold">≤</span>}
                        {habit.target_value}
                        {habit.habit_type === "snowball" && (
                          <TrendingUp
                            className="h-3 w-3"
                            aria-label="Snowball habit"
                          />
                        )}
                      </span>
                    </div>
                  </div>
                );
                })}
              </div>

              {/* Scrollable right: Date columns */}
              <div className="flex-shrink-0">
                {/* Header row */}
                <div className="flex border-b">
                  {daysToShow.map((date, i) => (
                    <div key={i} className="w-14 sm:w-16 flex-shrink-0 px-1 py-3 text-center text-sm font-medium text-muted-foreground">
                      {format(date, "d.M")}
                    </div>
                  ))}
                </div>
                {/* Data rows */}
                {tableHabits.map((habit) => (
                  <div
                    key={habit.id}
                    className={cn("flex border-b", ROW_HEIGHT)}
                    style={{ backgroundColor: `${habit.color}10` }}
                  >
                    {daysToShow.map((date, i) => {
                      const dateStr = format(date, "yyyy-MM-dd");
                      const raw = progressMap[habit.id]?.[dateStr];
                      const value = raw || 0;
                      const openDialog = () => {
                        setSelectedHabit(habit);
                        setSelectedDate(date);
                        setEditProgressDialogOpen(true);
                      };

                      // S80 quit habit: green = within the limit, red = over
                      // it, "–" = not filled in (counts as not done).
                      if (isQuitHabit(habit)) {
                        const state = quitDayState(habit, raw);
                        const color = QUIT_COLORS[state];
                        return (
                          <div
                            key={i}
                            className="w-14 sm:w-16 flex-shrink-0 px-1 flex items-center justify-center cursor-pointer transition-all hover:scale-110"
                            onClick={openDialog}
                          >
                            <div
                              className="flex w-full flex-col items-center rounded-md py-0.5"
                              style={state === "empty" ? undefined : { backgroundColor: `${color}26` }}
                              title={
                                state === "ok"
                                  ? "Within the limit"
                                  : state === "over"
                                    ? "Over the limit"
                                    : "Not filled in — counts as not done"
                              }
                            >
                              <div className="text-base font-medium" style={{ color }}>
                                {state === "empty" ? "–" : raw}
                              </div>
                              <div className="max-w-full truncate text-xs text-gray-500">
                                {state === "empty" ? " " : habit.unit}
                              </div>
                            </div>
                          </div>
                        );
                      }
                      const isTargetMet = value >= habit.target_value;
                      // S55: N× per week/month — a done day is half-coloured
                      // until the period's quota is met, then it all turns full.
                      const freq = habitFrequency(habit);
                      const weekPending =
                        freq.kind !== "daily" &&
                        isTargetMet &&
                        periodDoneCount(habit, freq, progressMap[habit.id] || {}, date) < freq.times;

                      return (
                        <div
                          key={i}
                          className="w-14 sm:w-16 flex-shrink-0 px-1 flex items-center justify-center cursor-pointer transition-all hover:scale-110"
                          onClick={openDialog}
                        >
                          <div
                            className="flex w-full flex-col items-center rounded-md py-0.5"
                            style={
                              isTargetMet && value > 0
                                ? { backgroundColor: `${habit.color}${weekPending ? "1a" : "33"}` }
                                : undefined
                            }
                            title={weekPending ? `Done — finish the ${freq.kind === "monthly" ? "month" : "week"} to fill it in` : undefined}
                          >
                            <div
                              className="text-base font-medium"
                              style={{
                                opacity: weekPending ? 0.5 : 1,
                                color: value === 0
                                  ? "#9CA3AF"
                                  : isTargetMet
                                    ? habit.color
                                    : "#4B5563"
                              }}
                            >
                              {value}
                            </div>
                            <div className="max-w-full truncate text-xs text-gray-500">
                              {habit.unit}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 mt-4 px-4 pb-4 sm:px-0 sm:pb-0">
            {archivedHabits.length > 0 && (
              <Button variant="outline" onClick={() => setArchiveOpen(true)}>
                <Archive className="h-4 w-4 mr-2" />
                Archive ({archivedHabits.length})
              </Button>
            )}
            <Button variant="outline" onClick={() => setStatsOpen(true)}>
              <BarChart3 className="h-4 w-4 mr-2" />
              Stats
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                // S58: Free shows the last 3 months; more history is Pro.
                if (!isPro && numberOfDays + 30 > FREE_LIMITS.historyDays) {
                  openPaywall("history");
                  return;
                }
                setNumberOfDays(prev => prev + 30);
              }}
            >
              <ChevronRight className="h-4 w-4 mr-2" />
              Load more history
            </Button>
          </div>
        </CardContent>
      </Card>

      <NoRewardAlert
        isOpen={noRewardAlertHabit !== null}
        onClose={(dontShowAgain) => {
          if (dontShowAgain && noRewardAlertHabit) {
            setHiddenAlerts(prev => [...prev, noRewardAlertHabit]);
          }
          setNoRewardAlertHabit(null);
        }}
        habitId={noRewardAlertHabit || 0}
      />

      {selectedHabitForReward && (
        <RewardRoulette
          show={showRewardRoulette}
          onClose={() => {
            setShowRewardRoulette(false);
            setSelectedHabitForReward(null);
            if (pendingWeeklyHabit) {
              setWeeklyRouletteHabit(pendingWeeklyHabit);
              setPendingWeeklyHabit(null);
            }
          }}
          habit={selectedHabitForReward}
          rewards={rewards || []}
        />
      )}

      {weeklyRouletteHabit && (
        <RewardRoulette
          show
          onClose={() => setWeeklyRouletteHabit(null)}
          habit={weeklyRouletteHabit}
          rewards={rewards || []}
          chanceKey={weeklyChanceKey(weeklyRouletteHabit.id)}
        />
      )}

      {weeklyEditorHabit && (
        <WeeklyRewardsDialog
          open
          onOpenChange={(open) => !open && setWeeklyEditorHabit(null)}
          habit={weeklyEditorHabit}
          rewards={rewards || []}
        />
      )}

      <HabitStatsDialog open={statsOpen} onOpenChange={setStatsOpen} habits={habits || []} />

      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archived habits</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Archived habits are hidden from your list, dashboard and reminders. Their history stays
            in your stats — restore one any time.
          </p>
          {archivedHabits.length === 0 ? (
            <p className="text-sm text-muted-foreground">The archive is empty.</p>
          ) : (
            <ul className="space-y-2">
              {archivedHabits.map((habit) => (
                <li
                  key={habit.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border p-3"
                  style={{ borderLeft: `4px solid ${habit.color}` }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{habit.name || "(untitled)"}</div>
                    <div className="text-xs text-muted-foreground">
                      {habit.target_value} {habit.unit}
                      {habit.archived_at && ` · archived ${format(new Date(habit.archived_at), "d MMM yyyy")}`}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setArchived.mutate({ habitId: habit.id, archived: false })}
                  >
                    <ArchiveRestore className="h-4 w-4 mr-1" />
                    Restore
                  </Button>
                  <ConfirmDelete
                    title={`Delete “${habit.name}” forever?`}
                    description={"Its whole history goes too. This can't be undone."}
                    onConfirm={() => deleteHabit.mutate(habit.id)}
                  >
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      aria-label={`Delete ${habit.name} forever`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </ConfirmDelete>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {selectedHabit && (
        <EditProgressDialog
          isOpen={editProgressDialogOpen}
          onClose={() => setEditProgressDialogOpen(false)}
          habit={selectedHabit}
          date={selectedDate}
          initialValue={progressMap[selectedHabit.id]?.[format(selectedDate, "yyyy-MM-dd")]}
          onSave={(value, target) => {
            const dateStr = format(selectedDate, "yyyy-MM-dd");
            handleHabitProgress(selectedHabit.id, value, dateStr, target);
            setEditProgressDialogOpen(false);
          }}
          onClear={() => {
            clearProgress.mutate({ habitId: selectedHabit.id, date: format(selectedDate, "yyyy-MM-dd") });
            setEditProgressDialogOpen(false);
          }}
        />
      )}
    </div>
  );
}

function EditProgressDialog({
  isOpen,
  onClose,
  habit,
  date,
  initialValue,
  onSave,
  onClear,
}: {
  isOpen: boolean;
  onClose: () => void;
  habit: Habit;
  date: Date;
  /** The day's entry; undefined = not filled in. */
  initialValue: number | undefined;
  onSave: (value: number, target?: number) => void;
  onClear: () => void;
}) {
  const quit = isQuitHabit(habit);
  // A quit habit shows a logged 0 as 0 (it's a win, not an empty field).
  const initial = (v: number | undefined) => (v != null && (v > 0 || quit) ? v : "");
  const [value, setValue] = useState<number | string>(initial(initialValue));

  useEffect(() => {
    setValue(initial(initialValue));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialValue, isOpen]);

  const handleSave = () => {
    // S80: an empty quit-habit field means "not filled in", never 0.
    if (quit && (value === "" || value == null)) {
      if (initialValue != null) onClear();
      else onClose();
      return;
    }
    onSave(typeof value === "string" ? Number(String(value).replace(",", ".")) || 0 : value, habit.target_value);
  };
  const numeric = value === "" ? undefined : Number(String(value).replace(",", "."));
  const quitState = quit ? quitDayState(habit, numeric) : null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* Don't auto-focus a field on open: on mobile that pops the keyboard up
          by default and the reflow makes the +/- steppers jump under the
          finger (owner report #7/#16). The user taps a field when ready. */}
      <DialogContent onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Update {habit.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              {format(date, "EEEE, MMMM d, yyyy")}
            </span>
            <span className="text-sm text-muted-foreground">
              {quit ? `Limit: ${limitLabel(habit)}` : `Target: ${habit.target_value} ${habit.unit}`}
            </span>
          </div>

          {quit && (
            <p className="text-sm font-medium" style={{ color: QUIT_COLORS[quitState!] }}>
              {quitState === "ok"
                ? "✓ Within the limit"
                : quitState === "over"
                  ? "✗ Over the limit"
                  : "How many for the whole day? Enter 0 if none."}
            </p>
          )}

          {habit.habit_type === "snowball" && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <TrendingUp className="h-3 w-3" />
              Snowball: ±{habit.step_value ?? 0} every {habit.interval_days ?? 0} days
            </p>
          )}

          {/* Simple single-value habit: +/- stepper (same as the dashboard). */}
          <div className="flex items-center gap-2">
            <NumberStepper
              min={0}
              value={value}
              onChange={setValue}
              placeholder={quit ? "–" : undefined}
              className="flex-1"
              inputClassName="h-12 text-xl"
              buttonClassName="h-12 w-12"
              aria-label={`${habit.name} value`}
            />
            <span className="text-lg">{habit.unit}</span>
          </div>

          <div className="flex justify-end space-x-2 pt-4">
            {initialValue != null && (
              <Button variant="ghost" className="mr-auto text-muted-foreground" onClick={onClear}>
                Clear day
              </Button>
            )}
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              style={{ backgroundColor: habit.color }}
              className="text-white"
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default HabitsPage;

function NoRewardAlert({
  isOpen,
  onClose,
  habitId,
}: {
  isOpen: boolean;
  onClose: (dontShowAgain: boolean) => void;
  habitId: number;
}) {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={() => onClose(dontShowAgain)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>No Rewards Assigned</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p>You can create and assign a reward for this habit to make it more motivating!</p>
          <div className="flex items-center space-x-2">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
            />
            <span>I don't want any reward for this habit</span>
          </div>
          <Button className="w-full" onClick={() => onClose(dontShowAgain)}>
            Ok
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
