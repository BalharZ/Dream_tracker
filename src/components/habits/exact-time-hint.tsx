import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import type { Habit } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { usePlan } from "@/hooks/use-plan";
import { exactAlarmsAllowed, requestExactAlarms, syncHabitReminders } from "@/lib/local-notifications";
import { supabase } from "@/lib/supabase";

/**
 * S93: shown in the Android app while Android may delay reminders. The button
 * opens the system setting; once it is on, all reminders are set again.
 */
export function ExactTimeHint() {
  const { user } = useAuth();
  const { isPro } = usePlan();
  const [allowed, setAllowed] = useState(true);

  useEffect(() => {
    let active = true;
    const check = () => {
      if (document.visibilityState === "visible") exactAlarmsAllowed().then((ok) => active && setAllowed(ok));
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (allowed) return null;

  const allow = async () => {
    if (!(await requestExactAlarms())) return;
    setAllowed(true);
    const { data } = await supabase.from("habits").select("*").eq("user_id", user!.id);
    if (data) await syncHabitReminders(data as Habit[], { weeklyReview: isPro });
  };

  return (
    <div className="space-y-3 rounded-xl bg-muted p-3">
      <p className="text-sm">
        Reminders may come up to an hour late. To get them on time, turn on “Alarms &amp; reminders” for
        LifeVoyage.
      </p>
      <Button type="button" variant="outline" size="sm" onClick={allow}>
        <Clock />
        Get reminders on time
      </Button>
    </div>
  );
}
