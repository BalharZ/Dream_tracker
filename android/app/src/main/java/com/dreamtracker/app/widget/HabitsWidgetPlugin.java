package com.dreamtracker.app.widget;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * JS bridge between the home-screen widget and the web app.
 *  - refresh(): the app tells the widget to reload (after login and after a
 *    habit is filled in the app).
 *  - takePendingAction(): a widget tap that needs the app (number entry, or
 *    ✓ on a habit with a reward → roulette). WidgetActionActivity stores it,
 *    the app reads it on start and whenever the "widgetAction" event fires.
 * Registered in MainActivity; the web side (src/lib/widget-refresh.ts,
 * widget-action-handler.tsx) checks Capacitor.isPluginAvailable first.
 */
@CapacitorPlugin(name = "HabitsWidget")
public class HabitsWidgetPlugin extends Plugin {

  private static volatile JSObject pendingAction;

  static void setPendingAction(long habitId, String mode) {
    JSObject a = new JSObject();
    a.put("habitId", habitId);
    a.put("mode", mode);
    pendingAction = a;
  }

  @PluginMethod
  public void refresh(PluginCall call) {
    HabitsWidgetProvider.notifyDataChanged(getContext());
    call.resolve();
  }

  /** S79: installed native version, shown in Settings so it is clear which APK is on the phone. */
  @PluginMethod
  public void getInfo(PluginCall call) {
    JSObject r = new JSObject();
    try {
      android.content.pm.PackageInfo p = getContext().getPackageManager()
          .getPackageInfo(getContext().getPackageName(), 0);
      r.put("versionName", p.versionName);
      r.put("versionCode", androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(p));
      // S86: Google Play installs update through Play only, never via our APK.
      String pkg = getContext().getPackageName();
      android.content.pm.PackageManager pm = getContext().getPackageManager();
      r.put("installer", android.os.Build.VERSION.SDK_INT >= 30
          ? pm.getInstallSourceInfo(pkg).getInstallingPackageName()
          : pm.getInstallerPackageName(pkg));
    } catch (Exception ignored) {
    }
    call.resolve(r);
  }

  @PluginMethod
  public void takePendingAction(PluginCall call) {
    JSObject a = pendingAction;
    pendingAction = null;
    call.resolve(a != null ? a : new JSObject());
  }

  @Override
  protected void handleOnResume() {
    // App already running (or just started) after a widget tap: nudge the web
    // layer; it calls takePendingAction() itself.
    if (pendingAction != null) {
      notifyListeners("widgetAction", new JSObject(), true);
    }
  }
}
