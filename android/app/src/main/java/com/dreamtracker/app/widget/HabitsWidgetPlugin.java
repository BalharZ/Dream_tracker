package com.dreamtracker.app.widget;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * JS bridge so the web app can tell the home-screen widget to reload right
 * after login (config written) and after a habit is filled in the app.
 * Without it the widget only refreshed every 30 min or on ⟳. Registered in
 * MainActivity; the web side (src/lib/widget-refresh.ts) checks
 * Capacitor.isPluginAvailable("HabitsWidget") so older APKs just skip it.
 */
@CapacitorPlugin(name = "HabitsWidget")
public class HabitsWidgetPlugin extends Plugin {

  @PluginMethod
  public void refresh(PluginCall call) {
    HabitsWidgetProvider.notifyDataChanged(getContext());
    call.resolve();
  }
}
