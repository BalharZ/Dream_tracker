package com.dreamtracker.app.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * S93: sets all habit reminders again when Android has dropped them (phone
 * restart) or when their precision changes (the user allowed exact alarms,
 * the app was updated). The app doesn't have to be opened.
 */
public class ReminderRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        HabitReminderScheduler.restoreAll(context);
    }
}
