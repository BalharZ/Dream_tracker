package com.dreamtracker.app.reminders;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * Shared scheduling helpers for the custom, picture-capable habit reminders.
 *
 * Why a custom scheduler at all: @capacitor/local-notifications can only render
 * text (BigText) notifications and schedules repeating alarms inexactly on
 * Android. Here we schedule ONE self-repeating alarm per habit: when it
 * fires, {@link HabitReminderReceiver} downloads the dream image, posts a
 * BigPictureStyle notification and re-arms tomorrow's alarm.
 *
 * S93: the alarm is exact only when the user allowed "Alarms & reminders"
 * (Google Play reserves USE_EXACT_ALARM for alarm clocks and calendars).
 * Otherwise Android may deliver it up to about an hour late. Every reminder is
 * also stored, so {@link ReminderRestoreReceiver} can set it again.
 */
public class HabitReminderScheduler {
    public static final String CHANNEL_ID = "habit_reminders";
    public static final String EXTRA_ID = "id";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_IMAGE = "imageUrl";
    public static final String EXTRA_IMAGE_PATH = "imagePath";
    public static final String EXTRA_HOUR = "hour";
    public static final String EXTRA_MINUTE = "minute";
    // S72: alternate (positive/negative) content the receiver switches to per
    // day once the habit counts as neglected (negFrom, local midnight millis).
    public static final String EXTRA_ALT_BODY = "altBody";
    public static final String EXTRA_ALT_IMAGE = "altImageUrl";
    public static final String EXTRA_ALT_IMAGE_PATH = "altImagePath";
    public static final String EXTRA_NEG_FROM = "negFromMillis";
    public static final String EXTRA_BASE_NEG = "baseIsNegative";
    // S80: share of positive reminders (0-100) once negFrom has passed;
    // -1 = legacy S72 day-by-day alternation.
    public static final String EXTRA_POS_SHARE = "posShare";

    private static final String STORE = "habit_reminders";
    private static final String STORE_AT = "atMillis";
    // A reminder missed by less than this (phone off, late alarm) still comes.
    private static final long MAX_LATE_MS = 3 * 60 * 60 * 1000L;

    /** S72 alternate content for one reminder. */
    public static class Alt {
        public final String body;
        public final String imageUrl;
        public final String imagePath;
        public final long negFromMillis;
        public final boolean baseIsNegative;
        public final int posShare;

        public Alt(String body, String imageUrl, String imagePath, long negFromMillis,
                boolean baseIsNegative, int posShare) {
            this.body = body;
            this.imageUrl = imageUrl;
            this.imagePath = imagePath;
            this.negFromMillis = negFromMillis;
            this.baseIsNegative = baseIsNegative;
            this.posShare = posShare;
        }

        /**
         * Should this firing show the negative content? Before negFrom never;
         * after it, S80 posShare decides (0 = always, random otherwise), or the
         * S72 every-other-day alternation when the web build sent no share.
         */
        public boolean negativeNow(long nowMillis) {
            if (negFromMillis <= 0 || nowMillis < negFromMillis) return false;
            if (posShare >= 0) return Math.random() * 100 >= posShare;
            return negativeOn(nowMillis, negFromMillis);
        }
    }

