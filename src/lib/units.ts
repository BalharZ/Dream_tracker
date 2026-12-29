// Units grouped by measure (time, distance, weight, volume, money, count).
//
// The unit is still stored as plain text on goals and habits (no DB change):
// the measure is recognised from that text, including older free-text values
// in EN + CZ spellings ("hours", "hod", "minut", "kila", …). Units of one
// measure convert into each other (60 min = 1 h, 1000 m = 1 km); money never
// converts (exchange rates change) and a "count" unit is any other free text,
// which has to match the goal's unit.

export type MeasureId = "time" | "distance" | "weight" | "volume" | "money" | "count";

type UnitDef = {
  /** Canonical text stored in the DB when picked from the list. */
  id: string;
  /** Size in the measure's base unit (s, m, g, ml); 0 = never converts. */
  factor: number;
  /** Other spellings recognised as this unit (lower case). */
  aliases: string[];
};

type MeasureDef = { id: MeasureId; label: string; units: UnitDef[] };

export const MEASURES: MeasureDef[] = [
  {
    id: "time",
    label: "Time",
    units: [
      { id: "s", factor: 1, aliases: ["s", "sec", "secs", "second", "seconds", "sek", "sekunda", "sekundy", "sekund"] },
      { id: "min", factor: 60, aliases: ["min", "min.", "mins", "minute", "minutes", "minuta", "minuty", "minut"] },
      { id: "h", factor: 3600, aliases: ["h", "hr", "hrs", "hour", "hours", "hod", "hod.", "hodina", "hodiny", "hodin"] },
    ],
  },
  {
    id: "distance",
    label: "Distance",
    units: [
      { id: "m", factor: 1, aliases: ["m", "meter", "meters", "metre", "metres", "metr", "metry", "metrů"] },
      { id: "km", factor: 1000, aliases: ["km", "kms", "kilometer", "kilometers", "kilometre", "kilometres", "kilometr", "kilometry", "kilometrů"] },
      { id: "mi", factor: 1609.344, aliases: ["mi", "mile", "miles", "míle", "mil"] },
    ],
  },
  {
    id: "weight",
    label: "Weight",
    units: [
      { id: "g", factor: 1, aliases: ["g", "gram", "grams", "gramy", "gramů"] },
      { id: "kg", factor: 1000, aliases: ["kg", "kgs", "kilogram", "kilograms", "kilogramy", "kilogramů", "kilo", "kila"] },
      { id: "lb", factor: 453.59237, aliases: ["lb", "lbs", "pound", "pounds", "libra", "libry", "liber"] },
    ],
  },
  {
    id: "volume",
    label: "Volume",
    units: [
      { id: "ml", factor: 1, aliases: ["ml", "milliliter", "milliliters", "millilitre", "millilitres", "mililitr", "mililitry", "mililitrů"] },
      { id: "l", factor: 1000, aliases: ["l", "liter", "liters", "litre", "litres", "litr", "litry", "litrů"] },
    ],
  },
  {
    id: "money",
    label: "Money",
    units: [
      { id: "$", factor: 0, aliases: ["$", "usd", "dollar", "dollars", "dolar", "dolary", "dolarů"] },
      { id: "€", factor: 0, aliases: ["€", "eur", "euro", "eura", "eur."] },
      { id: "£", factor: 0, aliases: ["£", "gbp", "pound sterling", "libra šterlinků"] },
      { id: "¥", factor: 0, aliases: ["¥", "jpy", "cny", "yen", "yuan", "jen"] },
      { id: "₹", factor: 0, aliases: ["₹", "inr", "rupee", "rupees"] },
      { id: "CHF", factor: 0, aliases: ["chf", "frank", "franků"] },
      { id: "Kč", factor: 0, aliases: ["kč", "kc", "czk", "korun", "koruna", "koruny"] },
      { id: "zł", factor: 0, aliases: ["zł", "zl", "pln", "zloty", "zlotý", "zlotých"] },
      { id: "kr", factor: 0, aliases: ["kr", "sek", "nok", "dkk"] },
      { id: "Ft", factor: 0, aliases: ["ft", "huf", "forint", "forintů"] },
      { id: "R$", factor: 0, aliases: ["r$", "brl", "real", "reais"] },
    ],
  },
  { id: "count", label: "Count", units: [] },
];

const normalize = (unit: string | null | undefined) => (unit || "").trim().toLowerCase();

const BY_ALIAS = new Map<string, { measure: MeasureDef; unit: UnitDef }>();
for (const measure of MEASURES) {
  for (const unit of measure.units) {
    BY_ALIAS.set(unit.id.toLowerCase(), { measure, unit });
    for (const a of unit.aliases) BY_ALIAS.set(a, { measure, unit });
  }
}

