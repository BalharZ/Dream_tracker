import { useState } from "react";
import { Bug, Copy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

const SUPPORT_EMAIL = "balhar@dreamitcompany.cz";
// Mail apps cut off or refuse very long mailto links.
const MAX_LENGTH = 1500;

/**
 * S95: opens the user's own mail app with the report filled in, so they see
 * what is sent and the answer comes back to them. mailto: works in the Android
 * app too (Capacitor passes it to the system).
 */
export function ReportBug({ appVersion }: { appVersion?: string | null }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const body = [
    text.trim(),
    "",
    "---",
    `App: ${appVersion ? `Android ${appVersion}` : "web"}`,
    `Device: ${navigator.userAgent}`,
  ].join("\r\n");
  const href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("LifeVoyage bug report")}&body=${encodeURIComponent(body)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      toast({ title: "Report copied", description: `Paste it into an email to ${SUPPORT_EMAIL}.` });
    } catch {
      toast({ title: "Couldn't copy the report", variant: "destructive" });
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full justify-start">
          <Bug className="mr-2 h-5 w-5" />
          Report a bug
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report a bug</DialogTitle>
          <DialogDescription>What happened, and what did you expect instead?</DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_LENGTH}
          rows={6}
          aria-label="Describe the bug"
          placeholder="I tapped… and then…"
        />
        <p className="text-xs text-muted-foreground">
          Your email app opens with the report ready to send. Your app version and device type are added to it.
        </p>
        <div className="grid gap-2">
          {text.trim() ? (
            <Button asChild>
              <a href={href}>
                <Mail className="mr-2 h-5 w-5" />
                Open email
              </a>
            </Button>
          ) : (
            <Button disabled>
              <Mail className="mr-2 h-5 w-5" />
              Open email
            </Button>
          )}
          <Button variant="outline" onClick={copy} disabled={!text.trim()}>
            <Copy className="mr-2 h-5 w-5" />
            Copy report
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          No email app? Copy the report and send it to <span className="inline-block select-all">{SUPPORT_EMAIL}</span>.
        </p>
      </DialogContent>
    </Dialog>
  );
}
