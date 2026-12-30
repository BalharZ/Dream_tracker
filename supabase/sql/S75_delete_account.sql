-- S75: smazání účtu z appky i z webu (/delete-account), požadavek Google Play.
-- Spustit jednou v Supabase SQL editoru. Skript sám nic nemaže a jde pustit
-- opakovaně. Bez něj appka při mazání ukáže hlášku a nic nesmaže.

-- ===== A) Funkce =====
-- Smaže přihlášeného uživatele (auth.uid()) a všechny jeho řádky. Cizí účet
-- smazat nejde, funkce žádné id nepřijímá. Běží v jedné transakci: když cokoli
-- selže, nesmaže se nic.
-- dry_run = true jen ověří, že funkce existuje a uživatel je přihlášený (appka
-- to volá dřív, než začne mazat obrázky).
create or replace function public.delete_my_account(dry_run boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_table text;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if dry_run then
    return;
  end if;

  -- Od potomků k rodičům, ať nevadí cizí klíče bez "on delete cascade".
  -- Novou tabulku s user_id přidat i sem.
  foreach v_table in array array[
    'habit_subitem_progress', 'habit_subitems', 'habit_progress', 'habits',
    'goals', 'dreams', 'rewards', 'events', 'push_subscriptions', 'widget_tokens'
  ] loop
    execute format('delete from public.%I where user_id::text = $1', v_table)
      using v_user::text;
  end loop;

  delete from auth.users where id = v_user;
end;
$$;

revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;

-- ===== B) Nahrané obrázky =====
-- Soubory leží v bucketu "images" ve složce <id uživatele>/. Musí se mazat přes
-- Storage API (smazání řádku v SQL by nechalo soubor ležet), takže uživatel
-- potřebuje právo vypsat a smazat vlastní složku.
drop policy if exists "Users list own images" on storage.objects;
create policy "Users list own images" on storage.objects
  for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete own images" on storage.objects;
create policy "Users delete own images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
