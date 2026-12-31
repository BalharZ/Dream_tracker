import { format, startOfDay, subDays } from "date-fns";
import type { Habit } from "@shared/schema";
import { exportName, readUserData, type UserData } from "@/lib/export-data";
import { frequencyLabel, habitFrequency } from "@/lib/frequency";
import { isQuitHabit, limitLabel } from "@/lib/habit-direction";
import { breakdown, dayKey, dayState, habitStart, streakRuns, type DayState } from "@/lib/habit-stats";
import { habitStrength, strengthLevel } from "@/lib/habit-strength";
import { buildPdf } from "@/lib/pdf";
import { saveFile } from "@/lib/save-file";
import { computeStreak, type ValuesByDate } from "@/lib/streaks";
import { formatPercent } from "@/lib/units";
import { buildXlsx, type Cell } from "@/lib/xlsx";

/** S94 (Pro): the Excel and PDF exports. Loaded only when someone uses them. */

const ALL_TIME = 36500;
const day = (date: string) => new Date(`${date}T00:00:00`);

function habitStats(data: UserData) {
  const values = new Map<number, ValuesByDate>();
  for (const p of data.habit_progress) {
    const map = values.get(p.habit_id) || {};
    map[p.date] = p.value;
    values.set(p.habit_id, map);
  }
  return data.habits.map((habit) => {
    const v = values.get(habit.id) || {};
    const freq = habitFrequency(habit);
    const daily = freq.kind === "daily";
    // 3× per week done three times is 100 %, not three days out of seven; a
    // streak in days says nothing about such a habit either.
    const perDay = freq.kind === "daily" ? 1 : freq.times / (freq.kind === "weekly" ? 7 : 30);
    const success = (days: number) => {
      const { done, total } = breakdown(habit, v, days);
      const planned = Math.max(1, Math.round(total * perDay));
      return { done, planned: total ? planned : 0, met: Math.min(done, planned), rate: total ? Math.min(1, done / planned) : 0 };
    };
    return {
      habit,
      values: v,
      target: isQuitHabit(habit) ? `limit ${limitLabel(habit)}` : `${habit.target_value} ${habit.unit || ""}`.trim(),
      frequency: frequencyLabel(freq),
      strength: habitStrength(habit, v),
      streak: daily ? computeStreak(habit, v) : null,
      best: daily ? streakRuns(habit, v)[0]?.length || 0 : null,
      month: success(30),
      all: success(ALL_TIME),
    };
  });
}
type HabitStats = ReturnType<typeof habitStats>[number];

/* ------------------------------------------------------------ Excel */

const STATE_LABEL: Record<DayState, string> = { done: "Done", partial: "Partly", missed: "Missed", none: "" };

export async function exportExcel(userId: string): Promise<boolean> {
  const data = await readUserData(userId);
  const stats = habitStats(data);
  const habits = new Map(data.habits.map((h) => [h.id, h]));
  const goals = new Map(data.goals.map((g) => [g.id, g]));
  const dreams = new Map(data.dreams.map((d) => [d.id, d]));
  const round = (n: number) => Math.round(n * 1000) / 10;
  const sheets: { name: string; columns: [string, number][]; rows: Cell[][] }[] = [
    {
      name: "Habits",
      columns: [["Habit", 28], ["Goal", 28], ["Target", 16], ["How often", 16], ["Strength %", 12], ["Level", 13], ["Streak (days)", 14], ["Best streak", 13], ["Last 30 days %", 16], ["All time %", 13], ["Days done", 12], ["Started", 12], ["Archived", 12]],
      rows: stats.map((s) => [
        s.habit.name, s.habit.goal_id ? goals.get(s.habit.goal_id)?.name : null, s.target, s.frequency, Math.round(s.strength * 100), strengthLevel(s.strength),
        s.streak, s.best, round(s.month.rate), round(s.all.rate), s.all.done, habitStart(s.habit, s.values),
        s.habit.archived_at ? new Date(s.habit.archived_at) : null,
      ]),
    },
    {
      name: "History",
      columns: [["Date", 12], ["Habit", 28], ["Value", 10], ["Unit", 10], ["Result", 10]],
      rows: [...data.habit_progress]
        .sort((a, b) => b.date.localeCompare(a.date) || a.habit_id - b.habit_id)
        .flatMap((p) => {
          const habit = habits.get(p.habit_id);
          return habit ? [[day(p.date), habit.name, p.value, habit.unit, STATE_LABEL[dayState(habit, p.value)]]] : [];
        }),
    },
    {
      name: "Goals",
      columns: [["Goal", 32], ["Dream", 28], ["Part of", 28], ["Target", 12], ["Unit", 10], ["Progress %", 13], ["Created", 12]],
      rows: data.goals.map((g) => [
        g.name, dreams.get(g.dream_id)?.name, g.parent_goal_id ? goals.get(g.parent_goal_id)?.name : null, g.final_count, g.unit, g.progress, new Date(g.created_at),
      ]),
    },
    {
      name: "Dreams",
      columns: [["Dream", 32], ["Progress %", 13], ["Positive motivation", 50], ["Negative motivation", 50], ["Created", 12]],
      rows: data.dreams.map((d) => [d.name, d.progress, d.positive_motivation, d.negative_motivation, new Date(d.created_at)]),
    },
    {
      name: "Rewards",
      columns: [["Reward", 32], ["Ready to claim", 15], ["Created", 12]],
      rows: data.rewards.map((r) => [r.name, r.available, new Date(r.created_at)]),
    },
  ];
  const blob = buildXlsx(sheets.map((s) => ({ ...s, columns: s.columns.map(([title, width]) => ({ title, width })) })));
  return saveFile(blob, exportName("export", "xlsx"));
}

