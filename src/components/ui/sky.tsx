import { cn } from "@/lib/utils";

/** S86: night sky shared by the Dashboard hero and the page headers. */
export const SKY = "bg-gradient-to-b from-sidebar via-[hsl(var(--sky-mid))] to-[hsl(var(--sky-low))] text-white";
/** Phones: edge to edge, right below the top bar. From `sm`: a rounded card. */
export const SKY_FRAME = "relative -mx-4 -mt-6 overflow-hidden sm:mx-0 sm:mt-0 sm:rounded-2xl";

export function Waves({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 56" preserveAspectRatio="none" className={cn("absolute inset-x-0 bottom-0 w-full", className)} aria-hidden>
      <path d="M0 12q30-14 60 0t60 0 60 0 60 0 60 0 60 0V56H0Z" fill="hsl(var(--wave-back))" />
      <path d="M0 26q30-12 60 0t60 0 60 0 60 0 60 0 60 0V56H0Z" fill="hsl(var(--wave-front))" />
    </svg>
  );
}
