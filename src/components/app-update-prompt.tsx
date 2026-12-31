import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { BoatMark } from "@/components/ui/boat-mark";
import { downloadLatestApk, findAppUpdate, onUpdateOffer, snoozeAppUpdate, takeJustUpdated } from "@/lib/app-update";

/**
 * S86: Android app only. Offers the newer APK after login, on start and when
 * the app comes back to the foreground. "Later" stays quiet until tomorrow.
 */
export function AppUpdatePrompt() {
  const { toast } = useToast();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => onUpdateOffer(setVersion), []);
  useEffect(() => {
    if (takeJustUpdated()) toast({ title: "LifeVoyage is updated", description: "You have the latest version." });
  }, [toast]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      findAppUpdate().then((found) => active && setVersion(found));
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const later = () => {
    if (version) snoozeAppUpdate(version);
    setVersion(null);
  };

  return (
    <Dialog open={!!version} onOpenChange={(open) => !open && later()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <span className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-sidebar">
            <BoatMark className="h-10 w-10" />
          </span>
          <DialogTitle>A new version is ready</DialogTitle>
          <DialogDescription>
            Download LifeVoyage {version}, open the file and tap Update. Your dreams and habits stay as they are.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Button
            onClick={() => {
              downloadLatestApk();
              later();
            }}
          >
            Download update
          </Button>
          <Button variant="ghost" onClick={later}>
            Later
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
