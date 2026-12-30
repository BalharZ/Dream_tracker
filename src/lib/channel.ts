/**
 * Release channel, fixed at build time in vite.config.ts:
 *  - "live": the production deploy from the `main` branch — the web app the
 *    Google Play app (com.dreamtracker.app) loads.
 *  - "dev":  every other deploy (the `dev` branch, local `npm run dev`) — the
 *    web app the "LifeVoyage Dev" test app (com.dreamtracker.app.dev) loads.
 *
 * Unfinished features stay in the code and are switched on only in dev, so
 * nothing has to be cut out of `main` and merged back later.
 */
declare const __APP_CHANNEL__: "live" | "dev";

export const APP_CHANNEL = __APP_CHANNEL__;
export const IS_DEV_CHANNEL = APP_CHANNEL === "dev";

// Served from public/ by Vercel; the native shell loads the live site so the
// download button only makes sense in a regular browser.
// The dev deploy hands out the "LifeVoyage Dev" test app instead.
export const ANDROID_APK_URL = IS_DEV_CHANNEL ? "/NorthstarDev.apk" : "/DreamTracker.apk";
export const ANDROID_APK_NAME = IS_DEV_CHANNEL ? "NorthstarDev.apk" : "LifeVoyage.apk";

export const FEATURES = {
  /** S60/S64: coach chat (guide now, AI later) — not ready for the store yet. */
  coach: IS_DEV_CHANNEL,
  /** Pro + AI subscription; the store launch sells Pro only. */
  aiPlan: IS_DEV_CHANNEL,
};

/** Accounts that see the plan test switch in the live app (owner). */
const OWNER_EMAILS = ["balharzdenek@gmail.com"];

export const isOwner = (email: string | null | undefined) =>
  !!email && OWNER_EMAILS.includes(email.trim().toLowerCase());
