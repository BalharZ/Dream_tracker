package com.dreamtracker.app.widget;

import android.content.Context;

import org.json.JSONObject;

/**
 * S82: asks the server whether a habit still wants its reminder, using the
 * widget token (supabase/sql/S82_reminder_check.sql).
 */
public final class ReminderCheck {

  private ReminderCheck() {}

  /**
   * True only when the server clearly says the habit is gone, archived or has
   * its reminder off. Offline, logged out or any error = false, so a real
   * reminder is never lost. Blocks up to ~3 s per phase; call off the main thread.
   */
  public static boolean isGone(Context ctx, int habitId) {
    WidgetApi.Config cfg = WidgetApi.readConfig(ctx);
    if (cfg == null) return false;
    try {
      JSONObject body = new JSONObject();
      body.put("p_token", cfg.token);
      body.put("p_habit_id", habitId);
      return "false".equals(WidgetApi.rpc(cfg, "reminder_is_active", body, 3000).trim());
    } catch (Exception e) {
      return false;
    }
  }
}
