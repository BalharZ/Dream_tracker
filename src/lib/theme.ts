import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * S88: light or dark look, remembered on this device. index.html applies it
 * before the first paint, keep both in step. S94: dark unless chosen otherwise;
 * "system" follows the phone or computer.
 */
export type Theme = "light" | "dark";
export type ThemeChoice = Theme | "system";
const KEY = "theme";
const listeners = new Set<() => void>();
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "system") return saved;
  } catch {
    // Private mode: fall through to the default.
  }
  return "dark";
}
let choice = readChoice();

export const getTheme = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

const AppTheme = registerPlugin<{ setDark(options: { dark: boolean }): Promise<void> }>("AppTheme");

/** S89: paints the Android system bars too. No-op in the browser and in APKs before 1.0.86. */
export function syncNativeTheme() {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("AppTheme")) return;
  AppTheme.setDark({ dark: getTheme() === "dark" }).catch(() => {
    // Only the bar colours; the app itself is fine.
  });
}

function applyTheme() {
  document.documentElement.classList.toggle("dark", choice === "dark" || (choice === "system" && systemDark.matches));
  listeners.forEach((notify) => notify());
  syncNativeTheme();
}
systemDark.addEventListener("change", () => choice === "system" && applyTheme());

export function setTheme(next: ThemeChoice) {
  choice = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Private mode: the choice lasts until the app closes.
  }
  applyTheme();
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

/** The look on screen; re-renders when it changes. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, getTheme);

/** What the user picked in Settings; getTheme() is the look it results in. */
export const useThemeChoice = (): ThemeChoice => useSyncExternalStore(subscribe, () => choice);

/** Habit colours are picked on white; black would vanish on the dark look. */
export const habitColor = (color: string) =>
  color?.toLowerCase() === "#000000" && getTheme() === "dark" ? "#a3adc9" : color;
