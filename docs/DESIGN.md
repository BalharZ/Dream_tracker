# LifeVoyage — design system

Jedno místo pravdy pro vzhled aplikace. Nové obrazovky a komponenty se drží těchto pravidel; když je potřeba něco nového, přidá se sem i do tokenů.

## Kde co žije
| Co | Soubor |
|----|--------|
| Barvy, radius (CSS proměnné / tokeny) | `src/index.css` (`:root`) |
| Napojení tokenů na Tailwind (`bg-gold`, `shadow-card`, `font-display`…) | `tailwind.config.ts` |
| Písmo (Plus Jakarta Sans, Google Fonts) | `index.html` |
| Základní komponenty (Button, Card, Dialog, Input…) | `src/components/ui/` |
| Rozvržení (sidebar, horní lišta, spodní navigace) | `src/components/layouts/main-layout.tsx` |

## Paleta (podle ikony: `scripts/icon/lifevoyage.svg`, velikosti vyrobí `python scripts/generate-icons.py`)
| Token | Použití |
|-------|---------|
| `primary` — noční navy | hlavní tlačítka, aktivní stavy, text nadpisů |
| `gold` — plachty a hvězda | úspěch/odměna, aktivní položka menu, prstence pokroku, štítek „Achieved" |
| `sky` — vlna | doplňkové akcenty, grafy |
| `success` / `destructive` | splněno / smazat, chyba |
| `muted`, `secondary`, `accent` | plochy, hover, sekundární text |

Barvy se v kódu píšou **jen přes tokeny** (`bg-primary`, `text-gold`…), ne natvrdo (`bg-yellow-400`, `#FFD666`). Výjimka: grafy/SVG, kde je potřeba hodnota — tam `hsl(var(--gold))`.

## Světlý a tmavý režim (S88)
- Přepínač v Settings → Appearance, uloží se v zařízení (`src/lib/theme.ts`), výchozí je světlý. Tmavé hodnoty tokenů jsou v `.dark` v `src/index.css`.
- `primary` je ve světlém režimu tmavě modrá, v tmavém zlatá. Plocha, která má zůstat modrá v obou, je `bg-navy`.
- Hlavní tlačítko je vždy `default`, nebo `gold`. Žádná vlastní zelená nebo barva zvyku na tlačítku.
- Lišty Androidu barví `AppThemePlugin.java`, barvy tam jsou opsané z `src/index.css`. Když se změní `--sidebar-background`, `--card` nebo `--background`, změnit i tam (a vydat nové APK).
- Barvu zvyku zobrazuj přes `habitColor()`, černá by v tmavém režimu zmizela.

## Tvary a hloubka
- Radius: karty a dialogy `rounded-2xl`, tlačítka a pole `rounded-xl`, štítky `rounded-full`.
- Stín: karty `shadow-card` (jemný), dialogy `shadow-elevated`.
- Písmo: vše Plus Jakarta Sans; nadpisy `h1–h3` mají automaticky `font-display tracking-tight`.

## Dialogy (pravidla)
Všechny dialogy jdou přes `DialogContent` z `src/components/ui/dialog.tsx`:
- **Křížek vždy vpravo nahoře**, nikdy se neposune mimo obrazovku (rám dialogu je max. výška obrazovky, posouvá se jen tělo).
- **Obsah se dá vždy scrollovat** — dialogům se nepřidává vlastní `max-h-*` ani `overflow-y-auto`.
- **Tlačítko Zpět** (Android / prohlížeč) zavře horní dialog místo opuštění stránky.
- `className` = rám (šířka `max-w-*`, výška, barvy), `bodyClassName` = tělo (padding, layout). Vlastní hlavička s pevnou lištou: `bodyClassName="flex h-full flex-col gap-0 overflow-hidden p-0"` a scrollovací `div` uvnitř (viz `habit-stats.tsx`).
- Bez křížku (animace, které se nesmí přerušit): `hideClose` / `DialogContentNoClose`.

## Tlačítka
`default` (navy) = hlavní akce na světlé ploše, max. jedna. `gold` = hlavní akce na tmavé ploše (obloha, „Next step") a oslavná/odměnová akce. `outline`/`ghost` = vedlejší. `destructive` = mazání.

## Mobil
- Obsah má boční okraj 16 px (`p-4`), od `sm` 24 px.
- Vodorovně posuvné řady (karty snů) používají `-mx-4 px-4` + `snap-x`.

## Domovská obrazovka: plavba (S86)
- Nahoře `VoyageHero`: loď z ikony pluje ke hvězdě (sen) podle počtu dnes splněných zvyků. Pod ní „Next step“ s jedním zlatým tlačítkem, pak seznam zvyků.
- Mobilní horní lišta je `bg-sidebar` a plynule navazuje na noční oblohu. Zbytek appky zůstává světlý.
- Logo na tmavých lištách = samotná loď (`BoatMark`), dlaždice ikony by tam splývala.
- Spodní menu, světlý režim: bílé, aktivní ikona plná tmavě modrá. Tmavý režim: tmavé, aktivní ikona zlatá obrysová. Ikona zvyků je `CircleCheck`.
- Ostatní stránky (S87) začínají `PageHeader`: stejná obloha a vlny, nadpis, krátká věta a hlavní tlačítko jako `gold`. Prázdná stránka = `EmptyState`, načítání = `PageSkeleton`. Ukazatele pokroku jsou zlaté.
- Řádky zvyků (i v tabulce Habits): barva zvyku jen jako tečka, text tmavý, splněno = zlatá fajfka.
