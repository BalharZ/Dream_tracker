package com.dreamtracker.app;

import android.content.res.Configuration;
import android.os.Bundle;

import com.dreamtracker.app.auth.GoogleSignInPlugin;
import com.dreamtracker.app.files.AppFilesPlugin;
import com.dreamtracker.app.reminders.HabitReminderPlugin;
import com.dreamtracker.app.theme.AppThemePlugin;
import com.dreamtracker.app.widget.HabitsWidgetPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HabitReminderPlugin.class);
        registerPlugin(HabitsWidgetPlugin.class);
        registerPlugin(GoogleSignInPlugin.class);
        registerPlugin(AppThemePlugin.class);
        registerPlugin(AppFilesPlugin.class);
        super.onCreate(savedInstanceState);
        // Posted: runs after Capacitor's own SystemBars setup.
        getWindow().getDecorView().post(this::applyTheme);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyTheme();
    }

    private void applyTheme() {
        AppThemePlugin.apply(this, getBridge() != null ? getBridge().getWebView() : null);
    }
}
