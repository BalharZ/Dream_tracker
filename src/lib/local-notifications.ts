import { Capacitor, registerPlugin } from "@capacitor/core";
import { addDays, addMonths, format, startOfDay } from "date-fns";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { supabase } from "@/lib/supabase";
import type { Habit } from "@shared/schema";
import { frequencyLabel, habitFrequency } from "@/lib/frequency";
import { computeStreak } from "@/lib/streaks";
import { isQuitHabit, limitLabel } from "@/lib/habit-direction";

// Custom native plugin (android/app/.../reminders/HabitReminderPlugin.java).
// It schedules exact self-repeating alarms and, at fire time, posts a
// notification with a BigPictureStyle image downloaded from the dream's URL —
// something @capacitor/local-notifications can't do (it only supports text /
// BigText). Only present in APKs built with the native code; older APKs fall
// back to the text-only LocalNotifications path below.
type NativeReminder = {
  id: number;
  atMillis: number;
  title: string;
  body: string;
  imageUrl: string;
  hour: number;
  minute: number;
  // S72 (APK with the alternating receiver; older APKs ignore these and keep
  // showing title/body/imageUrl): from negFromMillis on, the receiver picks per
  // day between the base content and the alt one, see negativeOn().
  altBody?: string;
  altImageUrl?: string;
  negFromMillis?: number;
  baseIsNegative?: boolean;
  // S80 (APK 1.0.81+): share of positive reminders, 0–100, once negFromMillis
  // has passed. 0 = always negative (scheduled mode after neglect); random
  // mode sends negFromMillis = 1 and the dream's share. Older receivers ignore
  // it and keep alternating day by day.
  posShare?: number;
};
interface HabitReminderPlugin {
  schedule(options: { notifications: NativeReminder[] }): Promise<void>;
  cancel(options: { ids: number[] }): Promise<void>;
  openExternal(options: { url: string }): Promise<void>;
}
const HabitReminder = registerPlugin<HabitReminderPlugin>("HabitReminder");

// True when running in an APK that bundles the custom picture-capable plugin.
function useNativeReminder(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("HabitReminder");
}

/**
 * Open a URL in the system browser. In the native app the WebView can't trigger
 * a file download itself, so we hand APK downloads to the OS browser via the
 * plugin; everywhere else a normal new tab does the job.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (useNativeReminder()) {
    try {
      await HabitReminder.openExternal({ url });
      return;
    } catch (err) {
      console.error("openExternal failed:", err);
    }
  }
  window.open(url, "_blank");
}

// S20: native reminders for the Android app. Web push (src/lib/push.ts) does
// not work inside the Capacitor WebView — there is no push service, so
// pushManager.subscribe() throws. Instead the native app schedules an on-device
// daily local notification at the habit's notify_time. This works offline and
// needs no Firebase; the browser keeps using web push.
//
// The notification id is the habit id (a serial int, safe for Android's 32-bit
// notification ids), so scheduling again replaces the previous one and
// cancelling by id is exact.

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

/** Ask for the OS notification permission (Android 13+). Returns true if granted. */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display === "prompt" || perm.display === "prompt-with-rationale") {
      perm = await LocalNotifications.requestPermissions();
    }
    return perm.display === "granted";
  } catch (err) {
    console.error("Notification permission check failed:", err);
    return false;
  }
}

/**
 * May reminders fire on the minute? On Android 12+ that is a special permission
 * the user gives in the system settings (off by default from Android 14).
 * Without it Android may deliver a reminder up to about an hour late (S93).
 */
export async function exactAlarmsAllowed(): Promise<boolean> {
  if (!isNativeApp()) return true;
  try {
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
  } catch {
    return true; // Older Android or plugin: exact alarms aren't gated.
  }
}

/** Opens the system screen with that permission; returns whether it is on afterwards. */
export async function requestExactAlarms(): Promise<boolean> {
  try {
    const changed = await LocalNotifications.changeExactNotificationSetting();
    return changed.exact_alarm === "granted";
  } catch (err) {
    console.error("Opening the exact alarm setting failed:", err);
    return exactAlarmsAllowed();
  }
}

/**
 * Always schedule through this. Asked for an exact alarm it may not set, the
 * plugin opens the system settings on its own, i.e. on every sync (S93).
 */
async function scheduleLocal(notifications: LocalNotificationSchema[]): Promise<void> {
  const isExactNotification = await exactAlarmsAllowed();
  await LocalNotifications.schedule({
    notifications: notifications.map((n) => ({ ...n, isExactNotification })),
  });
}

