import { habitColor } from "@/lib/theme";
import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Habit, Reward } from "@shared/schema";
import { supabase } from "@/lib/supabase";
import { recomputeProgress } from "@/lib/progress";
import { claimDailyReward, invalidateHabitData } from "@/lib/habit-sync";
import { parseHabitChances } from "@/lib/habit-chances";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { RewardRoulette } from "@/components/habits/reward-roulette";

/**
 * S78: taps on the Android home-screen widget that need the app.
 *  - "entry": tap on a habit name → dialog with a number field; Enter saves
 *    today's value and, when the target is reached and the habit has a reward,
 *    the roulette plays (same rule as the dashboard's Today's Habits).
 *  - "done": tap on ✓ of a habit with a reward → fill to target + roulette.
 * Native side: WidgetActionActivity stores the action, HabitsWidgetPlugin hands
 * it over (takePendingAction) and fires "widgetAction" when the app resumes.
 * Mounted once in MainLayout; renders nothing in the browser.
 */
interface WidgetAction {
  habitId?: number;
  mode?: "entry" | "done";
}
interface HabitsWidgetPlugin {
  takePendingAction(): Promise<WidgetAction>;
  addListener(event: "widgetAction", cb: () => void): Promise<PluginListenerHandle>;
}
const HabitsWidget = registerPlugin<HabitsWidgetPlugin>("HabitsWidget");

export function WidgetActionHandler() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [habit, setHabit] = useState<Habit | null>(null);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [entryOpen, setEntryOpen] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [showRoulette, setShowRoulette] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const dateStr = () => format(new Date(), "yyyy-MM-dd");

  const hasReward = (h: Habit, list: Reward[]) =>
    list.some((r) => parseHabitChances(r.habit_chances)[h.id] !== undefined);

  // Same write as Today's Habits: upsert today's progress, update the habit,
  // recompute the goal/dream cascade (which also refreshes the widget).
  const save = useCallback(
    async (h: Habit, v: number) => {
      const { error } = await supabase
        .from("habit_progress")
        .upsert(
          { habit_id: h.id, user_id: user!.id, date: dateStr(), value: v },
          { onConflict: "habit_id,user_id,date" },
        );
      if (error) throw error;
      await supabase.from("habits").update({ current_value: v }).eq("id", h.id);
      await recomputeProgress(user!.id);
      invalidateHabitData();
    },
    [user],
  );

  const handleAction = useCallback(
    async (action: WidgetAction) => {
      if (!user || !action.habitId) return;
      const [{ data: h }, { data: rw }, { data: prog }] = await Promise.all([
        supabase.from("habits").select("*").eq("id", action.habitId).eq("user_id", user.id).maybeSingle(),
        supabase.from("rewards").select("*").eq("user_id", user.id),
        supabase
          .from("habit_progress")
          .select("value")
          .eq("habit_id", action.habitId)
          .eq("user_id", user.id)
          .eq("date", dateStr())
          .maybeSingle(),
      ]);
      if (!h) return;
      const theHabit = h as Habit;
      const list = (rw || []) as Reward[];
      setHabit(theHabit);
      setRewards(list);

      if (action.mode === "done") {
        try {
          await save(theHabit, theHabit.target_value);
          if (hasReward(theHabit, list) && (await claimDailyReward(user.id, theHabit.id, dateStr()))) {
            setShowRoulette(true);
          } else {
            toast({ title: "Done", description: `${theHabit.name}: ${theHabit.target_value} ${theHabit.unit}` });
          }
        } catch {
          toast({ variant: "destructive", title: "Couldn't save", description: "Check your connection and try again." });
        }
        return;
      }

      const current = prog?.value ?? 0;
      setValue(current ? String(current) : "");
      setEntryOpen(true);
    },
    [user, save, toast],
  );

  // Pick up a pending widget tap on start, and whenever the app resumes from one.
  useEffect(() => {
    if (!user || !Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("HabitsWidget")) return;
    const take = () =>
      HabitsWidget.takePendingAction()
        .then((a) => {
          if (a?.habitId) handleAction(a);
        })
        .catch(() => {});
    take();
    let handle: PluginListenerHandle | undefined;
    HabitsWidget.addListener("widgetAction", take).then((h) => (handle = h));
    return () => {
      handle?.remove();
    };
  }, [user, handleAction]);

  const submit = async () => {
    if (!habit || saving) return;
    const v = Number(value.replace(",", "."));
    if (!Number.isFinite(v) || v < 0) return;
    setSaving(true);
    try {
      await save(habit, v);
      setEntryOpen(false);
      // S79: one reward per habit and day.
      if (v >= habit.target_value && hasReward(habit, rewards) && (await claimDailyReward(user!.id, habit.id, dateStr())))
        setShowRoulette(true);
      else toast({ title: "Saved", description: `${habit.name}: ${v} / ${habit.target_value} ${habit.unit}` });
    } catch {
      toast({ variant: "destructive", title: "Couldn't save", description: "Check your connection and try again." });
    } finally {
      setSaving(false);
    }
  };

  if (!habit) return null;

  return (
    <>
      <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
        <DialogContent
          className="sm:max-w-sm"
          onOpenAutoFocus={(e) => {
            // Focus + select so typing replaces the value and the keyboard opens.
            e.preventDefault();
            setTimeout(() => {
              inputRef.current?.focus();
              inputRef.current?.select();
            }, 50);
          }}
        >
          <DialogHeader>
            <DialogTitle style={{ color: habitColor(habit.color) }}>{habit.name}</DialogTitle>
            <DialogDescription>
              How much today? Target: {habit.target_value} {habit.unit}
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Input
              ref={inputRef}
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="0"
              className="h-12 text-lg"
              aria-label={`Today's ${habit.name}`}
            />
            <span className="text-sm text-muted-foreground shrink-0">{habit.unit}</span>
          </form>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setValue(String(habit.target_value))}>
              Target ({habit.target_value})
            </Button>
            <Button className="flex-1" onClick={submit} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <RewardRoulette
        show={showRoulette}
        onClose={() => setShowRoulette(false)}
        habit={habit}
        rewards={rewards}
      />
    </>
  );
}
