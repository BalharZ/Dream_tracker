import { useAuth } from "@/hooks/use-auth";
import { Link, useLocation } from "wouter";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FEATURES, IS_DEV_CHANNEL } from "@/lib/channel";
import { AppUpdatePrompt } from "@/components/app-update-prompt";
import { AutoBackup } from "@/components/account/backup-section";
import { BoatMark } from "@/components/ui/boat-mark";
import { WidgetActionHandler } from "@/components/habits/widget-action-handler";
import {
  LayoutDashboard,
  Star,
  Target,
  CircleCheck,
  Gift,
  Settings,
  MessageCircle,
} from "lucide-react";

// `solid` = the filled version of the icon: inner lines switch to the bar colour.
const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard, solid: "fill-current" },
  { name: "Dreams", href: "/dreams", icon: Star, solid: "fill-current" },
  { name: "Goals", href: "/goals", icon: Target, solid: "fill-current [&>circle:not(:first-child)]:stroke-card" },
  { name: "Rewards", href: "/rewards", icon: Gift, solid: "fill-current [&>path:nth-child(2)]:stroke-card [&>path:nth-child(4)]:fill-none" },
  { name: "Habits", href: "/habits", icon: CircleCheck, solid: "fill-current [&>path]:stroke-card" },
  // S60/S72: the coach chat is its own page, right of Habits (owner); dev
  // channel only until it is ready.
  ...(FEATURES.coach ? [{ name: "Coach", href: "/coach", icon: MessageCircle, solid: "fill-current" }] : []),
];

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const [location] = useLocation();
  const theme = useTheme();

  if (!user) return <>{children}</>;

  return (
    <div className="min-h-screen flex">
      {/* S78: number entry / roulette opened from the home-screen widget. */}
      <WidgetActionHandler />
      <AppUpdatePrompt />
      <AutoBackup />
      {/* Desktop Sidebar — night sky, gold for the active item. */}
      <aside className="hidden md:flex sticky top-0 h-screen flex-col w-64 shrink-0 bg-sidebar text-sidebar-foreground">
        <div className="px-6 py-6">
          <Brand className="text-white" />
        </div>

        <nav className="flex-1 px-3 space-y-1">
          {navigation.map((item) => (
            <SidebarLink key={item.href} href={item.href} icon={item.icon} active={location === item.href}>
              {item.name}
            </SidebarLink>
          ))}
        </nav>

        <div className="p-3 border-t border-sidebar-border space-y-1">
          <SidebarLink href="/settings" icon={Settings} active={location === "/settings"}>
            Settings
          </SidebarLink>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden fixed top-0 inset-x-0 z-40 flex items-center justify-between h-14 px-4 bg-sidebar text-white [&_a:hover]:bg-sidebar-accent [&_button:hover]:bg-sidebar-accent [&_a:hover]:text-white [&_button:hover]:text-white">
        <Brand />
        <div className="flex items-center">
          {/* "Check for updates" and the APK download live in Settings only —
             removed from the header to declutter (owner request). */}
          <Link href="/settings">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="h-5 w-5" />
            </Button>
          </Link>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 flex items-stretch border-t border-border/70 bg-card pb-[env(safe-area-inset-bottom)] dark:bg-sidebar">
        {navigation.map((item) => {
          const active = location === item.href;
          return (
            <Link key={item.href} href={item.href} className="flex-1">
              <button
                className={cn(
                  "flex flex-col items-center justify-center gap-1 w-full h-16 text-[11px] transition-colors",
                  active ? "font-bold text-primary" : "font-medium text-muted-foreground"
                )}
                aria-current={active ? "page" : undefined}
              >
                {/* Light look: solid navy icon. Dark look: gold outline. */}
                <item.icon className={cn("h-6 w-6 shrink-0", active && theme === "light" && item.solid)} />
                <span className="truncate">{item.name}</span>
              </button>
            </Link>
          );
        })}
      </nav>

      {/* Main Content */}
      <main className="flex-1 min-h-screen min-w-0 overflow-x-hidden">
        <div className="container mx-auto max-w-6xl p-4 pt-20 pb-28 sm:p-6 sm:pt-20 md:pt-8 md:pb-8">{children}</div>
      </main>

    </div>
  );
}

function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <BoatMark className="h-9 w-9" />
      <span className="font-display text-xl font-bold tracking-tight">LifeVoyage</span>
      {/* Tells the test app / preview apart from the store version. */}
      {IS_DEV_CHANNEL && (
        <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
          Dev
        </span>
      )}
    </div>
  );
}

function SidebarLink({
  href,
  icon: Icon,
  active,
  children,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold"
          : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      )}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span className="truncate">{children}</span>
    </Link>
  );
}