// S82: one reminder operation at a time. A sync still running with the old
// habit list used to re-schedule a habit right after its delete cancelled it,
// and two syncs at once could drop its id from the remembered ones.
let queue: Promise<void> = Promise.resolve();
function enqueue(job: () => Promise<void>): Promise<void> {
  const run = queue.then(job);
  queue = run.catch((err) => console.error("Reminder update failed:", err));
  return run;
}

function parseTime(time: string | null): { hour: number; minute: number } {
  const [h, m] = (time || "08:00").split(":");
  return { hour: Number(h) || 8, minute: Number(m) || 0 };
}

// How many days of reminders to pre-schedule per habit.
//
// Why not a single repeating notification: @capacitor/local-notifications only
// schedules *repeating* alarms (`every` / `on`) as INEXACT on Android, so a
// daily reminder slips by hours and gets delivered whenever the device next
// wakes (the "set 1:00, arrived 8:30" bug). One-shot notifications with an
// explicit `at` date + `allowWhileIdle` use setExactAndAllowWhileIdle, which is
// exact. So we pre-schedule a rolling buffer of one-shot exact notifications
// (one per day) and top it up every time the app opens (syncHabitReminders).
const REMINDER_DAYS = 14;

// Notification ids for a habit's rolling buffer: habitId*100 + dayOffset. Serial
// habit ids keep these well inside Android's 32-bit id range.
function reminderIds(habitId: number): number[] {
  const base = habitId * 100;
  return Array.from({ length: REMINDER_DAYS }, (_, i) => base + i);
}

// The motivation shown in the reminder. Mirrors the web-push Edge Function:
// prefer the linked dream's motivation, fall back to the habit's, then to the
// dream name, then a generic line.
type HabitContent = {
  positive: string | null;
  negative: string | null;
  dreamName: string | null;
  image: string | null;
  // S72: the dream's "opposite" picture and the moment the habit counts as
  // neglected (null = never, e.g. nothing negative to show).
  negativeImage: string | null;
  negativeFrom: Date | null;
  // S80: the dream's motivation settings (defaults for habits without one).
  mode: MotivationMode;
  positiveShare: number;
  neglectDays: number;
};

/* ------------------------------------------- S80: motivation settings */

export type MotivationMode = "scheduled" | "random";
export const MOTIVATION_DEFAULTS = { mode: "scheduled" as MotivationMode, positiveShare: 70, neglectDays: 7 };

/** A dream's motivation settings, falling back to the defaults (DB before S80). */
export function motivationSettings(dream?: {
  motivation_mode?: string | null;
  positive_share?: number | null;
  neglect_days?: number | null;
} | null) {
  const share = dream?.positive_share;
  const days = dream?.neglect_days;
  return {
    mode: (dream?.motivation_mode === "random" ? "random" : "scheduled") as MotivationMode,
    positiveShare: share != null && share >= 0 && share <= 100 ? Math.round(share) : MOTIVATION_DEFAULTS.positiveShare,
    neglectDays: days != null && days >= 1 ? Math.round(days) : MOTIVATION_DEFAULTS.neglectDays,
  };
}

/* ------------------------------------------- S72: negative motivation */

// Which motivation a reminder shows is set per dream (S80):
//  - "scheduled" (default): positive while the habit is being done; once a
//    habit of the dream gets no entry for neglect_days days (at least a month
//    for monthly habits), the negative one every day until something is
//    logged again.
//  - "random": each reminder is positive with positive_share % probability,
//    otherwise negative (100 = always positive, 0 = always negative).
// Without any negative text or picture on the dream, reminders stay positive.
const NEGLECT_LOOKBACK_DAYS = 120;

/** First moment the habit counts as neglected if nothing is logged after `lastActive`. */
export function neglectStart(habit: Pick<Habit, "frequency">, lastActive: Date, neglectDays = 7): Date {
  const day = startOfDay(lastActive);
  const byDays = addDays(day, neglectDays);
  const monthly = addMonths(day, 1);
  const grace = habitFrequency(habit).kind === "monthly" && monthly > byDays ? monthly : byDays;
  return addDays(grace, 1);
}

