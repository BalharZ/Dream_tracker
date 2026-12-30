import { Capacitor, registerPlugin } from "@capacitor/core";

// Tells the Android home-screen widget to reload its list (native
// HabitsWidgetPlugin). Called after login/logout (widget-sync.ts) and after
// every habit write (end of recomputeProgress). No-op in the browser and in
// APKs older than the plugin, so it is always safe to call.
interface HabitsWidgetPlugin {
  refresh(): Promise<void>;
  getInfo(): Promise<NativeAppInfo>;
}

/** installer = package that installed the app (S86; "com.android.vending" = Google Play). */
export interface NativeAppInfo {
  versionName?: string;
  versionCode?: number;
  installer?: string;
}

const HabitsWidget = registerPlugin<HabitsWidgetPlugin>("HabitsWidget");

export function refreshHabitsWidget(): void {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("HabitsWidget")) return;
  HabitsWidget.refresh().catch(() => {
    // Widget refresh must never break the app.
  });
}

/**
 * S79: what is installed on the phone, or null in the browser and in APKs from
 * before S79 (those have no getInfo — i.e. outdated).
 */
export async function getNativeAppInfo(): Promise<NativeAppInfo | null> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("HabitsWidget")) return null;
  try {
    return await HabitsWidget.getInfo();
  } catch {
    return null;
  }
}
