-- S81: pokrok cílů a snů na 2 desetinná místa (cíl 1000 h ukáže po 55 minutách
-- 0,09 % místo 0 %). Spustit jednou v Supabase SQL editoru. Bez něj appka
-- funguje dál, jen procenta ukládá zaokrouhlená na celé číslo.
alter table public.goals alter column progress type numeric(7, 2) using progress::numeric;
alter table public.dreams alter column progress type numeric(7, 2) using progress::numeric;