/* -------------------------------------------------------------- PDF */

const PAGE = { width: 1654, height: 2339, margin: 120 }; // A4 at 200 dpi
const INNER = PAGE.width - 2 * PAGE.margin;
const FONT = '"Plus Jakarta Sans", system-ui, sans-serif';
const C = { ink: "#0e152f", soft: "#5d6785", line: "#e1e5ef", card: "#f5f6fa", navy: "#141f4d", gold: "#f5a524", done: "#16a34a", partial: "#f5c451", missed: "#e1e5ef" };

/** Lays blocks out from top to bottom and starts a new page when one doesn't fit. */
class Report {
  pages: HTMLCanvasElement[] = [];
  g!: CanvasRenderingContext2D;
  y = 0;

  constructor() {
    this.newPage();
  }

  newPage() {
    const canvas = document.createElement("canvas");
    canvas.width = PAGE.width;
    canvas.height = PAGE.height;
    this.g = canvas.getContext("2d")!;
    this.g.fillStyle = "#fff";
    this.g.fillRect(0, 0, PAGE.width, PAGE.height);
    this.g.textBaseline = "alphabetic";
    this.pages.push(canvas);
    this.y = PAGE.margin;
  }

  room(height: number) {
    if (this.y + height > PAGE.height - PAGE.margin) this.newPage();
  }

  text(value: string, x: number, y: number, size: number, options: { weight?: number; color?: string; width?: number; align?: CanvasTextAlign } = {}) {
    const g = this.g;
    g.font = `${options.weight ?? 400} ${size}px ${FONT}`;
    g.fillStyle = options.color ?? C.ink;
    g.textAlign = options.align ?? "left";
    let shown = value;
    if (options.width && g.measureText(shown).width > options.width) {
      const chars = Array.from(value);
      while (chars.length && g.measureText(chars.join("") + "…").width > options.width) chars.pop();
      shown = chars.join("").trimEnd() + "…";
    }
    g.fillText(shown, x, y);
  }

  box(x: number, y: number, width: number, height: number, radius: number, color: string) {
    this.g.fillStyle = color;
    this.g.beginPath();
    this.g.roundRect(x, y, width, height, Math.min(radius, height / 2, width / 2));
    this.g.fill();
  }

  bar(x: number, y: number, width: number, percent: number, color: string) {
    this.box(x, y, width, 18, 9, C.line);
    if (percent > 0) this.box(x, y, Math.max(18, (width * Math.min(100, percent)) / 100), 18, 9, color);
  }

  heading(title: string, next: number) {
    this.room(110 + next);
    this.y += 50;
    this.text(title, PAGE.margin, this.y + 34, 44, { weight: 700 });
    this.y += 74;
  }

