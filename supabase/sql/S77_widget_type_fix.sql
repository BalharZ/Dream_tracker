-- S77: oprava widgetu. Widget hlásil HTTP 404, kód 42883 („no operator matches
-- the given name and argument types“): funkce porovnávaly sloupce různých typů
-- (habit_progress.date je v DB text "RRRR-MM-DD", ne date — ověřeno 2026-12-12
-- v information_schema). Datum se teď porovnává jako text, ID pro jistotu přes ::text.
-- Obsah = S17 + podmínka archivu z S51. Spustit jednou v Supabase SQL editoru.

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
              and coalesce(hp.value::numeric, 0) >= h.target_value::numeric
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

create or replace function public.widget_complete_habit(p_token text, p_habit_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_today date := (now() at time zone 'Europe/Prague')::date;
  v_target numeric;
  v_existing bigint;
begin
  select user_id into v_user from public.widget_tokens where token = p_token;
  if v_user is null then
    raise exception 'invalid widget token' using errcode = '28000';
  end if;

  select target_value::numeric into v_target
  from public.habits
  where id::text = p_habit_id::text and user_id::text = v_user::text;
  if v_target is null then
    raise exception 'habit not found' using errcode = 'P0002';
  end if;

  -- Bez ON CONFLICT: nezávisí na tom, jaký unikátní index na habit_progress je.
  select hp.id into v_existing
  from public.habit_progress hp
  where hp.habit_id::text = p_habit_id::text
    and hp.user_id::text = v_user::text
    and hp.date = to_char(v_today, 'YYYY-MM-DD')
  limit 1;

  if v_existing is not null then
    update public.habit_progress set value = v_target where id = v_existing;
  else
    insert into public.habit_progress (habit_id, user_id, date, value)
    values (p_habit_id, v_user, to_char(v_today, 'YYYY-MM-DD'), v_target);
  end if;

  update public.habits set current_value = v_target
  where id::text = p_habit_id::text and user_id::text = v_user::text;

  return jsonb_build_object('ok', true, 'value', v_target);
end;
$$;

grant execute on function public.widget_get_today(text) to anon, authenticated;
grant execute on function public.widget_complete_habit(text, bigint) to anon, authenticated;