function lookup(unit: string | null | undefined) {
  return BY_ALIAS.get(normalize(unit)) ?? null;
}

export function getMeasure(id: MeasureId): MeasureDef {
  return MEASURES.find((m) => m.id === id)!;
}

/** The measure a unit text belongs to; anything unrecognised is a "count". */
export function measureOf(unit: string | null | undefined): MeasureId {
  return lookup(unit)?.measure.id ?? "count";
}

/** The canonical id of a recognised unit ("hours" → "h"), or the text itself. */
export function canonicalUnit(unit: string | null | undefined): string {
  return lookup(unit)?.unit.id ?? (unit || "").trim();
}

/** True when both texts mean the same unit ("min" and "minutes", "pages" and "Pages"). */
export function sameUnit(a: string | null | undefined, b: string | null | undefined): boolean {
  const la = lookup(a);
  const lb = lookup(b);
  if (la || lb) return !!la && !!lb && la.unit === lb.unit;
  return normalize(a) === normalize(b);
}

/**
 * Multiplier converting a value in `fromUnit` into `toUnit` (e.g. min → h = 1/60).
 * Only units of the same convertible measure convert; anything else returns 1.
 */
export function conversionFactor(
  fromUnit: string | null | undefined,
  toUnit: string | null | undefined,
): number {
  const from = lookup(fromUnit);
  const to = lookup(toUnit);
  if (!from || !to || from.measure !== to.measure) return 1;
  if (!from.unit.factor || !to.unit.factor) return 1;
  return from.unit.factor / to.unit.factor;
}

/** Can a habit in `unit` be converted into a goal measured in `goalUnit`? */
export function convertible(unit: string | null | undefined, goalUnit: string | null | undefined): boolean {
  const from = lookup(unit);
  const to = lookup(goalUnit);
  return !!from && !!to && from.measure === to.measure && from.unit.factor > 0 && to.unit.factor > 0;
}

/**
 * The units a habit may use when linked to a goal measured in `goalUnit`:
 * every unit of a convertible measure, otherwise only the goal's own unit.
 */
export function habitUnitsForGoal(goalUnit: string | null | undefined): string[] {
  const found = lookup(goalUnit);
  if (found && found.unit.factor > 0) return found.measure.units.map((u) => u.id);
  return [canonicalUnit(goalUnit)];
}

// Currency of the device's region, offered first. Falls back to the dollar.
const REGION_CURRENCY: Record<string, string> = {
  US: "$", CA: "$", AU: "$", NZ: "$", MX: "$", SG: "$", HK: "$",
  GB: "£", CZ: "Kč", PL: "zł", CH: "CHF", LI: "CHF", JP: "¥", CN: "¥", IN: "₹",
  SE: "kr", NO: "kr", DK: "kr", HU: "Ft", BR: "R$",
  AT: "€", BE: "€", CY: "€", DE: "€", EE: "€", ES: "€", FI: "€", FR: "€", GR: "€",
  HR: "€", IE: "€", IT: "€", LT: "€", LU: "€", LV: "€", MT: "€", NL: "€", PT: "€",
  SI: "€", SK: "€",
};

export function defaultCurrency(): string {
  try {
    const locale = new Intl.Locale(navigator.language || "en-US").maximize();
    return REGION_CURRENCY[locale.region || ""] ?? "$";
  } catch {
    return "$";
  }
}

/** Money units with the device's currency first. */
export function currencyUnits(): string[] {
  const first = defaultCurrency();
  return [first, ...getMeasure("money").units.map((u) => u.id).filter((id) => id !== first)];
}

/** The unit picked by default when switching to a measure. */
export function defaultUnitFor(measure: MeasureId): string {
  switch (measure) {
    case "time": return "min";
    case "distance": return "km";
    case "weight": return "kg";
    case "volume": return "l";
    case "money": return defaultCurrency();
    case "count": return "";
  }
}

/**
 * Format a progress percentage so small progress stays visible:
 * 0 → "0", 0.0917 → "0.09", 3.46 → "3.5", 42.3 → "42", never "100" before done.
 */
export function formatPercent(value: number | null | undefined): string {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  if (v === 0 || v >= 100) return String(Math.round(v));
  if (v < 0.01) return "0.01";
  if (v < 1) return v.toFixed(2).replace(/0$/, "");
  if (v < 10) return v.toFixed(1).replace(/\.0$/, "");
  return String(Math.min(99, Math.floor(v)));
}
