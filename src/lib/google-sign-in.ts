import { Capacitor, registerPlugin } from "@capacitor/core";
import { supabase } from "@/lib/supabase";

// S76: Sign in with Google.
// - Browser: Supabase OAuth redirect (Google → Supabase → back to this site).
// - Android app: Google blocks its OAuth page inside WebViews, so the native
//   GoogleSignInPlugin gets an ID token from Credential Manager and we pass it
//   to supabase.auth.signInWithIdToken.
// The button only shows when VITE_GOOGLE_WEB_CLIENT_ID is set (the OAuth
// "Web application" client id; Google must also be enabled in Supabase →
// Authentication → Providers). Setup: docs/RELEASE.md.

interface GoogleSignInPlugin {
  signIn(options: { webClientId: string; nonce?: string }): Promise<{ idToken: string; email?: string }>;
  signOut(): Promise<void>;
}

const GoogleSignIn = registerPlugin<GoogleSignInPlugin>("GoogleSignIn");

const webClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim() || "";

export const googleSignInEnabled = webClientId.length > 0;

export class GoogleSignInCancelled extends Error {
  constructor() {
    super("Cancelled");
  }
}

function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Starts Google sign-in. In the browser this navigates away (resolves only if
 * the redirect fails to start). In the app it resolves once Supabase has a
 * session; onAuthStateChange in use-auth picks the user up.
 */
export async function signInWithGoogle(): Promise<void> {
  if (!isNativeApp()) {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      // Trailing slash so it matches the Supabase allow-list entries
      // ("https://…/**"); otherwise Supabase falls back to the Site URL.
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (!Capacitor.isPluginAvailable("GoogleSignIn")) {
    throw new Error("Update the app to sign in with Google (Settings → Download the app).");
  }

  // Google puts the hashed nonce into the token, Supabase gets the raw one and
  // checks they match — protects against replayed tokens.
  const rawNonce = crypto.randomUUID();
  const hashedNonce = await sha256Hex(rawNonce);

  let idToken: string;
  try {
    ({ idToken } = await GoogleSignIn.signIn({ webClientId, nonce: hashedNonce }));
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "cancelled") throw new GoogleSignInCancelled();
    if (code === "no_account") throw new Error("No Google account on this phone. Add one in Android settings.");
    throw new Error((e as Error)?.message || "Google sign-in failed");
  }

  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: idToken,
    nonce: rawNonce,
  });
  if (error) throw new Error(error.message);
}

/** Forget the picked Google account in the app (no-op in the browser). */
export function clearNativeGoogleAccount(): void {
  if (!isNativeApp() || !Capacitor.isPluginAvailable("GoogleSignIn")) return;
  GoogleSignIn.signOut().catch(() => {});
}
