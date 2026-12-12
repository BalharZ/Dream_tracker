-- S78: widget — klepnutí na zvyk otevře v appce zadání čísla, ✓ u zvyku
-- s odměnou otevře appku s ruletou. Widget k tomu potřebuje vědět, jestli má
-- zvyk odměnu → widget_get_today vrací navíc "has_reward".
-- Obsah = S77 + has_reward. Spustit jednou v Supabase SQL editoru.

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
      -- Má zvyk odměnu? rewards.habit_chances je text JSON {"<habit_id>": ...}.
      -- LIKE místo ::jsonb, aby poškozený JSON v jedné odměně neshodil widget.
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
    and h.archived_at is null;

  return v_result;
end;
$$;

grant execute on function public.widget_get_today(text) to anon, authenticated;
