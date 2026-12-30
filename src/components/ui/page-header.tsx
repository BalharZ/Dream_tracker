import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { SKY, SKY_FRAME, Waves } from "@/components/ui/sky";
import { cn } from "@/lib/utils";

/** S87: top of every main page. The page's main button goes in as `gold`. */
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <header className={cn(SKY, SKY_FRAME)}>
      <svg viewBox="0 0 360 120" preserveAspectRatio="xMaxYMin slice" className="absolute inset-0 h-full w-full" aria-hidden>
        {[[236, 12, 1], [268, 20, 0.9], [298, 9, 1.2], [326, 18, 1], [348, 8, 1.1]].map(([x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} fill="#fff" opacity={0.55} />
        ))}
      </svg>
      <Waves className="h-7" />
      <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <div className="min-w-0 flex-1 basis-44">
          <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-white/80">{description}</p>
        </div>
        {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
      </div>
    </header>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      <Skeleton className="-mx-4 -mt-6 h-32 rounded-none sm:mx-0 sm:mt-0 sm:rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-44 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center">
      <Icon className="mx-auto mb-3 h-9 w-9 fill-gold text-primary" />
      <h2 className="font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
