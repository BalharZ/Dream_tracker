import { supabase } from "@/lib/supabase";

// S75: permanent account deletion (Google Play requires it in the app and on
// the web). The rows and the login go in one transaction in the
// delete_my_account() RPC (supabase/sql/S75_delete_account.sql); uploaded
// images have to go through the Storage API first, while the user still exists.

const AFTER_LOGIN_KEY = "ns-delete-account-after-login";

/** Remember that the visitor came to log in only to delete the account. */
export function requestDeleteAfterLogin(): void {
  try {
    sessionStorage.setItem(AFTER_LOGIN_KEY, "1");
  } catch {
    // Private mode: they can still reach it from Settings.
  }
}

/** True once after such a login. */
export function takeDeleteAfterLogin(): boolean {
  try {
    const wanted = sessionStorage.getItem(AFTER_LOGIN_KEY) === "1";
    sessionStorage.removeItem(AFTER_LOGIN_KEY);
    return wanted;
  } catch {
    return false;
  }
}

async function deleteUploadedImages(userId: string): Promise<void> {
  const bucket = supabase.storage.from("images");
  const page = 100;
  // Always read the first page: the previous one has just been deleted.
  for (;;) {
    const { data: files, error } = await bucket.list(userId, { limit: page });
    if (error) throw new Error(error.message);
    if (!files || files.length === 0) return;
    const { data: removed, error: removeError } = await bucket.remove(files.map((f) => `${userId}/${f.name}`));
    if (removeError) throw new Error(removeError.message);
    // Without the delete policy Storage reports success and removes nothing.
    if (!removed || removed.length === 0) throw new Error("Your uploaded images couldn't be deleted.");
  }
}

export async function deleteAccount(userId: string): Promise<void> {
  // Check that the function is there before touching anything.
  const { error: notReady } = await supabase.rpc("delete_my_account", { dry_run: true });
  if (notReady) {
    throw new Error(
      notReady.code === "PGRST202" ? "Account deletion isn't available yet. Nothing was deleted." : notReady.message,
    );
  }
  await deleteUploadedImages(userId);
  const { error } = await supabase.rpc("delete_my_account", { dry_run: false });
  if (error) throw new Error(error.message);
}
