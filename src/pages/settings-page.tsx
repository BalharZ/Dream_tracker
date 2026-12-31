import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Capacitor } from "@capacitor/core";
import { checkForUpdates } from "@/lib/app-update";
import { useEffect, useState } from "react";
import { getNativeAppInfo, type NativeAppInfo } from "@/lib/widget-refresh";
import {
  Check,
  Crown,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
} from "lucide-react";
import { ExactTimeHint } from "@/components/habits/exact-time-hint";
import { BackupSection } from "@/components/account/backup-section";
import { ReportBug } from "@/components/account/report-bug";
import { PRO_FEATURES } from "@/components/plan/paywall-dialog";
import { ProBadge } from "@/components/plan/pro-badge";
import { DeleteAccountButton } from "@/components/account/delete-account-button";
import { useToast } from "@/hooks/use-toast";
import { exportJson } from "@/lib/export-data";
import { setTheme, useThemeChoice } from "@/lib/theme";
import { FREE_LIMITS, usePlan, type Plan } from "@/hooks/use-plan";
import { ANDROID_APK_NAME, ANDROID_APK_URL, FEATURES, IS_DEV_CHANNEL, isOwner } from "@/lib/channel";

// S59/S94: raw JSON is free for everyone, the nicer formats are Pro.
const EXPORTS = [
  { id: "excel", label: "Excel", Icon: FileSpreadsheet, pro: true },
  { id: "pdf", label: "PDF report", Icon: FileText, pro: true },
  { id: "json", label: "Raw data (JSON)", Icon: FileJson, pro: false },
] as const;
type ExportId = (typeof EXPORTS)[number]["id"];

const PLAN_NAMES: Record<Plan, string> = { free: "Free", pro: "Pro", pro_ai: "Pro + AI" };

