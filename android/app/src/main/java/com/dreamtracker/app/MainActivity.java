package com.dreamtracker.app;

import android.os.Bundle;

import com.dreamtracker.app.auth.GoogleSignInPlugin;
import com.dreamtracker.app.reminders.HabitReminderPlugin;
import com.dreamtracker.app.widget.HabitsWidgetPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HabitReminderPlugin.class);
        registerPlugin(HabitsWidgetPlugin.class);
        registerPlugin(GoogleSignInPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