/** Should the reminder on `day` be the negative one? (Random mode rolls the dice.) */
export function negativeOn(day: Date, content: Pick<HabitContent, "negativeFrom" | "mode" | "positiveShare">): boolean {
  if (!content.negativeFrom || day < content.negativeFrom) return false;
  if (content.mode === "random") return Math.random() * 100 >= content.positiveShare;
  return true;
}

function negativeBody(content: HabitContent, habit: Habit): string {
  const lines = [`⚠️ ${content.negative || "Your dream is slipping away."}`];
  if (content.mode === "scheduled") {
    const period =
      habitFrequency(habit).kind === "monthly" && content.neglectDays < 31
        ? "a month"
        : `${content.neglectDays} day${content.neglectDays === 1 ? "" : "s"}`;
    lines.push(`Nothing logged for ${period}. One small step today turns it around.`);
  }
  return lines.join("\n");
}

/**
 * Day of the last logged progress per habit, from the last few months. A
 * build habit needs a value > 0; for a quit habit (S80) any filled-in day
 * counts — logging "0 cigarettes" is exactly what we want to see.
 */
async function lastActiveDays(habits: Habit[]): Promise<Map<number, Date>> {
  const map = new Map<number, Date>();
  if (habits.length === 0) return map;
  const since = format(addDays(new Date(), -NEGLECT_LOOKBACK_DAYS), "yyyy-MM-dd");
  const quit = new Set(habits.filter(isQuitHabit).map((h) => h.id));
  const { data } = await supabase
    .from("habit_progress")
    .select("habit_id, date, value")
    .in("habit_id", habits.map((h) => h.id))
    .gte("value", 0)
    .gte("date", since);
  for (const p of data || []) {
    if (!(p.value > 0) && !quit.has(p.habit_id)) continue;
    const d = new Date(`${p.date}T00:00:00`);
    const prev = map.get(p.habit_id);
    if (!prev || d > prev) map.set(p.habit_id, d);
  }
  return map;
}

/** S80: the positive reminder shows only the positive motivation (the negative one has its own turn). */
function notificationBody(content: HabitContent | undefined): string {
  if (content?.positive) return `✨ ${content.positive}`;
  if (content?.dreamName) return `✨ Keep working towards: ${content.dreamName}`;
  return "Time to work on your habit.";
}

/**
 * Resolve the reminder content (motivation + dream name) for a set of habits by
 * following habit → goal → dream, in as few queries as possible. The dream's
 * motivation wins over the habit's, matching the browser push.
 */
async function resolveContent(habits: Habit[]): Promise<Map<number, HabitContent>> {
  const map = new Map<number, HabitContent>();

  const goalIds = Array.from(
    new Set(habits.map((h) => h.goal_id).filter((id): id is number => id != null)),
  );
  const goalById = new Map<number, { id: number; dream_id: number }>();
  if (goalIds.length) {
    const { data } = await supabase.from("goals").select("id, dream_id").in("id", goalIds);
    for (const g of data || []) goalById.set(g.id, g);
  }

  const dreamIds = Array.from(
    new Set(Array.from(goalById.values()).map((g) => g.dream_id)),
  );
  const dreamById = new Map<
    number,
    {
      name: string;
      image: string | null;
      positive_motivation: string | null;
      negative_motivation: string | null;
      negative_image?: string | null;
      motivation_mode?: string | null;
      positive_share?: number | null;
      neglect_days?: number | null;
    }
  >();
  if (dreamIds.length) {
    // "*" rather than a column list: negative_image only exists after the S72
    // SQL, and naming a missing column would break every reminder.
    const { data } = await supabase.from("dreams").select("*").in("id", dreamIds);
    for (const d of data || []) dreamById.set(d.id, d);
  }

  const lastActive = await lastActiveDays(habits);
  for (const h of habits) {
    const goal = h.goal_id != null ? goalById.get(h.goal_id) : undefined;
    const dream = goal ? dreamById.get(goal.dream_id) : undefined;
    const negative = dream?.negative_motivation || h.negative_motivation;
    const negativeImage = dream?.negative_image || null;
    const settings = motivationSettings(dream);
    // A brand-new habit isn't neglected: count from its creation at the latest.
    const created = new Date(h.created_at);
    const active = lastActive.get(h.id);
    const since = active && active > created ? active : created;
    const hasNegative = !!(negative || negativeImage);
    map.set(h.id, {
      positive: dream?.positive_motivation || h.positive_motivation,
      negative,
      dreamName: dream?.name ?? null,
      image: dream?.image || h.image || null,
      negativeImage,
      // Random mode: negative may come any day (epoch = "already eligible").
      negativeFrom: !hasNegative
        ? null
        : settings.mode === "random"
          ? new Date(1)
          : neglectStart(h, since, settings.neglectDays),
      ...settings,
    });
  }
  return map;
}