    private static int piFlags(int base) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return base | PendingIntent.FLAG_IMMUTABLE;
        }
        return base;
    }

    /** Create the notification channel once (Android 8+). */
    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm =
                (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID, "Habit reminders", NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("Daily habit reminders");
                nm.createNotificationChannel(ch);
            }
        }
    }

    private static PendingIntent buildPendingIntent(Context ctx, int id, int flags,
            String title, String body, String imageUrl, String imagePath, int hour, int minute, Alt alt) {
        Intent i = new Intent(ctx, HabitReminderReceiver.class);
        i.putExtra(EXTRA_ID, id);
        i.putExtra(EXTRA_TITLE, title);
        i.putExtra(EXTRA_BODY, body);
        i.putExtra(EXTRA_IMAGE, imageUrl);
        i.putExtra(EXTRA_IMAGE_PATH, imagePath);
        i.putExtra(EXTRA_HOUR, hour);
        i.putExtra(EXTRA_MINUTE, minute);
        if (alt != null) {
            i.putExtra(EXTRA_ALT_BODY, alt.body);
            i.putExtra(EXTRA_ALT_IMAGE, alt.imageUrl);
            i.putExtra(EXTRA_ALT_IMAGE_PATH, alt.imagePath);
            i.putExtra(EXTRA_NEG_FROM, alt.negFromMillis);
            i.putExtra(EXTRA_BASE_NEG, alt.baseIsNegative);
            i.putExtra(EXTRA_POS_SHARE, alt.posShare);
        }
        return PendingIntent.getBroadcast(ctx, id, i, piFlags(flags));
    }

    /** Next time the clock shows hour:minute. */
    public static long nextAt(int hour, int minute) {
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, hour);
        next.set(Calendar.MINUTE, minute);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) {
            next.add(Calendar.DAY_OF_YEAR, 1);
        }
        return next.getTimeInMillis();
    }

    /** Store one habit's reminder and set its alarm (alt = S72 content, may be null). */
    public static void schedule(Context ctx, int id, long atMillis,
            String title, String body, String imageUrl, String imagePath, int hour, int minute, Alt alt) {
        save(ctx, id, atMillis, title, body, imageUrl, imagePath, hour, minute, alt);
        setAlarm(ctx, id, atMillis, title, body, imageUrl, imagePath, hour, minute, alt);
    }

    private static SharedPreferences store(Context ctx) {
        return ctx.getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    private static void save(Context ctx, int id, long atMillis, String title, String body,
            String imageUrl, String imagePath, int hour, int minute, Alt alt) {
        try {
            JSONObject o = new JSONObject();
            o.put(STORE_AT, atMillis);
            o.put(EXTRA_TITLE, title);
            o.put(EXTRA_BODY, body);
            o.put(EXTRA_IMAGE, imageUrl);
            o.put(EXTRA_IMAGE_PATH, imagePath);
            o.put(EXTRA_HOUR, hour);
            o.put(EXTRA_MINUTE, minute);
            if (alt != null) {
                o.put(EXTRA_ALT_BODY, alt.body);
                o.put(EXTRA_ALT_IMAGE, alt.imageUrl);
                o.put(EXTRA_ALT_IMAGE_PATH, alt.imagePath);
                o.put(EXTRA_NEG_FROM, alt.negFromMillis);
                o.put(EXTRA_BASE_NEG, alt.baseIsNegative);
                o.put(EXTRA_POS_SHARE, alt.posShare);
            }
            store(ctx).edit().putString(String.valueOf(id), o.toString()).apply();
        } catch (JSONException e) {
            // The alarm still works, it just won't survive a restart.
        }
    }

    /** Set the alarms of all stored reminders again (see ReminderRestoreReceiver). */
    public static void restoreAll(Context ctx) {
        for (java.util.Map.Entry<String, ?> entry : store(ctx).getAll().entrySet()) {
            try {
                int id = Integer.parseInt(entry.getKey());
                JSONObject o = new JSONObject((String) entry.getValue());
                Alt alt = o.has(EXTRA_NEG_FROM)
                    ? new Alt(o.optString(EXTRA_ALT_BODY), o.optString(EXTRA_ALT_IMAGE),
                        o.optString(EXTRA_ALT_IMAGE_PATH), o.getLong(EXTRA_NEG_FROM),
                        o.optBoolean(EXTRA_BASE_NEG), o.optInt(EXTRA_POS_SHARE, -1))
                    : null;
                int hour = o.getInt(EXTRA_HOUR);
                int minute = o.getInt(EXTRA_MINUTE);
                // Firing stores the next day's time, so a past one wasn't shown yet.
                long at = o.getLong(STORE_AT);
                if (at < System.currentTimeMillis() - MAX_LATE_MS) at = nextAt(hour, minute);
                setAlarm(ctx, id, at, o.optString(EXTRA_TITLE), o.optString(EXTRA_BODY),
                    o.optString(EXTRA_IMAGE), o.optString(EXTRA_IMAGE_PATH), hour, minute, alt);
            } catch (JSONException | RuntimeException e) {
                // Skip a broken entry; the next app start stores it again.
            }
        }
    }

    private static void setAlarm(Context ctx, int id, long atMillis,
            String title, String body, String imageUrl, String imagePath, int hour, int minute, Alt alt) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = buildPendingIntent(
            ctx, id, PendingIntent.FLAG_UPDATE_CURRENT, title, body, imageUrl, imagePath, hour, minute, alt);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi);
            } catch (SecurityException e) {
                // Exact alarms not allowed: Android picks the moment.
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi);
            }
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, atMillis, pi);
        }
    }

    /**
     * S72: negative content on the first neglected day, then every other day
     * (mirrors negativeOn() in src/lib/local-notifications.ts).
     */
    public static boolean negativeOn(long nowMillis, long negFromMillis) {
        if (negFromMillis <= 0 || nowMillis < negFromMillis) return false;
        java.util.Calendar day = java.util.Calendar.getInstance();
        day.setTimeInMillis(nowMillis);
        day.set(java.util.Calendar.HOUR_OF_DAY, 0);
        day.set(java.util.Calendar.MINUTE, 0);
        day.set(java.util.Calendar.SECOND, 0);
        day.set(java.util.Calendar.MILLISECOND, 0);
        // Round: a DST change makes one day 23 or 25 hours long.
        long days = Math.round((day.getTimeInMillis() - negFromMillis) / 86400000.0);
        return days % 2 == 0;
    }

    /** Cancel a habit's pending alarm (does not clear an already-shown notification). */
    public static void cancel(Context ctx, int id) {
        store(ctx).edit().remove(String.valueOf(id)).apply();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(
            ctx, id, new Intent(ctx, HabitReminderReceiver.class),
            piFlags(PendingIntent.FLAG_NO_CREATE));
        if (pi != null && am != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }
}
