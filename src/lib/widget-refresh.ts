import { Capacitor, registerPlugin } from "@capacitor/core";

// Tells the Android home-screen widget to reload its list (native
// HabitsWidgetPlugin). Called after login/logout (widget-sync.ts) and after
// every habit write (end of recomputeProgress). No-op in the browser and in
// APKs older than the plugin, so it is always safe to call.
interface HabitsWidgetPlugin {
  refresh(): Promise<void>;
}

const HabitsWidget = registerPlugin<HabitsWidgetPlugin>("HabitsWidget");

export function refreshHabitsWidget(): void {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("HabitsWidget")) return;
  HabitsWidget.refresh().catch(() => {
    // Widget refresh must never break the app.
  });
}