/**
 * S54: the title says what to do and how much — "⏰ Exercise — 1 h", plus
 * the quota for N× per week / month habits. Snowball targets are re-read on
 * every sync (each app start), so the amount follows the current target.
 */
export function reminderTitle(habit: Habit): string {
  // S80: a quit habit reminds you of the limit and to log the (previous) day.
  if (isQuitHabit(habit)) return `⏰ ${habit.name} — limit ${limitLabel(habit)}`;
  const amount = habit.target_value > 0 ? `${habit.target_value} ${habit.unit || ""}`.trim() : "";
  const freq = habitFrequency(habit);
  const quota = freq.kind !== "daily" ? ` · ${frequencyLabel(freq)}` : "";
  return `⏰ ${habit.name}${amount ? ` — ${amount}` : ""}${quota}`;
}

// Build the next REMINDER_DAYS one-shot exact notifications for a habit, skipping
// any slot whose time has already passed today.
function buildHabitNotifications(habit: Habit, content: HabitContent | undefined) {
  const { hour, minute } = parseTime(habit.notify_time);
  const base = habit.id * 100;
  const now = Date.now();
  const title = reminderTitle(habit);
  const notifications = [];
  for (let i = 0; i < REMINDER_DAYS; i++) {
    const at = new Date();
    at.setHours(hour, minute, 0, 0);
    at.setDate(at.getDate() + i);
    if (at.getTime() <= now) continue; // today's slot already passed
    const body =
      content && negativeOn(at, content) ? negativeBody(content, habit) : notificationBody(content);
    notifications.push({
      id: base + i,
      title,
      body,
      // BigText style: the notification expands to show the full motivation.
      largeBody: body,
      summaryText: content?.dreamName ?? undefined,
      iconColor: habit.color,
      schedule: { at, allowWhileIdle: true },
    });
  }
  return notifications;
}

// Cancel + reschedule one habit's reminder. Assumes permission is granted.
// Uses the picture-capable native plugin when the APK bundles it; otherwise
// falls back to the text-only LocalNotifications rolling buffer.
async function scheduleOne(habit: Habit, content: HabitContent | undefined): Promise<void> {
  await cancelHabitReminderNow(habit.id);

  if (useNativeReminder()) {
    const { hour, minute } = parseTime(habit.notify_time);
    const at = new Date();
    at.setHours(hour, minute, 0, 0);
    if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
    // S72: base = what the next reminder should show (all an older APK ever
    // shows until the next sync); alt = the other side, for the newer
    // receiver to alternate with on its own while the app stays closed.
    const positive = { body: notificationBody(content), imageUrl: content?.image || "" };
    const negativeFrom = content?.negativeFrom ?? null;
    const negative =
      content && negativeFrom
        ? { body: negativeBody(content, habit), imageUrl: content.negativeImage || content.image || "" }
        : null;
    const baseIsNegative = !!negative && !!content && negativeOn(at, content);
    const [base, alt] = baseIsNegative ? [negative!, positive] : [positive, negative];
    try {
      rememberNativeId(habit.id);
      await HabitReminder.schedule({
        notifications: [
          {
            id: habit.id,
            atMillis: at.getTime(),
            title: reminderTitle(habit),
            body: base.body,
            imageUrl: base.imageUrl,
            hour,
            minute,
            ...(alt &&
              negativeFrom && {
                altBody: alt.body,
                altImageUrl: alt.imageUrl,
                negFromMillis: negativeFrom.getTime(),
                baseIsNegative,
                posShare: content!.mode === "random" ? content!.positiveShare : 0,
              }),
          },
        ],
      });
    } catch (err) {
      console.error("Scheduling native reminder failed:", err);
    }
    return;
  }

  const notifications = buildHabitNotifications(habit, content);
  if (notifications.length === 0) return;
  try {
    await scheduleLocal(notifications);
  } catch (err) {
    console.error("Scheduling local notification failed:", err);
  }
}

/**
 * Schedule (or reschedule) the daily reminders for one habit on the device.
 * No-op in the browser. Safe to call on every save — it cancels this habit's
 * existing reminders first, then lays down a fresh rolling buffer of exact
 * one-shot notifications carrying the dream's motivation.
 */
