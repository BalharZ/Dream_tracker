-- S80: negativní zvyky (zbavit se) + nastavení pozitivní/negativní motivace u snu.
-- Spustit jednou v Supabase SQL editoru. Bez něj appka funguje dál, jen nejde
-- uložit negativní zvyk ani nové nastavení motivace.

-- 1) Zvyk: 'build' = chci vybudovat (splněno, když hodnota >= cíl),
--    'quit' = chci se zbavit (target_value je denní limit; splněno, když je den
--    vyplněný a hodnota <= limit; nevyplněný den = nesplněno, 0 je úspěch).
alter table public.habits add column if not exists direction text not null default 'build';
alter table public.habits drop constraint if exists habits_direction_check;
alter table public.habits add constraint habits_direction_check check (direction in ('build', 'quit'));

-- 2) Sen: jak se v připomínkách střídá pozitivní a negativní motivace.
--    motivation_mode 'scheduled' = negativní, až když zvyk N dní (neglect_days)
--    nikdo nevyplní; 'random' = náhodně, positive_share % pozitivních.
alter table public.dreams add column if not exists motivation_mode text not null default 'scheduled';
alter table public.dreams add column if not exists positive_share integer not null default 70;
alter table public.dreams add column if not exists neglect_days integer not null default 7;
alter table public.dreams drop constraint if exists dreams_motivation_mode_check;
alter table public.dreams add constraint dreams_motivation_mode_check
  check (motivation_mode in ('scheduled', 'random')
         and positive_share between 0 and 100
         and neglect_days between 1 and 90);

-- 3) Widget: negativní zvyky do widgetu nepatří (✓ „splněno" u limitu nedává
--    smysl a den se hodnotí až zpětně). Obsah = S78 + filtr direction.
create or replace function public.widget_get_today(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_today date := (now() at time zone 'Europe/Prague')::date;
  v_result jsonb;
begin
  select user_id into v_user from public.widget_tokens where token = p_token;
  if v_user is null then
    raise exception 'invalid widget token' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id,
      'name', h.name,
      'target', h.target_value,
      'unit', h.unit,
      'value', coalesce(hp.value::numeric, 0),
      'done', h.target_value::numeric > 0
              and coalesce(hp.value::numeric, 0) >= h.target_value::numeric,
      'has_reward', exists (
        select 1 from public.rewards r
        where r.user_id::text = v_user::text
          and r.habit_chances like '%"' || h.id::text || '":%'
      )
    ) order by h.name, h.id), '[]'::jsonb)
  into v_result
  from public.habits h
  left join public.habit_progress hp
    on hp.habit_id::text = h.id::text
   and hp.user_id::text = v_user::text
   and hp.date = to_char(v_today, 'YYYY-MM-DD')
  where h.user_id::text = v_user::text
    and h.archived_at is null
    and h.direction <> 'quit';

  return v_result;
end;
$$;

grant execute on function public.widget_get_today(text) to anon, authenticated;
