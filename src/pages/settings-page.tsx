import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Capacitor } from "@capacitor/core";
import { downloadLatestApk } from "@/lib/app-update";
import { useEffect, useState } from "react";
import { getNativeAppInfo, type NativeAppInfo } from "@/lib/widget-refresh";
import {
  CloudUpload,
  Crown,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
} from "lucide-react";
import { ExactTimeHint } from "@/components/habits/exact-time-hint";
import { DeleteAccountButton } from "@/components/account/delete-account-button";
import { useToast } from "@/hooks/use-toast";
import { exportUserData } from "@/lib/export-data";
import { setTheme, useTheme } from "@/lib/theme";
import { FREE_LIMITS, usePlan, type Plan } from "@/hooks/use-plan";
import { ANDROID_APK_NAME, ANDROID_APK_URL, FEATURES, IS_DEV_CHANNEL, isOwner } from "@/lib/channel";

// S59: nicer exports are Pro — shown greyed out next to the free JSON.
const PRO_EXPORTS = [
  { label: "Excel spreadsheet", Icon: FileSpreadsheet },
  { label: "PDF report", Icon: FileText },
  { label: "Automatic backup", Icon: CloudUpload },
  { label: "Restore from backup", Icon: History },
];

const PLAN_NAMES: Record<Plan, string> = { free: "Free", pro: "Pro", pro_ai: "Pro + AI" };

export default function SettingsPage() {
  const { user, logoutMutation } = useAuth();
  const { plan, isPro, setTestPlan, openPaywall } = usePlan();
  const { toast } = useToast();
  const theme = useTheme();
  const [exporting, setExporting] = useState(false);

  const runExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      await exportUserData(user.id, user.email);
    } catch (error: any) {
      if (error?.name !== "AbortError") {
        toast({ title: "Export failed", description: error?.message, variant: "destructive" });
      }
    } finally {
      setExporting(false);
    }
  };
  const isNative = Capacitor.isNativePlatform();
  // S79: which APK is installed ("1.0.79"); null = older than S79.
  const [appInfo, setAppInfo] = useState<NativeAppInfo | null | undefined>(undefined);
  // S86: Google Play updates its own installs, our APK must not be offered there.
  const fromPlay = appInfo?.installer === "com.android.vending";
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
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Appearance">
            {([["light", "Light", Sun], ["dark", "Dark", Moon]] as const).map(([value, label, Icon]) => (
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
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Button variant="outline" className="w-full justify-start" onClick={runExport} disabled={exporting}>
              {exporting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <FileJson className="mr-2 h-5 w-5" />}
              Export data (JSON)
            </Button>
            <p className="text-xs text-muted-foreground">
              A raw copy of all your dreams, goals, habits, history and rewards. Free in every plan.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {PRO_EXPORTS.map(({ label, Icon }) => (
              <Button
                key={label}
                variant="outline"
                className="justify-start opacity-60"
                onClick={() => (isPro ? toast({ title: `${label} — coming soon` }) : openPaywall("export"))}
              >
                <Icon className="mr-2 h-5 w-5" />
                {label}
                <span className="ml-auto rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold text-gold-foreground">PRO</span>
              </Button>
            ))}
          </div>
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
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => window.location.reload()}
                >
                  <RefreshCw className="mr-2 h-5 w-5" />
                  Check for updates
                </Button>
                <p className="text-xs text-muted-foreground">
                  Reloads the app to pull the latest web version. Enough for most
                  updates.
                </p>
              </div>
              <div className="space-y-1">
                {!fromPlay && (
                  <>
                    <Button variant="outline" className="w-full justify-start" onClick={downloadLatestApk}>
                      <Download className="mr-2 h-5 w-5" />
                      Download latest app
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      Opens your browser to download &amp; install the newest app.
                      The app tells you when a new version is out.
                    </p>
                  </>
                )}
                {appInfo !== undefined && (
                  <p className="text-xs text-muted-foreground">
                    Installed app: {appInfo?.versionName ? `v${appInfo.versionName}` : "older version — please update"}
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

      <p className="text-center text-xs text-muted-foreground">
        <a href="https://www.dreamitcompany.cz/lifevoyage/privacy" target="_blank" rel="noreferrer" className="underline">Privacy Policy</a>
        {" · "}
        <a href="https://www.dreamitcompany.cz/lifevoyage/terms" target="_blank" rel="noreferrer" className="underline">Terms of Use</a>
      </p>
    </div>
  );
}