export function scheduleHabitReminder(habit: Habit): Promise<void> {
  return enqueue(() => scheduleHabitReminderNow(habit));
}

async function scheduleHabitReminderNow(habit: Habit): Promise<void> {
  if (!isNativeApp()) return;

  const granted = await ensureNotificationPermission();
  if (!granted) return;

  const content = await resolveContent([habit]);
  await scheduleOne(habit, content.get(habit.id));
}

/** Cancel all device reminders for one habit. No-op in the browser. */
export function cancelHabitReminder(habitId: number): Promise<void> {
  return enqueue(() => cancelHabitReminderNow(habitId));
}

async function cancelHabitReminderNow(habitId: number): Promise<void> {
  if (!isNativeApp()) return;
  // Always clear the LocalNotifications rolling buffer + legacy single id — this
  // also cleans up reminders left by an older build after upgrading to the
  // native-plugin path.
  try {
    const ids = [habitId, ...reminderIds(habitId)];
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
  } catch (err) {
    console.error("Cancelling local notification failed:", err);
  }
  if (useNativeReminder()) {
    try {
      await HabitReminder.cancel({ ids: [habitId] });
    } catch (err) {
      console.error("Cancelling native reminder failed:", err);
    }
  }
}

/**
 * Sync device reminders to the current set of habits. Called on native app
 * start so reminders survive reinstall/reboot, reflect edits made on other
 * devices, and — importantly — so the rolling buffer of exact one-shot
 * notifications is topped up before it runs out.
 */
export function syncHabitReminders(
  habits: Habit[],
  options: { weeklyReview?: boolean } = {},
): Promise<void> {
  return enqueue(() => syncHabitRemindersNow(habits, options));
}

async function syncHabitRemindersNow(habits: Habit[], options: { weeklyReview?: boolean }): Promise<void> {
  if (!isNativeApp()) return;
  // First and on its own: a failure in the steps below must not keep the
  // alarms of deleted habits alive.
  await cancelOrphanNativeReminders(habits);
  try {
    const pending = await LocalNotifications.getPending();
    // All notification ids that the current habits legitimately own.
    const wanted = new Set<number>();
    for (const h of habits) {
      if (h.notify && h.notify_time && !h.archived_at) {
        for (const id of reminderIds(h.id)) wanted.add(id);
      }
    }

    // Drop any pending reminder that isn't wanted anymore (habit deleted, its
    // reminder turned off, or a legacy single-id notification from an older
    // build).
    const stale = pending.notifications
      .map((n) => n.id)
      .filter((id) => !wanted.has(id));
    if (stale.length > 0) {
      await LocalNotifications.cancel({ notifications: stale.map((id) => ({ id })) });
    }

    // Re-lay the rolling buffer for every habit that wants reminders. Resolve
    // the dream motivation for all of them in one batch first.
    if (await ensureNotificationPermission()) {
      const wantedHabits = habits.filter((h) => h.notify && h.notify_time && !h.archived_at);
      const contentMap = await resolveContent(wantedHabits);
      for (const habit of wantedHabits) {
        await scheduleOne(habit, contentMap.get(habit.id));
      }
      await syncStreakSavers(habits);
      await syncWeeklyReview(!!options.weeklyReview && habits.some((h) => !h.archived_at));
    }
  } catch (err) {
    console.error("Syncing local notifications failed:", err);
  }
}

/* ----------------------------------------- orphaned native alarms (S81) */

// The native alarm of a habit re-arms itself every day, so a habit deleted
// (or archived) without cancelling it kept reminding forever. Every habit id
// handed to the native plugin is remembered here; each sync cancels the ones
// no current habit wants. The first run after this fix also sweeps ids 1..N
// once, to catch alarms left behind before ids were remembered.
const NATIVE_IDS_KEY = "nativeReminderIds";
// v2 (S82): sweep once more, v1 could lose track of an alarm (see enqueue).
const SWEEP_KEY = "nativeReminderSweep.v2";
const SWEEP_MARGIN = 300;

function readNativeIds(): Set<number> {
  try {
    return new Set((JSON.parse(localStorage.getItem(NATIVE_IDS_KEY) || "[]") as number[]).filter(Number.isFinite));
  } catch {
    return new Set();
  }
}

