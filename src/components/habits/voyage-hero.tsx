import { Link } from "wouter";
import type { Dream } from "@shared/schema";
import { BoatShapes } from "@/components/ui/boat-mark";
import { Button } from "@/components/ui/button";
import { formatPercent } from "@/lib/units";

// Route in the 360×260 scene: a curve from the left shore up to the star.
const FROM = { x: 52, y: 196 };
const BEND = { x: 215, y: 200 };
const STAR = { x: 322, y: 60 };
// With every habit done the boat stops just below the star, not on top of it.
const ARRIVED = 0.78;

function boatPosition(share: number) {
  const t = Math.max(0, Math.min(1, share)) * ARRIVED;
  const at = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
  return { x: at(FROM.x, BEND.x, STAR.x), y: at(FROM.y, BEND.y, STAR.y) };
}

/**
 * S86: top of the Dashboard. The boat from the app icon sails to the star (the
 * dream); each habit finished today moves it closer. `total` is how many habits
 * can be finished today — 0 hides the count (e.g. only habits to quit).
 */
export function VoyageHero({ dream, done, total }: { dream?: Dream; done: number; total: number }) {
  const boat = boatPosition(total ? done / total : 0);
  const arrived = total > 0 && done >= total;

  return (
    <section
      aria-label="Today's voyage"
      className="relative -mx-4 -mt-6 h-[260px] overflow-hidden bg-gradient-to-b from-sidebar via-[hsl(217_60%_35%)] to-[hsl(212_56%_54%)] text-white sm:mx-0 sm:mt-0 sm:rounded-2xl"
    >
      <svg viewBox="0 0 360 260" preserveAspectRatio="xMaxYMax meet" className="absolute inset-0 h-full w-full" aria-hidden>
        {[[30, 128, 1.2], [96, 146, 1], [150, 118, 1.2], [214, 34, 1.2], [262, 96, 1], [276, 24, 1.3], [345, 118, 1.1], [246, 62, 0.9]].map(
          ([x, y, r]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" opacity={0.6} />
          ),
        )}
        <path
          d={`M${FROM.x} ${FROM.y}Q${BEND.x} ${BEND.y} ${STAR.x} ${STAR.y}`}
          fill="none"
          stroke="hsl(var(--gold))"
          strokeWidth="3"
          strokeDasharray="1 9"
          strokeLinecap="round"
          opacity="0.75"
        />
        <circle cx={STAR.x} cy={STAR.y} r={arrived ? 36 : 28} fill="hsl(var(--gold))" opacity={arrived ? 0.35 : 0.18} />
        <path
          transform={`translate(${STAR.x} ${STAR.y})`}
          d="M0-20Q3-3 20 0 3 3 0 20-3 3-20 0-3-3 0-20Z"
          fill="hsl(var(--gold))"
        />
      </svg>

      <svg viewBox="0 0 360 56" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-14 w-full" aria-hidden>
        <path d="M0 12q30-14 60 0t60 0 60 0 60 0 60 0 60 0V56H0Z" fill="hsl(213 59% 40%)" />
        <path d="M0 26q30-12 60 0t60 0 60 0 60 0 60 0 60 0V56H0Z" fill="hsl(215 65% 28%)" />
      </svg>

      <svg viewBox="0 0 360 260" preserveAspectRatio="xMaxYMax meet" className="absolute inset-0 h-full w-full" aria-hidden>
        <g
          className="motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-out"
          style={{ transform: `translate(${boat.x}px, ${boat.y}px) rotate(-6deg) scale(0.25)` }}
        >
          <BoatShapes />
        </g>
      </svg>

      <div className="relative flex h-full flex-col justify-between p-4 sm:p-6">
        <div className="max-w-[68%]">
          {dream ? (
            <>
              <p className="text-sm font-medium text-white/80">Sailing to</p>
              <h1 className="line-clamp-2 break-words text-2xl font-bold leading-tight sm:text-3xl">{dream.name}</h1>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold leading-tight sm:text-3xl">Where do you want to go?</h1>
              <Button variant="gold" size="sm" className="mt-3" asChild>
                <Link href="/dreams">Add your first dream</Link>
              </Button>
            </>
          )}
        </div>
        <div className="-mb-2 flex items-center justify-between gap-3 text-sm font-semibold sm:-mb-4">
          <span aria-live="polite">
            {total > 0 && (arrived ? "All done for today!" : `${done} of ${total} done today`)}
          </span>
          {dream && <span>Dream {formatPercent(dream.progress || 0)}% complete</span>}
        </div>
      </div>
    </section>
  );
}
