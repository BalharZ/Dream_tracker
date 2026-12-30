-- S83: v bucketu "images" smí každý jen do své složky <id uživatele>/.
-- Dřív mohl přihlášený uživatel nahrávat kamkoli a přepsat cizí obrázek
-- a kdokoli (i bez přihlášení) si mohl vypsat seznam všech souborů.
-- Spustit jednou v Supabase SQL editoru, po S75. Žádný soubor to nemění.
--
-- Bucket je veřejný, takže zobrazení obrázku přes jeho odkaz funguje dál.
-- UPDATE nemá nikdo: appka nahrává vždy pod novým jménem a nic nepřepisuje.
-- Zůstává "Users can delete own images" (podle vlastníka) a dvě pravidla ze
-- S75 (výpis a mazání vlastní složky).
begin;

drop policy if exists "Users can upload images" on storage.objects;
drop policy if exists "Anyone can view images" on storage.objects;
drop policy if exists "Authenticated users manage images 1ffg0oo_0" on storage.objects;
drop policy if exists "Authenticated users manage images 1ffg0oo_1" on storage.objects;
drop policy if exists "Authenticated users manage images 1ffg0oo_2" on storage.objects;

drop policy if exists "Users upload own images" on storage.objects;
create policy "Users upload own images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
