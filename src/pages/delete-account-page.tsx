import { Link } from "wouter";
import { Loader2 } from "lucide-react";
import { DeleteAccountButton } from "@/components/account/delete-account-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { requestDeleteAfterLogin } from "@/lib/delete-account";

/**
 * S75: public page (no login needed to read it). Its address goes to Play
 * Console → Data safety → "Delete account URL", so it has to name the app, the
 * steps, and what is deleted or kept.
 */
export default function DeleteAccountPage() {
  const { user, isLoading } = useAuth();

  return (
    <div className="mx-auto w-full max-w-2xl p-4">
      <Card className="space-y-6 p-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">Delete your LifeVoyage account</h1>
          <p className="text-muted-foreground">
            You can delete your account here or in the app. You don't need to have the app installed.
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="font-semibold">How to do it</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>On this page: log in, tap Delete account and confirm.</li>
            <li>In the app: Settings → Account → Delete account.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">What gets deleted</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Your login and e-mail address</li>
            <li>Dreams, goals, habits, progress history, rewards and calendar events</li>
            <li>Images you uploaded</li>
            <li>Reminder settings and the home-screen widget's access</li>
          </ul>
          <p className="text-sm text-muted-foreground">
            It happens right away and can't be undone. Backup copies are gone within 30 days. Payment records, if you
            bought a plan, are kept as long as tax law requires. More in the{" "}
            <a href="https://www.dreamitcompany.cz/lifevoyage/privacy" className="underline">
              Privacy Policy
            </a>
            .
          </p>
          <p className="text-sm text-muted-foreground">
            Want to keep a copy? First use Settings → Your data → Export data.
          </p>
        </section>

        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : user ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Signed in as <span className="font-medium break-all text-foreground">{user.email}</span>
            </p>
            <DeleteAccountButton />
          </div>
        ) : (
          <Button className="w-full" asChild>
            <Link href="/auth" onClick={requestDeleteAfterLogin}>
              Log in to delete your account
            </Link>
          </Button>
        )}
      </Card>
    </div>
  );
}
