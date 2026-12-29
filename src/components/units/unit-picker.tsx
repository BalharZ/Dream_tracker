import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  MEASURES,
  type MeasureId,
  canonicalUnit,
  convertible,
  currencyUnits,
  defaultUnitFor,
  getMeasure,
  habitUnitsForGoal,
  measureOf,
  sameUnit,
} from "@/lib/units";

function Chips({ units, value, onChange }: { units: string[]; value: string; onChange: (u: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {units.map((u) => (
        <Button
          key={u}
          type="button"
          size="sm"
          variant={sameUnit(value, u) ? "default" : "outline"}
          className="h-8 min-w-[2.75rem] px-2"
          onClick={() => onChange(u)}
        >
          {u}
        </Button>
      ))}
    </div>
  );
}

/**
 * Pick a unit by measure: Time (s/min/h), Distance, Weight, Volume, Money
 * (currency) or Count (free text, e.g. "books", "push-ups").
 * Used for goals and for habits that are not linked to a goal.
 */
export function UnitPicker({
  value,
  onChange,
  countPlaceholder = "e.g. books, push-ups, times",
}: {
  value: string;
  onChange: (unit: string) => void;
  countPlaceholder?: string;
}) {
  // The measure follows the value, except that "Count" stays picked while the
  // text is still empty or being typed.
  const [countPicked, setCountPicked] = useState(false);
  const measure: MeasureId = countPicked ? "count" : measureOf(value);

  const pickMeasure = (m: MeasureId) => {
    setCountPicked(m === "count");
    if (m !== measure) onChange(defaultUnitFor(m));
  };

  const units = measure === "money" ? currencyUnits() : getMeasure(measure).units.map((u) => u.id);
  // A currency typed by hand (not in the list) stays visible as its own chip.
  if (measure === "money" && value && !units.some((u) => sameUnit(u, value))) units.push(value);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {MEASURES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => pickMeasure(m.id)}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
              m.id === measure
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      {measure === "count" ? (
        <Input
          placeholder={countPlaceholder}
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            // Typing a known unit ("km") moves it to its measure.
            setCountPicked(measureOf(v) === "count");
            onChange(v);
          }}
        />
      ) : (
        <Chips units={units} value={value} onChange={(u) => onChange(canonicalUnit(u) || u)} />
      )}
    </div>
  );
}

/**
 * Unit of a habit linked to a goal: units of the goal's measure (a goal in
 * hours lets the habit use minutes), or the goal's own unit for money and
 * counts, where nothing converts.
 */
export function HabitGoalUnitPicker({
  goalName,
  goalUnit,
  value,
  onChange,
}: {
  goalName: string;
  goalUnit: string;
  value: string;
  onChange: (unit: string) => void;
}) {
  const options = habitUnitsForGoal(goalUnit);
  const matches = options.some((u) => sameUnit(u, value));
  const converts = convertible(value, goalUnit) && !sameUnit(value, goalUnit);

  return (
    <div className="space-y-1.5">
      <Chips units={options} value={value} onChange={onChange} />
      <p className="text-xs text-muted-foreground">
        {!matches
          ? `"${value}" doesn't match the goal "${goalName}" (${goalUnit}) — pick a unit so it counts towards the goal.`
          : converts
            ? `The goal "${goalName}" is in ${goalUnit} — your entries are converted automatically.`
            : options.length > 1
              ? `Linked to "${goalName}" (${goalUnit}). Other ${getMeasure(measureOf(goalUnit)).label.toLowerCase()} units are converted automatically.`
              : `Same unit as the goal "${goalName}".`}
      </p>
    </div>
  );
}
