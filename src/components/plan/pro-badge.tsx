/** Marks what only Pro can do; shown to free users. */
export const ProBadge = ({ className = "" }: { className?: string }) => (
  <span className={`rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold text-gold-foreground ${className}`}>PRO</span>
);
