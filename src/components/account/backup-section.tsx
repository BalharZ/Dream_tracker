import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDistanceToNow, format, isToday, isYesterday } from "date-fns";
import { CloudUpload, FileUp, History, Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProBadge } from "@/components/plan/pro-badge";
import { useAuth } from "@/hooks/use-auth";
import { usePlan } from "@/hooks/use-plan";
import { useToast } from "@/hooks/use-toast";
import { autoBackup, createBackup, listBackups, readBackupFile, restoreBackup, restoreFromFile, type BackupInfo } from "@/lib/backup";
import type { UserData } from "@/lib/export-data";

const KIND: Record<BackupInfo["kind"], string> = {
  auto: "Automatic",
  manual: "Made by you",
  before_restore: "Before a restore",
};

const when = (iso: string) => {
  const d = new Date(iso);
  const day = isToday(d) ? "Today" : isYesterday(d) ? "Yesterday" : format(d, "d MMM yyyy");
  return `${day}, ${format(d, "HH:mm")}`;
};

/** Runs the daily backup of Pro users in the background (mounted in MainLayout). */
export function AutoBackup() {
  const { user } = useAuth();
  const { isPro } = usePlan();
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !isPro) return;
    // Let the first screen load before reading everything.
    const timer = setTimeout(() => autoBackup(userId), 15000);
    return () => clearTimeout(timer);
  }, [userId, isPro]);
  return null;
}

type Choice = { label: string; run: () => Promise<void> };

/** S94: backups in Settings → Your data. */
export function BackupSection() {
  const { user } = useAuth();
  const { isPro, openPaywall } = usePlan();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const userId = user!.id;

  const { data: backups, error, isLoading } = useQuery({
    queryKey: ["backups", userId],
    queryFn: () => listBackups(userId),
    enabled: isPro,
    retry: false,
  });

  const onError = (title: string) => (err: Error) => toast({ title, description: err.message, variant: "destructive" });
  const backUp = useMutation({
    mutationFn: () => createBackup(userId, "manual"),
    onSuccess: () => toast({ title: "Backup saved" }),
    onError: onError("Backup failed"),
  });
  const restore = useMutation({
    mutationFn: (c: Choice) => c.run(),
    onSuccess: () => {
      setOpen(false);
      toast({ title: "Your data is restored", description: "What you had before is saved in the list of backups." });
    },
    onError: onError("Nothing was restored"),
    onSettled: () => setChoice(null),
  });

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { data, summary }: { data: UserData; summary: string } = await readBackupFile(file);
      setChoice({ label: `${file.name} (${summary})`, run: () => restoreFromFile(userId, data) });
    } catch (err) {
      onError("Can't use this file")(err as Error);
    }
  };

  const latest = backups?.find((b) => b.kind !== "before_restore");
  const status = !isPro
    ? "A copy of your data every day, ready to restore."
    : error
      ? error.message
      : isLoading
        ? "Loading…"
        : latest
          ? `Backed up automatically every day. Last backup ${formatDistanceToNow(new Date(latest.created_at), { addSuffix: true })}.`
          : "Backed up automatically every day you use the app.";

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-semibold">
        Backup
        {!isPro && <ProBadge />}
      </p>
      <p className="text-sm text-muted-foreground">{status}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          variant="outline"
          className="justify-start"
          disabled={backUp.isPending}
          onClick={() => (isPro ? backUp.mutate() : openPaywall("export"))}
        >
          {backUp.isPending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CloudUpload className="mr-2 h-5 w-5" />}
          Back up now
        </Button>
        <Button variant="outline" className="justify-start" onClick={() => (isPro ? setOpen(true) : openPaywall("export"))}>
          <History className="mr-2 h-5 w-5" />
          Restore from backup
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Restore from backup</DialogTitle>
            <DialogDescription>Pick the day to go back to.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {error && <p className="text-sm text-muted-foreground">{error.message}</p>}
            {backups?.length === 0 && <p className="text-sm text-muted-foreground">No backups yet.</p>}
            {!!backups?.length && (
              <ul className="max-h-[50vh] space-y-2 overflow-y-auto">
                {backups.map((b) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      className="w-full rounded-xl border p-3 text-left transition-colors hover:bg-muted"
                      onClick={() => setChoice({ label: when(b.created_at), run: () => restoreBackup(userId, b.id) })}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold">{when(b.created_at)}</span>
                        <span className="text-xs text-muted-foreground">{KIND[b.kind]}</span>
                      </span>
                      <span className="block text-sm text-muted-foreground">{b.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button variant="outline" className="w-full justify-start" onClick={() => fileInput.current?.click()}>
              <FileUp className="mr-2 h-5 w-5" />
              Use an exported JSON file
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!choice} onOpenChange={(o) => !o && !restore.isPending && setChoice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this backup?</AlertDialogTitle>
            <AlertDialogDescription>
              {choice?.label}. It replaces all your current dreams, goals, habits, history and rewards. The current state is
              backed up first, so you can go back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restore.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={restore.isPending}
              onClick={(e) => {
                e.preventDefault(); // Stay open until it is done.
                if (choice) restore.mutate(choice);
              }}
            >
              {restore.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
