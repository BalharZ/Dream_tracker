import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

/** S88: light or dark look, remembered on this device. index.html applies it before the first paint. */
export type Theme = "light" | "dark";
const KEY = "theme";
const listeners = new Set<() => void>();

export const getTheme = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

const AppTheme = registerPlugin<{ setDark(options: { dark: boolean }): Promise<void> }>("AppTheme");

/** S89: paints the Android system bars too. No-op in the browser and in APKs before 1.0.86. */
export function syncNativeTheme() {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("AppTheme")) return;
  AppTheme.setDark({ dark: getTheme() === "dark" }).catch(() => {
    // Only the bar colours; the app itself is fine.
  });
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private mode: the choice lasts until the app closes.
  }
  listeners.forEach((notify) => notify());
  syncNativeTheme();
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    getTheme,
  );
}

/** Habit colours are picked on white; black would vanish on the dark look. */
export const habitColor = (color: string) =>
  color?.toLowerCase() === "#000000" && getTheme() === "dark" ? "#a3adc9" : color;
