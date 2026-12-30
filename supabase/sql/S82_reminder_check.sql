-- S82: telefon se před zobrazením připomínky zeptá, jestli zvyk ještě existuje
-- a má připomínku zapnutou. Alarmy drží telefon sám, takže zvyk smazaný jinde
-- (na webu, v druhé appce) by jinak připomínal dál. Spustit jednou v Supabase.
-- Neplatný token (smazaný účet) = false, tedy nepřipomínat.
create or replace function public.reminder_is_active(p_token text, p_habit_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.widget_tokens t
    join public.habits h on h.user_id = t.user_id
    where t.token = p_token
      and h.id = p_habit_id
      and h.notify
      and h.notify_time is not null
      and h.archived_at is null
  );
$$;

revoke all on function public.reminder_is_active(text, bigint) from public;
grant execute on function public.reminder_is_active(text, bigint) to anon, authenticated;
