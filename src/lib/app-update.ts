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
async function newerApk(): Promise<string | null> {
  if (!Capacitor.isNativePlatform() || IS_DEV_CHANNEL) return null;
  const info = await getNativeAppInfo();
  if (info?.installer === "com.android.vending") return null;
  const res = await fetch("/app-version.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`app-version.json: ${res.status}`);
  const { android } = (await res.json()) as { android?: string };
  if (!android) return null;
  // No version = APK from before S79, i.e. outdated.
  return info?.versionName && !isOlderVersion(info.versionName, android) ? null : android;
}

/** The check on every start: silent when offline or after "Later" today. */
export async function findAppUpdate(): Promise<string | null> {
  try {
    const version = await newerApk();
    return version && localStorage.getItem(SNOOZE_KEY) !== `${version} ${today()}` ? version : null;
  } catch {
    return null;
  }
}

const OFFER_EVENT = "app-update-offer";
const RELOADED_KEY = "app_update_reloaded";

/** AppUpdatePrompt listens here, so the button in Settings opens the same dialog. */
export function onUpdateOffer(show: (version: string) => void) {
  const handler = (e: Event) => show((e as CustomEvent<string>).detail);
  window.addEventListener(OFFER_EVENT, handler);
  return () => window.removeEventListener(OFFER_EVENT, handler);
}

/** True when the server already has a newer web build than the one running. */
async function newerWebBuild(): Promise<boolean> {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  if (!running) return false; // Local development.
  const res = await fetch("/", { cache: "no-store" });
  if (!res.ok) throw new Error(`index: ${res.status}`);
  return !(await res.text()).includes(new URL(running.src).pathname);
}

/**
 * S94: "Check for updates" in Settings. Offers a newer APK, otherwise reloads
 * into a newer web build, otherwise reports that everything is current.
 * Throws when offline.
 */
export async function checkForUpdates(): Promise<"app" | "web" | "current"> {
  const version = await newerApk();
  if (version) {
    window.dispatchEvent(new CustomEvent(OFFER_EVENT, { detail: version }));
    return "app";
  }
  if (!(await newerWebBuild())) return "current";
  sessionStorage.setItem(RELOADED_KEY, "1");
  window.location.reload();
  return "web";
}

/** Once after checkForUpdates() has reloaded the app into a new version. */
export function takeJustUpdated(): boolean {
  const updated = sessionStorage.getItem(RELOADED_KEY) === "1";
  sessionStorage.removeItem(RELOADED_KEY);
  return updated;
}

export function snoozeAppUpdate(version: string) {
  localStorage.setItem(SNOOZE_KEY, `${version} ${today()}`);
}

/** Opens the phone's browser, which downloads the APK (the WebView cannot). */
export function downloadLatestApk() {
  return openExternalUrl(`${window.location.origin}${ANDROID_APK_URL}?v=${Date.now()}`);
}
