package com.dreamtracker.app.auth;

import android.os.CancellationSignal;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * S76: native "Sign in with Google" for the WebView app. Google blocks its web
 * OAuth page inside WebViews, so the app asks Android's Credential Manager for
 * a Google ID token and the web layer hands it to
 * supabase.auth.signInWithIdToken (src/lib/google-sign-in.ts).
 *
 * Needs an OAuth "Web application" client (its id is passed in as
 * webClientId) plus an "Android" client for this package + signing SHA-1 in
 * the same Google Cloud project — see docs/RELEASE.md.
 */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {

    @PluginMethod
    public void signIn(final PluginCall call) {
        String webClientId = call.getString("webClientId");
        if (webClientId == null || webClientId.isEmpty()) {
            call.reject("Missing webClientId", "config");
            return;
        }
        GetSignInWithGoogleOption.Builder option = new GetSignInWithGoogleOption.Builder(webClientId);
        String nonce = call.getString("nonce");
        if (nonce != null && !nonce.isEmpty()) option.setNonce(nonce);

        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(option.build())
            .build();

        CredentialManager manager = CredentialManager.create(getContext());
        manager.getCredentialAsync(
            getActivity(),
            request,
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential credential = response.getCredential();
                    if (credential instanceof CustomCredential
                        && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                        try {
                            GoogleIdTokenCredential google = GoogleIdTokenCredential.createFrom(credential.getData());
                            JSObject ret = new JSObject();
                            ret.put("idToken", google.getIdToken());
                            ret.put("email", google.getId());
                            ret.put("displayName", google.getDisplayName());
                            call.resolve(ret);
                        } catch (Exception e) {
                            call.reject("Invalid Google credential: " + e.getMessage(), "invalid");
                        }
                    } else {
                        call.reject("Unexpected credential type", "invalid");
                    }
                }

                @Override
                public void onError(@NonNull GetCredentialException e) {
                    if (e instanceof GetCredentialCancellationException) {
                        call.reject("Cancelled", "cancelled");
                    } else if (e instanceof NoCredentialException) {
                        call.reject("No Google account available on this device", "no_account");
                    } else {
                        call.reject(e.getType() + ": " + e.getMessage(), "failed");
                    }
                }
            }
        );
    }

    /** Forget the chosen account so the next sign-in shows the picker again. */
    @PluginMethod
    public void signOut(final PluginCall call) {
        CredentialManager manager = CredentialManager.create(getContext());
        manager.clearCredentialStateAsync(
            new ClearCredentialStateRequest(),
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override
                public void onResult(Void result) {
                    call.resolve();
                }

                @Override
                public void onError(@NonNull ClearCredentialException e) {
                    // Not fatal — Supabase sign-out already happened.
                    call.resolve();
                }
            }
        );
    }
}
