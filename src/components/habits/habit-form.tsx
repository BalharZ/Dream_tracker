import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { Habit, Goal, Reward } from "@shared/schema";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { Input } from "@/components/ui/input";
import { NumberStepper } from "@/components/ui/number-stepper";
import { usePlan } from "@/hooks/use-plan";
import { formatFrequency, MAX_TIMES_PER_MONTH, MAX_TIMES_PER_WEEK, parseFrequency } from "@/lib/frequency";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Archive, Bell, Edit, Gift, Loader2, PlusCircle, X, Image as ImageIcon } from "lucide-react";
import { ImageGallery } from "@/components/images/image-gallery";
import { conversionFactor, isTimeUnit, sameTimeUnit, timeAltUnit } from "@/lib/units";
import { getChance, getQuantity, makeChanceEntry, parseHabitChances } from "@/lib/habit-chances";
import { adjustSnowballNow } from "@/lib/snowball";
import { InfoTip } from "@/components/ui/info-tip";
import { HabitDirectionPicker, HabitTypePicker } from "@/components/habits/habit-type-picker";
import {
  isNativeApp,
  ensureNotificationPermission,
  ensureExactAlarmPermission,
  scheduleHabitReminder,
  cancelHabitReminder,
} from "@/lib/local-notifications";

