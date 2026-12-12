package com.dreamtracker.app.widget;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * Invisible trampoline for taps on widget rows (a widget list has one click
 * template, and only an Activity may open the app from it reliably).
 *
 *  - tap on the habit name        → open the app with a number-entry dialog
 *  - tap on ✓, habit has a reward → open the app: fill to target + roulette
 *  - tap on ✓, no reward          → complete in the background, stay on home
 *
 * The app picks the pending action up via HabitsWidgetPlugin.
 */
public class WidgetActionActivity extends Activity {

  static final String EXTRA_ACTION = "widget_action";
  static final String EXTRA_HAS_REWARD = "has_reward";
  static final String ACTION_ENTRY = "entry";
  static final String ACTION_CHECK = "check";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    Intent in = getIntent();
    String action = in.getStringExtra(EXTRA_ACTION);
    long habitId = in.getLongExtra(HabitsWidgetProvider.EXTRA_HABIT_ID, -1);
    boolean hasReward = in.getBooleanExtra(EXTRA_HAS_REWARD, false);

    if (habitId >= 0) {
      if (ACTION_CHECK.equals(action) && !hasReward) {
        Intent complete = new Intent(this, HabitsWidgetProvider.class)
            .setAction(HabitsWidgetProvider.ACTION_COMPLETE)
            .putExtra(HabitsWidgetProvider.EXTRA_HABIT_ID, habitId);
        sendBroadcast(complete);
      } else {
        HabitsWidgetPlugin.setPendingAction(habitId, ACTION_CHECK.equals(action) ? "done" : "entry");
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) {
          open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
          startActivity(open);
        }
      }
    }
    finish();
    overridePendingTransition(0, 0);
  }
}
