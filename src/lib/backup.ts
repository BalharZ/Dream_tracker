import { isUserData, readUserData, type UserData } from "@/lib/export-data";
import { queryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";
import { refreshHabitsWidget } from "@/lib/widget-refresh";

/**
 * S94 (Pro): copies of the user's data in the `backups` table, one a day while
 * the app is used, plus one before every restore. The database keeps the last
 * 14 of each kind and restores in one transaction
 * (supabase/sql/S94_backups.sql).
 */
export type BackupInfo = {
  id: number;
  kind: "auto" | "manual" | "before_restore";
  summary: string;
  created_at: string;
};

const AUTO_EVERY_MS = 20 * 60 * 60 * 1000;

// PostgREST codes for a missing table / function: S94_backups.sql hasn't run.
const describe = (error: { code?: string; message: string }) =>
  new Error(
    ["PGRST205", "PGRST202", "42P01", "42883"].includes(error.code || "")
      ? "Backups aren't available yet. Please try again later."
      : error.message,
  );

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const summarize = (d: UserData) =>
  [count(d.dreams.length, "dream"), count(d.goals.length, "goal"), count(d.habits.length, "habit"), count(d.rewards.length, "reward")].join(" · ");

export async function listBackups(userId: string): Promise<BackupInfo[]> {
  const { data, error } = await supabase
    .from("backups")
    .select("id, kind, summary, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw describe(error);
  return data as BackupInfo[];
}

export async function createBackup(userId: string, kind: BackupInfo["kind"]): Promise<void> {
  const data = await readUserData(userId);
  // An empty account must not push good backups out.
  if (kind === "auto" && !data.dreams.length && !data.habits.length && !data.rewards.length) return;
  const { error } = await supabase.from("backups").insert({ user_id: userId, kind, summary: summarize(data), data });
  if (error) throw describe(error);
  queryClient.invalidateQueries({ queryKey: ["backups"] });
}

/** Once a day, quietly; a failure just means trying again on the next start. */
export async function autoBackup(userId: string): Promise<void> {
  try {
    const [latest] = (await listBackups(userId)).filter((b) => b.kind !== "before_restore");
    if (latest && Date.now() - new Date(latest.created_at).getTime() < AUTO_EVERY_MS) return;
    await createBackup(userId, "auto");
  } catch (err) {
    console.error("Automatic backup failed:", err);
  }
}

async function restoreData(userId: string, data: UserData): Promise<void> {
  // First, so a restore can be undone. If this fails, nothing is touched.
  await createBackup(userId, "before_restore");
  const { error } = await supabase.rpc("restore_my_data", { payload: data });
  if (error) {
    // 23505 / 42501: the rows still exist in another account.
    if (error.code === "23505" || error.code === "42501") throw new Error("This backup belongs to another account.");
    throw describe(error);
  }
  await queryClient.invalidateQueries();
  refreshHabitsWidget();
}

export async function restoreBackup(userId: string, id: number): Promise<void> {
  const { data, error } = await supabase.from("backups").select("data").eq("user_id", userId).eq("id", id).single();
  if (error) throw describe(error);
  await restoreData(userId, data.data as UserData);
}

/** Reads a file from "Export data (JSON)"; throws when it is something else. */
export async function readBackupFile(file: File): Promise<{ data: UserData; summary: string }> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text())?.data;
  } catch {
    // Reported below.
  }
  if (!isUserData(data)) throw new Error("This isn't a LifeVoyage JSON export.");
  return { data, summary: summarize(data) };
}

export const restoreFromFile = restoreData;