  footers() {
    this.pages.forEach((canvas, i) => {
      this.g = canvas.getContext("2d")!;
      this.text("LifeVoyage", PAGE.margin, PAGE.height - 56, 24, { color: C.soft });
      this.text(`${i + 1} / ${this.pages.length}`, PAGE.width - PAGE.margin, PAGE.height - 56, 24, { color: C.soft, align: "right" });
    });
  }
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

function drawHabit(r: Report, s: HabitStats) {
  const height = 236;
  r.room(height);
  const { margin } = PAGE;
  const color = s.habit.color || C.navy;
  r.box(margin, r.y, INNER, height - 24, 24, C.card);
  r.box(margin + 32, r.y + 36, 12, 60, 6, color);
  r.text(s.habit.name, margin + 64, r.y + 62, 34, { weight: 700, width: INNER - 420 });
  r.text(`${s.target} · ${s.frequency}`, margin + 64, r.y + 98, 25, { color: C.soft, width: INNER - 420 });
  r.text(`${Math.round(s.strength * 100)}%`, PAGE.width - margin - 32, r.y + 66, 40, { weight: 700, align: "right" });
  r.text(`Strength · ${strengthLevel(s.strength)}`, PAGE.width - margin - 32, r.y + 100, 23, { color: C.soft, align: "right" });

  // The last 28 days, today on the right.
  const today = startOfDay(new Date());
  const start = habitStart(s.habit, s.values);
  for (let i = 0; i < 28; i++) {
    const d = subDays(today, 27 - i);
    const raw = s.values[dayKey(d)];
    const state = dayState(s.habit, raw);
    const open = d < start || (i === 27 && state !== "done");
    r.box(margin + 64 + i * 25, r.y + 134, 20, 44, 6, open ? "#ffffff" : C[state as "done" | "partial" | "missed"]);
  }
  const facts: [string, string][] = [
    [String(s.streak ?? "–"), "streak"],
    [String(s.best ?? "–"), "best"],
    [`${Math.round(s.month.rate * 100)}%`, "30 days"],
    [String(s.all.done), "days done"],
  ];
  facts.forEach(([value, label], i) => {
    const x = margin + 850 + i * 144;
    r.text(value, x, r.y + 158, 30, { weight: 700, align: "center" });
    r.text(label, x, r.y + 186, 21, { color: C.soft, align: "center" });
  });
  r.y += height;
}

export async function exportPdf(userId: string): Promise<boolean> {
  const data = await readUserData(userId);
  const [icon] = await Promise.all([
    loadImage("/icons/icon-512.png"),
    ...[400, 700].map((w) => document.fonts.load(`${w} 30px "Plus Jakarta Sans"`, "Aač").catch(() => [])),
  ]);
  const stats = habitStats(data).filter((s) => !s.habit.archived_at);
  const r = new Report();
  const { margin } = PAGE;

  r.box(margin, r.y, INNER, 220, 32, C.navy);
  if (icon) {
    r.g.save();
    r.g.beginPath();
    r.g.roundRect(margin + 40, r.y + 40, 140, 140, 32);
    r.g.clip();
    r.g.drawImage(icon, margin + 40, r.y + 40, 140, 140);
    r.g.restore();
  }
  r.text("My voyage so far", margin + 220, r.y + 112, 56, { weight: 700, color: "#ffffff" });
  r.text(format(new Date(), "d MMMM yyyy"), margin + 220, r.y + 160, 30, { color: "#c5cce4" });
  r.y += 260;

  const month = stats.reduce((a, s) => ({ done: a.done + s.month.met, total: a.total + s.month.planned }), { done: 0, total: 0 });
  const tiles: [string, string][] = [
    [String(data.dreams.length), data.dreams.length === 1 ? "dream" : "dreams"],
    [String(stats.length), stats.length === 1 ? "active habit" : "active habits"],
    [month.total ? `${Math.round((month.done / month.total) * 100)}%` : "–", "done in 30 days"],
    [String(Math.max(0, ...stats.map((s) => s.best ?? 0))), "best streak"],
  ];
  const tile = (INNER - 3 * 24) / 4;
  tiles.forEach(([value, label], i) => {
    const x = margin + i * (tile + 24);
    r.box(x, r.y, tile, 160, 24, C.card);
    r.text(value, x + tile / 2, r.y + 84, 54, { weight: 700, align: "center" });
    r.text(label, x + tile / 2, r.y + 126, 25, { color: C.soft, align: "center" });
  });
  r.y += 160;

  if (data.dreams.length) {
    r.heading("Dreams and goals", 200);
    for (const dream of data.dreams) {
      r.room(180);
      r.text(dream.name, margin, r.y + 36, 34, { weight: 700, width: INNER - 180 });
      r.text(`${formatPercent(dream.progress)}%`, PAGE.width - margin, r.y + 36, 32, { weight: 700, align: "right" });
      r.bar(margin, r.y + 56, INNER, dream.progress, C.gold);
      r.y += 100;
      const goals = data.goals.filter((g) => g.dream_id === dream.id);
      const ordered = goals.filter((g) => !g.parent_goal_id).flatMap((g) => [g, ...goals.filter((sub) => sub.parent_goal_id === g.id)]);
      for (const goal of ordered) {
        r.room(56);
        const indent = goal.parent_goal_id ? 80 : 32;
        r.text(goal.name, margin + indent, r.y + 28, 27, { width: 760 - indent });
        r.bar(margin + 800, r.y + 12, 460, goal.progress, C.navy);
        r.text(`${formatPercent(goal.progress)}%`, PAGE.width - margin, r.y + 30, 26, { color: C.soft, align: "right" });
        r.y += 52;
      }
      r.y += 28;
    }
  }

  if (stats.length) {
    r.heading("Habits", 240);
    r.text("Each square is a day of the last four weeks.", margin, r.y + 6, 25, { color: C.soft });
    r.y += 36;
    stats.forEach((s) => drawHabit(r, s));
  }

  if (data.rewards.length) {
    r.heading("Rewards", 60);
    for (const reward of data.rewards) {
      r.room(56);
      r.text(reward.name, margin, r.y + 28, 28, { width: INNER - 320 });
      r.text(reward.available > 0 ? `${reward.available}× to claim` : "Not won yet", PAGE.width - margin, r.y + 28, 26, {
        color: reward.available > 0 ? C.done : C.soft,
        align: "right",
      });
      r.y += 54;
    }
  }

  r.footers();
  return saveFile(await buildPdf(r.pages, "LifeVoyage report"), exportName("report", "pdf"));
}