export function HabitForm({
  goals,
  rewards,
  habit,
  onSuccess,
  onDelete,
  onArchive,
  onWeeklyRewards,
  activeHabitCount = 0,
  onClose,
}: {
  goals: Goal[];
  rewards: Reward[];
  habit: Habit | null;
  onSuccess: () => void;
  onDelete?: () => void;
  // S51: hide the habit but keep its history (restorable from the archive).
  onArchive?: () => void;
  // S56: open the weekly-rewards editor (only for saved N× per week habits).
  onWeeklyRewards?: () => void;
  // S57: active habits right now, for the Free plan limit on "Add Habit".
  activeHabitCount?: number;
  // Called whenever the dialog closes without saving, so the parent can clear
  // its "editing" state (otherwise the Add Habit button stays stuck on "Edit").
  onClose?: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { allowCreate } = usePlan();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showRewardSelector, setShowRewardSelector] = useState(false);
  const [noRewards, setNoRewards] = useState(false);
  const [selectedRewards, setSelectedRewards] = useState<number[]>([]);
  const [rewardChances, setRewardChances] = useState<Record<number, number>>({});
  // How many pieces of the reward one win grants ("" while the field is being
  // cleared/typed; coerced to >= 1 on save).
  const [rewardQuantities, setRewardQuantities] = useState<Record<number, number | "">>({});
  const [showCreateReward, setShowCreateReward] = useState(false);
  const [newRewardName, setNewRewardName] = useState("");
  const [newRewardImage, setNewRewardImage] = useState("");
  const [rewardGalleryOpen, setRewardGalleryOpen] = useState(false);
  // Distribute ~50% across the selected rewards (evenly) and leave ~50% for
  // the "no reward" outcome. Re-runs whenever rewards are added/removed.
  const distributeChances = (ids: number[]): Record<number, number> => {
    const result: Record<number, number> = {};
    if (ids.length === 0) return result;
    const share = Math.floor(50 / ids.length);
    const remainder = 50 - share * ids.length;
    ids.forEach((id, i) => {
      result[id] = share + (i < remainder ? 1 : 0);
    });
    return result;
  };

  const colorPresets = [
    "#4299E1", "#48BB78", "#F56565", "#ED8936", "#D69E2E",
    "#805AD5", "#D53F8C", "#667EEA", "#000000",
  ];

  const form = useForm({
    defaultValues: {
      name: habit?.name || "",
      unit: habit?.unit || "",
      goal_id: habit?.goal_id ?? undefined as number | undefined,
      frequency: habit?.frequency || "daily",
      color: habit?.color || "#4299E1",
      target_value: habit?.target_value || 0,
      image: habit?.image || null as string | null,
      positive_motivation: habit?.positive_motivation || null as string | null,
      negative_motivation: habit?.negative_motivation || null as string | null,
      habit_type: habit?.habit_type || "standard",
      direction: (habit?.direction === "quit" ? "quit" : "build") as "build" | "quit",
      base_target: (habit?.base_target ?? 0) as number | string,
      step_value: (habit?.step_value ?? 1) as number | string,
      interval_days: (habit?.interval_days ?? 21) as number | string,
      escalation_days: (habit?.escalation_days ?? 0) as number | string,
      notify: habit?.notify || false,
      // DB `time` is "HH:MM:SS"; <input type="time"> wants "HH:MM".
      notify_time: habit?.notify_time?.slice(0, 5) || "08:00",
    },
  });
  // S80: "break a habit" — the target is a daily limit.
  const quitMode = form.watch("direction") === "quit";

  useEffect(() => {
    if (habit) {
      form.reset({
        name: habit.name,
        unit: habit.unit,
        goal_id: habit.goal_id ?? undefined,
        frequency: habit.frequency,
        color: habit.color,
        target_value: habit.target_value,
        image: habit.image,
        positive_motivation: habit.positive_motivation,
        negative_motivation: habit.negative_motivation,
        habit_type: habit.habit_type || "standard",
        direction: habit.direction === "quit" ? "quit" : "build",
        base_target: habit.base_target ?? 0,
        step_value: habit.step_value ?? 1,
        interval_days: habit.interval_days ?? 21,
        escalation_days: habit.escalation_days ?? 0,
        notify: habit.notify || false,
        notify_time: habit.notify_time?.slice(0, 5) || "08:00",
      });

      setDialogOpen(true);

      const habitRewards = rewards.filter(
        r => parseHabitChances(r.habit_chances)[habit.id] !== undefined
      );

      setNoRewards(habitRewards.length === 0);
      setSelectedRewards(habitRewards.map(r => r.id));

      const chances: Record<number, number> = {};
      const quantities: Record<number, number> = {};
      habitRewards.forEach(r => {
        const entry = parseHabitChances(r.habit_chances)[habit.id];
        chances[r.id] = getChance(entry) || 50;
        quantities[r.id] = getQuantity(entry);
      });
      setRewardChances(chances);
      setRewardQuantities(quantities);
    } else {
      form.reset({
        name: "",
        unit: "",
        goal_id: undefined,
        frequency: "daily",
        color: "#4299E1",
        target_value: 0,
        image: null,
        positive_motivation: null,
        negative_motivation: null,
        habit_type: "standard",
        direction: "build",
        base_target: 0,
        step_value: 1,
        interval_days: 21,
        escalation_days: 0,
        notify: false,
        notify_time: "08:00",
      });
      setNoRewards(false);
      setSelectedRewards([]);
      setRewardChances({});
      setRewardQuantities({});
    }
  }, [habit, rewards]);

  const createHabit = useMutation({
    mutationFn: async (values: any) => {
      let newHabit: Habit;

      const isSnow = values.habit_type === "snowball";
      const wasSnow = habit?.habit_type === "snowball";
      const todayStr = format(new Date(), "yyyy-MM-dd");
      const escDays = values.escalation_days > 0 ? values.escalation_days : null;
      // Reminder: when the time or the toggle changes, clear the daily dedup
      // so a time later today still fires.
      const notifyTime = values.notify ? values.notify_time || "08:00" : null;
      const notifyChanged =
        !habit ||
        !!habit.notify !== !!values.notify ||
        (habit.notify_time?.slice(0, 5) ?? null) !== notifyTime;
      // S80: quit habits are judged per whole day → always daily. The
      // direction column is only sent once it matters (quit) or exists
      // (loaded habit has it), so build habits save before the S80 SQL.
      const isQuit = values.direction === "quit";
      const basePayload = {
        name: values.name,
        unit: values.unit,
        goal_id: values.goal_id || null,
        frequency: isQuit ? "daily" : values.frequency,
        ...(isQuit || (habit && "direction" in habit) ? { direction: isQuit ? "quit" : "build" } : {}),
        color: values.color,
        image: values.image,
        positive_motivation: values.positive_motivation,
        negative_motivation: values.negative_motivation,
        habit_type: isSnow ? "snowball" : "standard",
        base_target: isSnow ? values.base_target : null,
        step_value: isSnow ? values.step_value : null,
        interval_days: isSnow ? values.interval_days : null,
        escalation_days: escDays,
        notify: !!values.notify,
        notify_time: notifyTime,
        ...(notifyChanged ? { last_notified_date: null } : {}),
      };

      const escalationAnchor = !escDays
        ? null
        : !habit || !habit.escalation_days
          ? todayStr // (re)enabled now → start the interval today
          : habit.last_escalation_at;

      if (habit) {
        const { data, error } = await supabase
          .from("habits")
          .update({
            ...basePayload,
            // An existing snowball habit keeps its grown target; switching a
            // standard habit to snowball (re)starts at the base target.
            target_value: isSnow
              ? wasSnow
                ? habit.target_value
                : values.base_target
              : values.target_value,
            last_increase_at: isSnow ? (wasSnow ? habit.last_increase_at : todayStr) : null,
            last_escalation_at: escalationAnchor,
          })
          .eq("id", habit.id)
          .select()
          .single();
        if (error) throw error;
        newHabit = data as Habit;
      } else {
        const { data, error } = await supabase
          .from("habits")
          .insert({
            ...basePayload,
            target_value: isSnow ? values.base_target : values.target_value,
            last_increase_at: isSnow ? todayStr : null,
            last_escalation_at: escalationAnchor,
            user_id: user!.id,
          })
          .select()
          .single();
        if (error) throw error;
        newHabit = data as Habit;
      }

      if (!noRewards && selectedRewards.length > 0) {
        for (const rewardId of selectedRewards) {
          const reward = rewards.find(r => r.id === rewardId);
          if (!reward) continue;

          try {
            const currentChances = parseHabitChances(reward.habit_chances);
            const quantity = Math.max(1, Math.round(Number(rewardQuantities[rewardId])) || 1);
            const updatedChances = {
              ...currentChances,
              [newHabit.id]: makeChanceEntry(rewardChances[rewardId] || 50, quantity)
            };

            await supabase
              .from("rewards")
              .update({ habit_chances: JSON.stringify(updatedChances) })
              .eq("id", rewardId);
          } catch (error) {
            console.error("Error updating reward:", error);
          }
        }
      } else {
        for (const reward of rewards) {
          try {
            const currentChances = JSON.parse(reward.habit_chances || "{}");
            if (currentChances[newHabit.id] !== undefined) {
              const { [newHabit.id]: _, ...restChances } = currentChances;
              await supabase
                .from("rewards")
                .update({ habit_chances: JSON.stringify(restChances) })
                .eq("id", reward.id);
            }
          } catch (error) {
            console.error("Error removing habit from reward:", error);
          }
        }
      }

      return newHabit;
    },
    onSuccess: (newHabit) => {
      // Native app: (re)schedule or cancel the on-device daily reminder to
      // match the saved habit. No-op in the browser (web push handles it).
      if (newHabit.notify && newHabit.notify_time) {
        scheduleHabitReminder(newHabit);
      } else {
        cancelHabitReminder(newHabit.id);
      }

      queryClient.invalidateQueries({ queryKey: ["habits"] });
      queryClient.invalidateQueries({ queryKey: ["rewards"] });

      if (newHabit.goal_id) {
        queryClient.invalidateQueries({ queryKey: ["goals"] });
        queryClient.invalidateQueries({ queryKey: ["dreams"] });
      }

      toast({
        title: `Habit ${habit ? "updated" : "created"}!`,
        description: `Your habit has been ${habit ? "updated" : "created"} successfully.`,
      });
      form.reset();
      onSuccess();
      setDialogOpen(false);
    },
    onError: (error) => {
      console.error(error);
      toast({
        title: "Error!",
        description: `Failed to ${habit ? "update" : "create"} habit.`,
        variant: "destructive",
      });
    },
  });

  const deleteHabit = useMutation({
    mutationFn: async () => {
      if (!habit) return;

      const { error } = await supabase.from("habits").delete().eq("id", habit.id);
      if (error) throw error;

      for (const reward of rewards) {
        try {
          const currentChances = JSON.parse(reward.habit_chances || "{}");
          if (currentChances[habit.id] !== undefined) {
            const { [habit.id]: _, ...restChances } = currentChances;
            await supabase
              .from("rewards")
              .update({ habit_chances: JSON.stringify(restChances) })
              .eq("id", reward.id);
          }
        } catch (error) {
          console.error("Error removing habit from reward:", error);
        }
      }
    },
    onSuccess: () => {
      if (habit) cancelHabitReminder(habit.id);
      queryClient.invalidateQueries({ queryKey: ["habits"] });
      queryClient.invalidateQueries({ queryKey: ["rewards"] });
      toast({
        title: "Habit deleted!",
        description: "Your habit has been deleted successfully.",
      });
      onSuccess();
      setDialogOpen(false);
    },
    onError: (error) => {
      console.error(error);
      toast({
        title: "Error!",
        description: "Failed to delete habit.",
        variant: "destructive",
      });
    },
  });

  const createInlineReward = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase
        .from("rewards")
        .insert({
          name: newRewardName.trim(),
          image: newRewardImage,
          habit_chances: "{}",
          user_id: user!.id,
        })
        .select()
        .single();
      if (error) throw error;
      return data as Reward;
    },
    onSuccess: (newReward) => {
      queryClient.invalidateQueries({ queryKey: ["rewards"] });
      const next = [...selectedRewards, newReward.id];
      setSelectedRewards(next);
      setRewardChances(distributeChances(next));
      setNoRewards(false);
      setShowCreateReward(false);
      setNewRewardName("");
      setNewRewardImage("");
      toast({
        title: "Reward created!",
        description: "It was added to this habit.",
      });
    },
    onError: (error) => {
      console.error(error);
      toast({
        title: "Error!",
        description: "Failed to create reward.",
        variant: "destructive",
      });
    },
  });

  // Manual snowball nudge (+step / −step) for when the automatic check is too
  // slow; restarts the interval, then closes the dialog (the habit prop would
  // be stale).
  const adjustNow = useMutation({
    mutationFn: async (dir: "up" | "down") => adjustSnowballNow(habit!, dir),
    onSuccess: (newTarget, dir) => {
      queryClient.invalidateQueries({ queryKey: ["habits"] });
      toast({
        title: dir === "up" ? "Target increased!" : "Target lowered",
        description: `New target: ${newTarget} ${habit?.unit || ""}`.trim(),
      });
      onSuccess();
      setDialogOpen(false);
    },
    onError: (error) => {
      console.error(error);
      toast({
        title: "Error!",
        description: "Failed to change the target.",
        variant: "destructive",
      });
    },
  });

  const rootGoals = goals?.filter((goal) => !goal.parent_goal_id && goal.id) || [];
  const subgoals = goals?.filter((goal) => {
    if (!goal.parent_goal_id || !goal.id) return false;
    const parentExists = goals.some(parent => parent.id === goal.parent_goal_id);
    return parentExists;
  }) || [];

  return (
    <>
      <Button
        variant="outline"
        className={`${
          habit ? "bg-transparent border-2 border-primary hover:border-primary" : "bg-primary/10"
        } flex gap-2 items-center`}
        onClick={() => {
          if (!habit && !allowCreate("habits", activeHabitCount)) return;
          setDialogOpen(true);
        }}
      >
        {habit ? (
          <>
            <Edit size={16} />
            <span>Edit</span>
          </>
        ) : (
          <>
            <PlusCircle size={16} />
            <span>Add Habit</span>
          </>
        )}
      </Button>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) onClose?.();
        }}
      >
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{habit ? "Edit Habit" : "Create New Habit"}</DialogTitle>
            <DialogDescription>
              {habit
                ? "Update your habit details below."
                : "Add a new habit to track your progress."}
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) => {
                const num = (v: unknown, fallback = 0) =>
                  v === "" || v === null || v === undefined ? fallback : Number(v) || fallback;
                createHabit.mutate({
                  ...data,
                  target_value: num(data.target_value),
                  base_target: num(data.base_target),
                  step_value: num(data.step_value),
                  interval_days: Math.max(1, Math.round(num(data.interval_days, 21)) || 21),
                  escalation_days: Math.max(0, Math.round(num(data.escalation_days, 0)) || 0),
                });
              })}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="direction"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>What kind of habit?</FormLabel>
                    <HabitDirectionPicker
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        if (v === "quit") form.setValue("frequency", "daily");
                      }}
                    />
                    {field.value === "quit" && (
                      <p className="text-xs text-muted-foreground">
                        Set a daily limit just below where you are now (10 cigarettes → limit 9). Log each
                        day's real number — in the evening, or the next morning for yesterday. At or under
                        the limit = done (0 is a win); over it, or a day left empty = not done.
                      </p>
                    )}
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="goal_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Related Goal</FormLabel>
                    <Select
                      onValueChange={(value) => {
                        if (value === "no-goal") {
                          field.onChange(undefined);
                        } else {
                          const goalId = parseInt(value);
                          field.onChange(goalId);
                          // Inherit the unit from the selected goal.
                          const selected = goals?.find((g) => g.id === goalId);
                          if (selected?.unit) form.setValue("unit", selected.unit);
                        }
                      }}
                      value={field.value?.toString() || "no-goal"}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a goal" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="no-goal">
                          -- No goal (independent habit) --
                        </SelectItem>

                        {rootGoals.map((goal) => (
                          <SelectItem key={goal.id} value={goal.id.toString()}>
                            {goal.name}
                          </SelectItem>
                        ))}
                        {subgoals.map((goal) => {
                          const parentGoal = goals?.find(
                            (g) => g.id === goal.parent_goal_id
                          );
                          return (
                            <SelectItem key={goal.id} value={goal.id.toString()}>
                              {parentGoal?.name} → {goal.name}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Habit Name</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter your habit" {...field} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="habit_type"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center gap-1">
                      <FormLabel>Habit Type</FormLabel>
                      <InfoTip label="What is Classic vs Snowball?">
                        <p><span className="font-semibold">Classic</span> — the target stays the same until you change it.</p>
                        <p><span className="font-semibold">Snowball</span> — the target adapts to you. Tap the ⓘ next to the snowball settings to see how.</p>
                      </InfoTip>
                    </div>
                    <HabitTypePicker value={field.value} onChange={field.onChange} />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="frequency"
                render={({ field }) => {
                  // S55: Weekly / Monthly are stored as "3x per week" /
                  // "2x per month" (no DB change); the stepper picks N, the
                  // target stays per session.
                  const freq = parseFrequency(field.value);
                  const maxTimes = freq.kind === "monthly" ? MAX_TIMES_PER_MONTH : MAX_TIMES_PER_WEEK;
                  // S80: quit habits are always judged per day.
                  if (form.watch("direction") === "quit") return <></>;
                  return (
                    <FormItem>
                      <FormLabel>Frequency</FormLabel>
                      <Select
                        onValueChange={(kind) =>
                          field.onChange(
                            kind === "weekly" || kind === "monthly"
                              ? formatFrequency({
                                  kind,
                                  times: freq.kind !== "daily" ? freq.times : kind === "weekly" ? 3 : 2,
                                })
                              : kind,
                          )
                        }
                        value={freq.kind}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select frequency" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="daily">Daily</SelectItem>
                          <SelectItem value="weekly">Weekly</SelectItem>
                          <SelectItem value="monthly">Monthly</SelectItem>
                        </SelectContent>
                      </Select>
                      {freq.kind !== "daily" && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <NumberStepper
                            min={1}
                            max={maxTimes}
                            value={freq.times}
                            onChange={(v) => {
                              const n = Math.min(Math.max(Number(v) || 1, 1), maxTimes);
                              field.onChange(formatFrequency({ kind: freq.kind, times: n }));
                            }}
                            className="w-36"
                            aria-label={freq.kind === "weekly" ? "Times per week" : "Times per month"}
                          />
                          <span className="text-sm text-muted-foreground">
                            × a {freq.kind === "weekly" ? "week" : "month"}, each time the target below
                          </span>
                          {habit && onWeeklyRewards && freq.kind === "weekly" && (
                            <Button type="button" variant="outline" size="sm" onClick={onWeeklyRewards}>
                              <Gift className="mr-1 h-4 w-4" />
                              Weekly rewards
                            </Button>
                          )}
                        </div>
                      )}
                    </FormItem>
                  );
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {form.watch("habit_type") === "snowball" ? (
                  <FormField
                    control={form.control}
                    name="base_target"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{quitMode ? "Start limit (max per day)" : "Start Target"}</FormLabel>
                        <FormControl>
                          <NumberStepper
                            min={0}
                            value={field.value ?? ""}
                            onChange={field.onChange}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                ) : (
                  <FormField
                    control={form.control}
                    name="target_value"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{quitMode ? "Daily limit (max)" : "Target Value"}</FormLabel>
                        <FormControl>
                          <NumberStepper
                            min={0}
                            value={field.value ?? ""}
                            onChange={field.onChange}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="unit"
                  render={({ field }) => {
                    const selectedGoal = goals?.find((g) => g.id === form.watch("goal_id"));
                    const goalUnit = selectedGoal?.unit;
                    // Time-unit goal (hours/minutes): offer a toggle between the
                    // goal's unit and the complementary one instead of free text.
                    if (goalUnit && isTimeUnit(goalUnit)) {
                      const altUnit = timeAltUnit(goalUnit)!;
                      return (
                        <FormItem>
                          <FormLabel>Unit</FormLabel>
                          <div className="flex gap-2">
                            {[goalUnit, altUnit].map((u) => (
                              <Button
                                key={u}
                                type="button"
                                variant={sameTimeUnit(field.value, u) ? "default" : "outline"}
                                className="flex-1"
                                onClick={() => field.onChange(u)}
                              >
                                {u}
                              </Button>
                            ))}
                          </div>
                          {conversionFactor(field.value, goalUnit) !== 1 && (
                            <p className="text-xs text-muted-foreground">
                              Entries are converted to {goalUnit} for goal progress (60 min = 1 h).
                            </p>
                          )}
                        </FormItem>
                      );
                    }
                    return (
                      <FormItem>
                        <FormLabel>Unit</FormLabel>
                        <FormControl>
                          <Input placeholder={quitMode ? "e.g. cigarettes, coffees" : "e.g. minutes, times"} {...field} />
                        </FormControl>
                      </FormItem>
                    );
                  }}
                />
              </div>

              {form.watch("habit_type") === "snowball" && (
                <div className="space-y-3 border p-3 rounded-md">
                  <div className="flex items-center gap-1 text-sm font-medium">
                    Snowball settings
                    <InfoTip label="How does Snowball work?">
                      <p>
                        The target starts at <span className="font-semibold">Start Target</span> and
                        is re-checked every <span className="font-semibold">N days</span> (the interval).
                      </p>
                      {quitMode ? (
                        <>
                          <ul className="list-disc space-y-1 pl-4">
                            <li>Stay within the limit on at least 80&nbsp;% of the days → the limit goes <span className="font-semibold">down</span> by the step (down to 0).</li>
                            <li>Less than 50&nbsp;% → the limit goes <span className="font-semibold">up</span> by the step, so it stays reachable.</li>
                            <li>Anything in between → the limit stays.</li>
                          </ul>
                          <p className="text-muted-foreground">
                            Example: limit 15 cigarettes, step 1, every 7 days. A good week → 14; smoking 20 or
                            not logging at all → 16. Days you don't fill in count as over the limit.
                          </p>
                        </>
                      ) : (<>
                      <ul className="list-disc space-y-1 pl-4">
                        <li>Hit the target on at least 80&nbsp;% of the days → the target goes <span className="font-semibold">up</span> by the step.</li>
                        <li>Hit it on less than 50&nbsp;% of the days → it goes <span className="font-semibold">down</span> by the step, so the bar stays reachable.</li>
                        <li>Anything in between → the target stays the same.</li>
                      </ul>
                      <p className="text-muted-foreground">
                        Example: start 10 push-ups, step 2, every 14 days. A good two weeks → 12, a rough two weeks → 8.
                        Days you don't log count as missed. Weekly habits are judged by the total amount.
                      </p>
                      </>)}
                    </InfoTip>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="step_value"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Change By (step)</FormLabel>
                          <FormControl>
                            <NumberStepper
                              min={0}
                              value={field.value ?? ""}
                              onChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="interval_days"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Check every (days)</FormLabel>
                          <FormControl>
                            <NumberStepper
                              min={1}
                              value={field.value ?? ""}
                              onChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                  {habit && habit.habit_type === "snowball" && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm">
                        {quitMode ? "Current limit:" : "Current target:"}{" "}
                        <span className="font-semibold">
                          {habit.target_value} {habit.unit}
                        </span>
                      </span>
                      <div className="flex gap-2">
                        {(["down", "up"] as const).map((dir) => (
                          <Button
                            key={dir}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={adjustNow.isPending || !(habit.step_value && habit.step_value > 0)}
                            onClick={() => adjustNow.mutate(dir)}
                          >
                            {adjustNow.isPending && adjustNow.variables === dir ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : null}
                            {dir === "up" ? "+" : "−"}{habit.step_value ?? 0} now
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <FormField
                control={form.control}
                name="color"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Color</FormLabel>
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2 mb-2">
                        {colorPresets.map((color) => (
                          <div
                            key={color}
                            onClick={() => field.onChange(color)}
                            className={`w-8 h-8 rounded-full cursor-pointer border-2 ${
                              field.value === color ? 'border-white shadow-lg' : 'border-transparent'
                            } hover:scale-110 transition-transform`}
                            style={{ backgroundColor: color }}
                            title={color}
                          />
                        ))}
                      </div>
                      <FormControl>
                        <Input
                          type="color"
                          {...field}
                          className="h-10 w-full"
                        />
                      </FormControl>
                    </div>
                  </FormItem>
                )}
              />

              <div className="space-y-2 border p-3 rounded-md">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="habit-notify"
                    className="flex items-center gap-2 text-sm font-medium cursor-pointer"
                  >
                    <Bell className="h-4 w-4" />
                    Reminder notification
                  </label>
                  <InfoTip label="What does the reminder do?" className="mr-auto">
                    <p>
                      Every day at the chosen time your phone shows a notification with your
                      dream's image and your positive &amp; negative motivation.
                    </p>
                    <p className="text-muted-foreground">Works in the Northstar Android app.</p>
                  </InfoTip>
                  <input
                    type="checkbox"
                    id="habit-notify"
                    className="h-4 w-4"
                    checked={form.watch("notify")}
                    onChange={async (e) => {
                      const checked = e.target.checked;
                      form.setValue("notify", checked);
                      if (!checked || !user) return;
                      // Native app: web push doesn't work in the WebView, so
                      // ask for the OS notification permission now (the click is
                      // the gesture the prompt needs). The reminder itself is
                      // scheduled on save, once the habit id + time are known.
                      if (isNativeApp()) {
                        const granted = await ensureNotificationPermission();
                        if (!granted) {
                          toast({
                            title: "Notifications blocked",
                            description:
                              "Allow notifications for Northstar in your phone's app settings to get reminders.",
                            variant: "destructive",
                          });
                          return;
                        }
                        // Also make sure exact alarms are allowed so the reminder
                        // fires on time (sends the user to the OS screen if not).
                        const exact = await ensureExactAlarmPermission();
                        if (!exact) {
                          toast({
                            title: "Reminders may be delayed",
                            description:
                              "Allow “Alarms & reminders” for Northstar so notifications fire at the exact time.",
                            variant: "destructive",
                          });
                        }
                        return;
                      }
                      // Browser: reminders are delivered only by the native
                      // Android app now (S33 retired web push). Keep the setting
                      // so it applies on the phone, but tell the user here.
                      toast({
                        title: "Reminders work in the app",
                        description:
                          "This reminder will fire on your phone in the Northstar app. Browser notifications are no longer used.",
                      });
                    }}
                  />
                </div>
                {form.watch("notify") && (
                  <FormField
                    control={form.control}
                    name="notify_time"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Remind me at</FormLabel>
                        <FormControl>
                          <Input type="time" className="w-40" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <FormLabel>Rewards</FormLabel>
                  {!noRewards && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowRewardSelector(true)}
                    >
                      <Gift className="mr-2 h-4 w-4" />
                      Select Rewards
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2 mb-4">
                  <input
                    type="checkbox"
                    id="no-rewards"
                    checked={noRewards}
                    onChange={(e) => {
                      setNoRewards(e.target.checked);
                      if (e.target.checked) {
                        setSelectedRewards([]);
                        setRewardChances({});
                      }
                    }}
                  />
                  <label htmlFor="no-rewards" className="font-medium cursor-pointer">
                    No rewards for this habit
                  </label>
                </div>

                {!noRewards && selectedRewards.length > 0 && (
                  <div className="space-y-2 border p-3 rounded-md bg-gray-50 dark:bg-gray-800">
                    <h4 className="font-medium text-sm">Selected Rewards ({selectedRewards.length})</h4>

                    <div className="space-y-3">
                      {selectedRewards.map(rewardId => {
                        const reward = rewards.find(r => r.id === rewardId);
                        if (!reward) return null;

                        const chance = rewardChances[reward.id] || 50;

                        let bgColorClass = '';
                        if (chance < 10) bgColorClass = 'bg-amber-100 dark:bg-amber-950/30';
                        else if (chance < 20) bgColorClass = 'bg-red-100 dark:bg-red-950/30';
                        else if (chance < 30) bgColorClass = 'bg-purple-100 dark:bg-purple-950/30';
                        else if (chance < 50) bgColorClass = 'bg-blue-100 dark:bg-blue-950/30';
                        else bgColorClass = 'bg-green-100 dark:bg-green-950/30';

                        return (
                          <div
                            key={reward.id}
                            className={`flex items-center gap-3 p-2 rounded-md ${bgColorClass}`}
                          >
                            <div
                              className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0"
                              style={{
                                backgroundColor: (() => {
                                  const c = rewardChances[reward.id] || 50;
                                  if (c < 10) return '#B45309';
                                  if (c < 20) return '#991B1B';
                                  if (c < 30) return '#5B21B6';
                                  if (c < 50) return '#1E3A8A';
                                  return '#065F46';
                                })()
                              }}
                            >
                              {reward.image ? (
                                <img
                                  src={reward.image}
                                  alt={reward.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.src = "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMjAgMTJWOEg0VjE5SDEzIiBzdHJva2U9IiM2ODhGRjQiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTQgOFY1SDIwVjgiIHN0cm9rZT0iIzY4OEZGNCIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNMTYgMTdDMTYgMTYuNDQ3NyAxNi40NDc3IDE2IDE3IDE2SDE5QzE5LjU1MjMgMTYgMjAgMTYuNDQ3NyAyMCAxN1YxOUMyMCAxOS41NTIzIDE5LjU1MjMgMjAgMTkgMjBIMTdDMTYuNDQ3NyAyMCAxNiAxOS41NTIzIDE2IDE5VjE3WiIgZmlsbD0iIzY4OEZGNCIvPjxwYXRoIGQ9Ik0xNyAxNUwxNS41IDEzLjVNMTcgMTVMMTguNSAxMy41IiBzdHJva2U9IiM2ODhGRjQiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+"
                                  }}
                                />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center text-blue-500">
                                  <Gift size={14} />
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col flex-1 min-w-0">
                              <span className="font-medium text-sm truncate">{reward.name}</span>
                              <span className="text-xs text-muted-foreground mt-2">Chance</span>
                              <div className="flex items-center gap-2 mt-1">
                                {(() => {
                                  let otherChances = 0;
                                  for (const id of selectedRewards) {
                                    if (id !== reward.id) otherChances += rewardChances[id] || 0;
                                  }
                                  const maxAllowed = 100 - otherChances;
                                  return (
                                    <NumberStepper
                                      min={1}
                                      max={maxAllowed}
                                      step={5}
                                      value={rewardChances[reward.id] ?? ""}
                                      onChange={(val) => {
                                        if (val === "") {
                                          setRewardChances(prev => ({ ...prev, [reward.id]: 0 }));
                                          return;
                                        }
                                        const num = Math.round(Number(val));
                                        if (Number.isNaN(num)) return;
                                        const finalValue = Math.max(0, Math.min(num, maxAllowed));
                                        setRewardChances(prev => ({ ...prev, [reward.id]: finalValue }));
                                      }}
                                      className="flex-1 max-w-[200px]"
                                      inputClassName="h-9 text-base"
                                      buttonClassName="h-9 w-9"
                                    />
                                  );
                                })()}
                                <span className="text-xs text-muted-foreground">%</span>
                              </div>
                              <span className="text-xs text-muted-foreground mt-2">Pieces per win</span>
                              <div className="flex items-center gap-2 mt-1">
                                <NumberStepper
                                  min={1}
                                  max={99}
                                  value={rewardQuantities[reward.id] ?? 1}
                                  onChange={(val) => {
                                    if (val === "") {
                                      setRewardQuantities(prev => ({ ...prev, [reward.id]: "" }));
                                      return;
                                    }
                                    const num = Math.round(Number(val));
                                    if (Number.isNaN(num)) return;
                                    setRewardQuantities(prev => ({
                                      ...prev,
                                      [reward.id]: Math.max(1, Math.min(num, 99)),
                                    }));
                                  }}
                                  className="flex-1 max-w-[200px]"
                                  inputClassName="h-9 text-base"
                                  buttonClassName="h-9 w-9"
                                />
                                <span className="text-xs text-muted-foreground">×</span>
                              </div>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => {
                                const next = selectedRewards.filter(id => id !== reward.id);
                                setSelectedRewards(next);
                                setRewardChances(distributeChances(next));
                              }}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        );
                      })}

                      {!noRewards && selectedRewards.length > 0 && (
                        <div className="flex items-center gap-3 p-2 rounded-md bg-gray-100 dark:bg-gray-700 mt-4">
                          <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0 bg-gray-800 border-2 border-gray-600">
                            <div className="h-full w-full flex items-center justify-center text-gray-400">
                              <X size={14} />
                            </div>
                          </div>
                          <div className="flex flex-col flex-1 min-w-0">
                            <span className="font-medium text-sm truncate">No reward</span>
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-muted-foreground">Chance:</span>
                              <span className="w-12 h-6 text-xs flex items-center font-medium">
                                {(() => {
                                  let totalChance = 0;
                                  for (const id of selectedRewards) {
                                    totalChance += rewardChances[id] || 0;
                                  }
                                  return Math.max(0, 100 - totalChance);
                                })()}
                              </span>
                              <span className="text-xs text-muted-foreground">%</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 justify-end items-center mt-6">
                {habit && onArchive && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setDialogOpen(false);
                      onArchive();
                    }}
                  >
                    <Archive className="mr-2 h-4 w-4" />
                    Archive
                  </Button>
                )}
                {habit && onDelete && (
                  <ConfirmDelete
                    title={`Delete “${habit.name}” forever?`}
                    description={"Its whole history goes too. This can't be undone.\n\nTip: use Archive instead — the habit disappears from your list but you can restore it any time."}
                    onConfirm={onDelete}
                  >
                    <Button type="button" variant="destructive">
                      Delete
                    </Button>
                  </ConfirmDelete>
                )}

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDialogOpen(false);
                    onClose?.();
                  }}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={createHabit.isPending}
                  className="bg-green-600 hover:bg-green-700"
                >
                  {createHabit.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>Save</>
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={showRewardSelector} onOpenChange={setShowRewardSelector}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Select Rewards</DialogTitle>
            <DialogDescription>
              Choose rewards to motivate this habit. Each reward has a chance to be won when you complete the habit.
            </DialogDescription>
          </DialogHeader>

          <div className="my-4">
            {showCreateReward ? (
              <div className="space-y-3 border rounded-md p-3">
                <Input
                  placeholder="Reward name"
                  value={newRewardName}
                  onChange={(e) => setNewRewardName(e.target.value)}
                />
                <div className="flex gap-2">
                  <Input
                    placeholder="Image URL or select from gallery"
                    value={newRewardImage}
                    onChange={(e) => setNewRewardImage(e.target.value)}
                  />
                  {newRewardImage && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setNewRewardImage("")}
                      title="Clear image"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setRewardGalleryOpen(true)}
                  >
                    <ImageIcon className="h-4 w-4" />
                  </Button>
                </div>
                {newRewardImage && (
                  <div className="w-full max-w-[240px] aspect-square rounded-md overflow-hidden border bg-muted flex items-center justify-center">
                    <img
                      src={newRewardImage}
                      alt="Reward preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setShowCreateReward(false);
                      setNewRewardName("");
                      setNewRewardImage("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!newRewardName.trim() || createInlineReward.isPending}
                    onClick={() => {
                      if (allowCreate("rewards", rewards.length)) createInlineReward.mutate();
                    }}
                  >
                    {createInlineReward.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Create
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full mb-4"
                onClick={() => setShowCreateReward(true)}
              >
                <PlusCircle className="mr-2 h-4 w-4" />
                Create new reward
              </Button>
            )}
          </div>

          <div className="space-y-4 my-4">
            {rewards.length === 0 ? (
              <div className="text-center p-4 border rounded-md">
                <Gift className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No rewards available. Create rewards first.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {rewards.map(reward => (
                  <div
                    key={reward.id}
                    className={`flex items-center gap-3 p-2 border rounded-md cursor-pointer ${
                      selectedRewards.includes(reward.id)
                      ? (() => {
                          const chance = rewardChances[reward.id] || 50;
                          if (chance < 10) return 'bg-amber-100 dark:bg-amber-950/30 hover:bg-amber-200 dark:hover:bg-amber-950/50';
                          if (chance < 20) return 'bg-red-100 dark:bg-red-950/30 hover:bg-red-200 dark:hover:bg-red-950/50';
                          if (chance < 30) return 'bg-purple-100 dark:bg-purple-950/30 hover:bg-purple-200 dark:hover:bg-purple-950/50';
                          if (chance < 50) return 'bg-blue-100 dark:bg-blue-950/30 hover:bg-blue-200 dark:hover:bg-blue-950/50';
                          return 'bg-green-100 dark:bg-green-950/30 hover:bg-green-200 dark:hover:bg-green-950/50';
                        })()
                      : 'hover:bg-accent'
                    }`}
                    onClick={() => {
                      const next = selectedRewards.includes(reward.id)
                        ? selectedRewards.filter(id => id !== reward.id)
                        : [...selectedRewards, reward.id];
                      setSelectedRewards(next);
                      setRewardChances(distributeChances(next));
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedRewards.includes(reward.id)}
                      onChange={() => {}}
                      className="h-4 w-4"
                    />
                    <div
                      className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0"
                      style={{
                        backgroundColor: (() => {
                          const chance = rewardChances[reward.id] || 50;
                          if (chance < 10) return '#B45309';
                          if (chance < 20) return '#991B1B';
                          if (chance < 30) return '#5B21B6';
                          if (chance < 50) return '#1E3A8A';
                          return '#065F46';
                        })()
                      }}
                    >
                      {reward.image ? (
                        <img
                          src={reward.image}
                          alt={reward.name}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.src = "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMjAgMTJWOEg0VjE5SDEzIiBzdHJva2U9IiM2ODhGRjQiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTQgOFY1SDIwVjgiIHN0cm9rZT0iIzY4OEZGNCIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNMTYgMTdDMTYgMTYuNDQ3NyAxNi40NDc3IDE2IDE3IDE2SDE5QzE5LjU1MjMgMTYgMjAgMTYuNDQ3NyAyMCAxN1YxOUMyMCAxOS41NTIzIDE5LjU1MjMgMjAgMTkgMjBIMTdDMTYuNDQ3NyAyMCAxNiAxOS41NTIzIDE2IDE5VjE3WiIgZmlsbD0iIzY4OEZGNCIvPjxwYXRoIGQ9Ik0xNyAxNUwxNS41IDEzLjVNMTcgMTVMMTguNSAxMy41IiBzdHJva2U9IiM2ODhGRjQiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+"
                          }}
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-blue-500">
                          <Gift size={14} />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{reward.name}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setShowRewardSelector(false)}
            >
              Done
            </Button>
          </div>

          <ImageGallery
            isOpen={rewardGalleryOpen}
            setIsOpen={setRewardGalleryOpen}
            onSelect={(url) => setNewRewardImage(url)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
