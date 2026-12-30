package com.dreamtracker.app.theme;

import android.app.Activity;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.view.Window;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * S89: paints the Android system bars to match the web app (src/lib/theme.ts).
 * The top bar is always the navy of the app header; the bottom one follows the
 * light / dark look. The choice is stored, so the next start has it right away.
 */
@CapacitorPlugin(name = "AppTheme")
public class AppThemePlugin extends Plugin {
  private static final String PREFS = "app_theme";
  private static final String KEY_DARK = "dark";

  // Same values as --sidebar-background, --card and --background in src/index.css.
  private static final int NAVY = 0xFF0E152F;
  private static final int WHITE = 0xFFFFFFFF;
  private static final int PAGE_LIGHT = 0xFFF5F6FA;
  private static final int PAGE_DARK = 0xFF0B0F1E;

  @PluginMethod
  public void setDark(PluginCall call) {
    boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
    getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_DARK, dark).apply();
    getActivity().runOnUiThread(() -> {
      apply(getActivity(), getBridge().getWebView());
      call.resolve();
    });
  }

  /** Safe to call repeatedly; Capacitor's SystemBars resets the colours on rotation. */
  @SuppressWarnings("deprecation")
  public static void apply(Activity activity, WebView webView) {
    boolean dark = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_DARK, false);
    int bottom = dark ? NAVY : WHITE;
    Window window = activity.getWindow();

    WindowInsetsControllerCompat icons = WindowCompat.getInsetsController(window, window.getDecorView());
    icons.setAppearanceLightStatusBars(false);
    icons.setAppearanceLightNavigationBars(!dark);

    // Android 15+ ignores the bar colours and shows the window behind the bars.
    window.getDecorView().setBackground(new BarsBackground(NAVY, bottom));
    if (Build.VERSION.SDK_INT < 35) {
      window.setStatusBarColor(NAVY);
      // Dark navigation icons exist since Android 8; before that keep the bar dark.
      window.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 ? bottom : NAVY);
    }
    if (webView != null) webView.setBackgroundColor(dark ? PAGE_DARK : PAGE_LIGHT);
  }

  /** Upper half one colour, lower half the other; the WebView covers the middle. */
  private static class BarsBackground extends Drawable {
    private final Paint paint = new Paint();
    private final int top;
    private final int bottom;

    BarsBackground(int top, int bottom) {
      this.top = top;
      this.bottom = bottom;
    }

    @Override
    public void draw(@NonNull Canvas canvas) {
      Rect b = getBounds();
      paint.setColor(top);
      canvas.drawRect(b.left, b.top, b.right, b.exactCenterY(), paint);
      paint.setColor(bottom);
      canvas.drawRect(b.left, b.exactCenterY(), b.right, b.bottom, paint);
    }

    @Override
    public void setAlpha(int alpha) {}

    @Override
    public void setColorFilter(ColorFilter filter) {}

    @Override
    public int getOpacity() {
      return PixelFormat.OPAQUE;
    }
  }
}
