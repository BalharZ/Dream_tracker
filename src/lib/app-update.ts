import { Capacitor } from "@capacitor/core";
import { format } from "date-fns";
import { ANDROID_APK_URL, IS_DEV_CHANNEL } from "@/lib/channel";
import { openExternalUrl } from "@/lib/local-notifications";
import { getNativeAppInfo } from "@/lib/widget-refresh";

const SNOOZE_KEY = "app_update_snoozed";
const today = () => format(new Date(), "yyyy-MM-dd");

/** "1.0.9" < "1.0.85": compares part by part, not as text. */
export function isOlderVersion(installed: string, latest: string): boolean {
  const a = installed.split(".").map((n) => parseInt(n, 10) || 0);
  const b = latest.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  }
  return false;
}

/**
 * S86: version of the newer APK on the web, or null when there is nothing to
 * offer. /app-version.json comes from android/app/build.gradle (vite.config).
 * Never for installs from Google Play: Play updates those itself and forbids
 * apps from updating any other way. The dev app has its own, older APK.
 */
export async function findAppUpdate(): Promise<string | null> {
  if (!Capacitor.isNativePlatform() || IS_DEV_CHANNEL) return null;
  try {
    const info = await getNativeAppInfo();
    if (info?.installer === "com.android.vending") return null;
    const res = await fetch("/app-version.json", { cache: "no-store" });
    if (!res.ok) return null;
    const { android } = (await res.json()) as { android?: string };
    if (!android) return null;
    // No version = APK from before S79, i.e. outdated.
    if (info?.versionName && !isOlderVersion(info.versionName, android)) return null;
    if (localStorage.getItem(SNOOZE_KEY) === `${android} ${today()}`) return null;
    return android;
  } catch {
    return null; // Offline: ask next time.
  }
}

export function snoozeAppUpdate(version: string) {
  localStorage.setItem(SNOOZE_KEY, `${version} ${today()}`);
}

/** Opens the phone's browser, which downloads the APK (the WebView cannot). */
export function downloadLatestApk() {
  return openExternalUrl(`${window.location.origin}${ANDROID_APK_URL}?v=${Date.now()}`);
}
