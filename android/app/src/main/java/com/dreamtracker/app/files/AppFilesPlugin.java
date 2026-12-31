package com.dreamtracker.app.files;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * S94: saves an exported file where the user chooses (phone, Google Drive…).
 * The WebView can't download files the page has created itself.
 *
 * Two steps on purpose: Android may store the pending save() call while the
 * system picker is open, and with the file inside it would be too large.
 */
@CapacitorPlugin(name = "AppFiles")
public class AppFilesPlugin extends Plugin {

  private File prepared() {
    return new File(getContext().getCacheDir(), "export.tmp");
  }

  /** data = base64 content; kept until save() copies it out. */
  @PluginMethod
  public void prepare(PluginCall call) {
    String data = call.getString("data");
    if (data == null) {
      call.reject("data required");
      return;
    }
    try (OutputStream out = new FileOutputStream(prepared())) {
      out.write(Base64.decode(data, Base64.DEFAULT));
      call.resolve();
    } catch (IOException | IllegalArgumentException e) {
      call.reject("prepare failed: " + e.getMessage());
    }
  }

  /** Opens the system "save as" screen. Resolves { saved: false } when the user backs out. */
  @PluginMethod
  public void save(PluginCall call) {
    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .setType(call.getString("mime", "application/octet-stream"))
        .putExtra(Intent.EXTRA_TITLE, call.getString("name", "export"));
    try {
      startActivityForResult(call, intent, "saveResult");
    } catch (RuntimeException e) {
      call.reject("No app to save the file with");
    }
  }

  @ActivityCallback
  private void saveResult(PluginCall call, ActivityResult result) {
    if (call == null) return;
    Uri target = result.getData() != null ? result.getData().getData() : null;
    if (result.getResultCode() != Activity.RESULT_OK || target == null) {
      prepared().delete();
      call.resolve(new JSObject().put("saved", false));
      return;
    }
    // Off the main thread: the target may be a cloud drive.
    new Thread(() -> {
      try (InputStream in = new FileInputStream(prepared());
           OutputStream out = getContext().getContentResolver().openOutputStream(target)) {
        if (out == null) throw new IOException("target not writable");
        byte[] buffer = new byte[64 * 1024];
        for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
        out.flush();
        call.resolve(new JSObject().put("saved", true));
      } catch (IOException | RuntimeException e) {
        call.reject("save failed: " + e.getMessage());
      } finally {
        prepared().delete();
      }
    }).start();
  }
}