export default function SettingsPage() {
  const { user, logoutMutation } = useAuth();
  const { plan, isPro, setTestPlan, openPaywall } = usePlan();
  const { toast } = useToast();
  const theme = useThemeChoice();
  const [exporting, setExporting] = useState<ExportId | null>(null);
  const [checking, setChecking] = useState(false);

  const runExport = async (id: ExportId) => {
    if (!user) return;
    setExporting(id);
    try {
      // The Excel and PDF code is only downloaded when it is needed.
      const saved =
        id === "json"
          ? await exportJson(user.id, user.email)
          : await import("@/lib/report").then((m) => (id === "excel" ? m.exportExcel(user.id) : m.exportPdf(user.id)));
      if (saved) toast({ title: "File saved" });
    } catch (error: any) {
      toast({ title: "Export failed", description: error?.message, variant: "destructive" });
    } finally {
      setExporting(null);
    }
  };

  const runUpdateCheck = async () => {
    setChecking(true);
    try {
      const result = await checkForUpdates();
      if (result === "current") {
        toast({
          title: "You're up to date",
          description: appInfo?.versionName ? `LifeVoyage ${appInfo.versionName} is the latest version.` : "You have the latest version.",
        });
      }
      if (result === "web") return; // Reloading; keep the spinner.
    } catch {
      toast({ title: "Couldn't check for updates", description: "Check your internet connection and try again.", variant: "destructive" });
    }
    setChecking(false);
  };
  const isNative = Capacitor.isNativePlatform();
  // S79: which APK is installed ("1.0.79"); null = older than S79.
  const [appInfo, setAppInfo] = useState<NativeAppInfo | null | undefined>(undefined);
  useEffect(() => {
    if (isNative) getNativeAppInfo().then(setAppInfo);
  }, [isNative]);

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeader title="Settings" description="Your account and the app" />

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Appearance">
            {([["dark", "Dark", Moon], ["light", "Light", Sun], ["system", "System", Smartphone]] as const).map(([value, label, Icon]) => (
              <Button
                key={value}
                variant={theme === value ? "default" : "ghost"}
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
              >
                <Icon />
                {label}
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">System follows the setting of your phone or computer.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">Signed in as</p>
            <p className="font-medium break-all">{user?.email}</p>
          </div>
          <Button
            variant="outline"
            className="w-full justify-start"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            <LogOut className="mr-2 h-5 w-5" />
            Log out
          </Button>
          <DeleteAccountButton />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-gold-deep" />
            Plan
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm text-muted-foreground">Current plan</p>
              <p className="font-medium">{PLAN_NAMES[plan]}</p>
              {!isPro && (
                <p className="text-xs text-muted-foreground">
                  Free: {FREE_LIMITS.dreams} dreams, {FREE_LIMITS.goals} goals, {FREE_LIMITS.rewards} rewards,{" "}
                  {FREE_LIMITS.habits} active habits
                </p>
              )}
            </div>
            {!isPro && <Button onClick={() => openPaywall("upgrade")}>See Pro</Button>}
          </div>
          <div>
            {!isPro && <p className="mb-1.5 text-sm font-semibold">Pro adds</p>}
            <ul className="space-y-1.5 text-sm">
              {PRO_FEATURES.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className={`mt-0.5 h-4 w-4 shrink-0 ${isPro ? "text-success" : "text-gold-deep"}`} />
                  {f}
                </li>
              ))}
            </ul>
          </div>
          {/* S57: TEST switch until payments exist (S66 replaces it with the
              entitlements table). Only changes this device. Live app: owner
              account only; dev app: everyone (testers). */}
          {(IS_DEV_CHANNEL || isOwner(user?.email)) && (
          <div className="space-y-2 rounded-lg border border-dashed p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Test mode — simulate a plan
            </p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PLAN_NAMES) as Plan[]).filter((p) => p !== "pro_ai" || FEATURES.aiPlan).map((p) => (
                <Button key={p} size="sm" variant={plan === p ? "default" : "outline"} onClick={() => setTestPlan(p)}>
                  {PLAN_NAMES[p]}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Test switch for the owner and testers. It changes the plan on this device only.
            </p>
          </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-primary" />
            Your data
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-semibold">Export</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {EXPORTS.map(({ id, label, Icon, pro }) => (
                <Button
                  key={id}
                  variant="outline"
                  className="justify-start"
                  disabled={exporting !== null}
                  onClick={() => (pro && !isPro ? openPaywall("export") : runExport(id))}
                >
                  {exporting === id ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Icon className="mr-2 h-5 w-5" />}
                  {label}
                  {pro && !isPro && <ProBadge className="ml-auto" />}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Your dreams, goals, habits, history and rewards. The raw copy is free in every plan.
            </p>
          </div>
          <BackupSection />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>App</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isNative ? (
            <div className="space-y-4">
              <ExactTimeHint />
              <div className="space-y-1">
                <Button variant="outline" className="w-full justify-start" onClick={runUpdateCheck} disabled={checking}>
                  {checking ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <RefreshCw className="mr-2 h-5 w-5" />}
                  Check for updates
                </Button>
                {appInfo !== undefined && (
                  <p className="text-xs text-muted-foreground">
                    Installed app: {appInfo?.versionName ? `v${appInfo.versionName}` : "older version, please update"}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <Button variant="outline" className="w-full justify-start" asChild>
                <a href={ANDROID_APK_URL} download={ANDROID_APK_NAME}>
                  <Download className="mr-2 h-5 w-5" />
                  Get Android app
                </a>
              </Button>
              <p className="text-xs text-muted-foreground">
                Download the Android app (APK).
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Help</CardTitle>
        </CardHeader>
        <CardContent>
          <ReportBug appVersion={isNative ? appInfo?.versionName || "unknown version" : null} />
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        <a href="https://www.dreamitcompany.cz/lifevoyage/privacy" target="_blank" rel="noreferrer" className="underline">Privacy Policy</a>
        {" · "}
        <a href="https://www.dreamitcompany.cz/lifevoyage/terms" target="_blank" rel="noreferrer" className="underline">Terms of Use</a>
      </p>
    </div>
  );
}
