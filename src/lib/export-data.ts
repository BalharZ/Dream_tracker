import { format } from "date-fns";
import type { Dream, Goal, Habit, HabitProgress, HabitSubitem, HabitSubitemProgress, Reward } from "@shared/schema";
import { saveFile } from "@/lib/save-file";
import { supabase } from "@/lib/supabase";

/**
 * S59: everything the user created. Free as raw JSON in every plan (GDPR
 * art. 20 data portability, docs/MONETIZATION.md §10); Excel, PDF and backups
 * (S94) build on the same data. Device tokens (widget, push) are left out: they
 * are credentials, not the user's content.
 * Parents before children, same list as in supabase/sql/S94_backups.sql.
 */
const TABLES = [
  "dreams",
  "goals",
  "habits",
  "habit_progress",
  "habit_subitems",
  "habit_subitem_progress",
  "rewards",
  "events",
] as const;

export type UserData = {
  dreams: Dream[];
  goals: Goal[];
  habits: Habit[];
  habit_progress: HabitProgress[];
  habit_subitems: HabitSubitem[];
  habit_subitem_progress: HabitSubitemProgress[];
  rewards: Reward[];
  events: unknown[];
};

async function readAll(table: string, userId: string) {
  const rows: unknown[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("user_id", userId)
      .order("id") // Without an order, pages may repeat or skip rows.
      .range(from, from + page - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < page) break;
  }
  return rows;
}

export async function readUserData(userId: string): Promise<UserData> {
  const rows = await Promise.all(TABLES.map((t) => readAll(t, userId)));
  return Object.fromEntries(TABLES.map((t, i) => [t, rows[i]])) as UserData;
}

export function isUserData(value: unknown): value is UserData {
  return !!value && typeof value === "object" && TABLES.every((t) => Array.isArray((value as Record<string, unknown>)[t]));
}

export const exportName = (what: string, extension: string) =>
  `lifevoyage-${what}-${format(new Date(), "yyyy-MM-dd")}.${extension}`;

/** All exports resolve to false when the user backed out of saving. */
export async function exportJson(userId: string, email: string | undefined): Promise<boolean> {
  const data = await readUserData(userId);
  const json = JSON.stringify(
    { app: "LifeVoyage", exported_at: new Date().toISOString(), account: email ?? null, data },
    null,
    2,
  );
  return saveFile(new Blob([json], { type: "application/json" }), exportName("export", "json"));
}
