/** The sailboat from the app icon, without its background. */
export function BoatShapes() {
  return (
    <>
      <path d="M-7-172C-50-112-100-44-116 30Q-60 42-7 30Z" fill="hsl(var(--gold))" />
      <path d="M9-146C62-100 100-36 112 26Q62 36 9 28C30-30 30-92 9-146Z" fill="hsl(var(--gold-deep))" />
      <path d="M-124 54Q10 66 146 40Q118 104 62 118H-72Q-112 110-124 54Z" fill="#fff" />
    </>
  );
}

/** Logo for dark bars: the tile of the app icon would blend into them. */
export function BoatMark({ className }: { className?: string }) {
  return (
    <svg viewBox="-130 -176 280 298" className={className} aria-hidden>
      <g transform="rotate(-6)">
        <BoatShapes />
      </g>
    </svg>
  );
}