function rememberNativeId(id: number): void {
  const ids = readNativeIds();
  if (ids.has(id)) return;
  ids.add(id);
  localStorage.setItem(NATIVE_IDS_KEY, JSON.stringify(Array.from(ids)));
}

async function cancelOrphanNativeReminders(habits: Habit[]): Promise<void> {
  if (!useNativeReminder()) return;
  // Native alarms use the habit id itself.
  const keep = new Set(habits.filter((h) => h.notify && h.notify_time && !h.archived_at).map((h) => h.id));
  const known = readNativeIds();
  const candidates = new Set(known);
  if (!localStorage.getItem(SWEEP_KEY)) {
    const maxId = habits.reduce((m, h) => Math.max(m, h.id), 0);
    for (let id = 1; id <= maxId + SWEEP_MARGIN; id++) candidates.add(id);
  }
  const orphans = Array.from(candidates).filter((id) => !keep.has(id));
  try {
    if (orphans.length) await HabitReminder.cancel({ ids: orphans });
    localStorage.setItem(SWEEP_KEY, "1");
    localStorage.setItem(NATIVE_IDS_KEY, JSON.stringify(Array.from(known).filter((id) => keep.has(id))));
  } catch (err) {
    console.error("Cancelling orphaned native reminders failed:", err);
  }
}

/* ---------------------------------------------------- S61: streak saver */

// One-shot "don't lose your streak" reminder for tonight, per daily habit.
// The native alarms repeat blindly (they can't check progress at fire time),
// so the saver is laid down for *today only* each time habits sync — the
// sync re-runs after every progress save, which cancels it once done.
const STREAK_SAVER_HOUR = 21;
const STREAK_SAVER_MIN_STREAK = 3;
const streakSaverId = (habitId: number) => 9_000_000 + habitId;

async function syncStreakSavers(habits: Habit[]): Promise<void> {
  const daily = habits.filter((h) => !h.archived_at && habitFrequency(h).kind === "daily");
  const all = habits.map((h) => ({ id: streakSaverId(h.id) }));
  if (all.length) await LocalNotifications.cancel({ notifications: all });

  const at = new Date();
  at.setHours(STREAK_SAVER_HOUR, 0, 0, 0);
  if (daily.length === 0 || at.getTime() <= Date.now()) return;

  const since = new Date();
  since.setDate(since.getDate() - 60);
  const { data } = await supabase
    .from("habit_progress")
    .select("habit_id, date, value")
    .in("habit_id", daily.map((h) => h.id))
    .gte("date", since.toISOString().slice(0, 10));
  const byHabit: Record<number, Record<string, number>> = {};
  (data || []).forEach((p) => ((byHabit[p.habit_id] ||= {})[p.date] = p.value));

  const notifications = [];
  for (const h of daily) {
    const values = byHabit[h.id] || {};
    if (isQuitHabit(h)) continue; // a limit can't be "saved" by doing more tonight
    const target = h.target_value > 0 ? h.target_value : 1;
    if ((values[localDayKey(new Date())] || 0) >= target) continue; // done today
    const streak = computeStreak(h, values);
    if (streak < STREAK_SAVER_MIN_STREAK) continue;
    notifications.push({
      id: streakSaverId(h.id),
      title: `🔥 Don't lose your ${streak}-day streak`,
      body: `${reminderTitle(h).replace(/^⏰ /, "")} — there's still time today.`,
      iconColor: h.color,
      schedule: { at, allowWhileIdle: true },
    });
  }
  if (notifications.length) await scheduleLocal(notifications);
}

/* ------------------------------------------- S61b: weekly review (Pro) */

// Sunday evening nudge to open the weekly review card on the Dashboard. The
// text carries no numbers: it's laid down days ahead, so counts would be stale.
const WEEKLY_REVIEW_ID = 8_999_999;
const WEEKLY_REVIEW_HOUR = 19;

async function syncWeeklyReview(enabled: boolean): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: WEEKLY_REVIEW_ID }] });
  if (!enabled) return;
  const at = new Date();
  at.setHours(WEEKLY_REVIEW_HOUR, 0, 0, 0);
  at.setDate(at.getDate() + ((7 - at.getDay()) % 7)); // next Sunday (or today)
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 7);
  await scheduleLocal([
    {
      id: WEEKLY_REVIEW_ID,
      title: "🗓️ Your weekly review is ready",
      body: "See which habits carried your week and what to focus on next.",
      schedule: { at, allowWhileIdle: true },
    },
  ]);
}

function localDayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
