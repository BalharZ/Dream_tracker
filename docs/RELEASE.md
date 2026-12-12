# Northstar — ostrá a vývojová verze, cesta na Google Play

> Založeno 2026-12-12 (S73). Zdroj pravdy pro to, jak se vyvíjí, testuje a vydává.

> **Stav 2026-12-12: vývojová verze (`dev`) je uspaná.** Majitel nejdřív dodělá ostrou verzi (platby, přihlášení, Google Play). Pracuje se jen na `main`, do `dev` se nic nekopíruje. Kód Coache je uložený v `main`, jen vypnutý (`FEATURES.coach` v `src/lib/channel.ts`). Až se k němu vrátíme, stačí `main` sloučit do `dev`.

## 1. Dvě verze

| | Ostrá (live) | Vývojová (dev) |
|---|---|---|
| Git větev | `main` | `dev` |
| Web | https://dream-tracker-ochre.vercel.app | https://dream-tracker-git-dev-balharzs-projects.vercel.app |
| Android appka | **Northstar** `com.dreamtracker.app` (později z Google Play) | **Northstar Dev** `com.dreamtracker.app.dev`, oranžové DEV v ikoně |
| Stažení APK | `/DreamTracker.apk` na ostrém webu | `/NorthstarDev.apk` na vývojovém webu |
| Coach, Pro + AI | skryté | zapnuté |
| Testovací přepínač plánu | jen účet majitele (`balharzdenek@gmail.com`) | všichni |
| Poznávací znak | — | oranžový štítek **DEV** vedle loga |

Obě appky můžou být na telefonu současně. Appka jen načítá web, takže změna webu se projeví po otevření appky. Nové APK je potřeba jen při změně nativního kódu (notifikace, widget, přihlášení přes Google).

**Databáze je jedna společná** (Supabase). Vývojová verze tedy pracuje s ostrými daty. Změny databáze proto dělat jen „přidávací“ (nový sloupec, nová tabulka), nikdy nic nemazat ani nepřejmenovávat, dokud to ostrá verze používá. Samostatná testovací databáze přijde, až bude víc uživatelů.

### Jak se pracuje
1. Všechno nové se dělá na `dev`. Push → Vercel postaví vývojový web → Northstar Dev ho hned načte.
2. Když je to otestované, `dev` se sloučí do `main` → Vercel nasadí ostrý web → appka z Google Play to má po otevření.
3. Nehotová věc se dá sloučit do `main` taky, pokud je schovaná za přepínačem v `src/lib/channel.ts` (`FEATURES`). Tak to je teď s Coachem: kód je v obou větvích, ale zapnutý jen ve vývojové verzi. Nic se nemusí vyřezávat a vracet.
4. Drobné opravy (tlačítko, text) můžou jít rovnou do `main`, potom `main` sloučit zpět do `dev`.

Kanál se pozná podle toho, jak Vercel staví: produkční nasazení (`main`) = live, všechno ostatní včetně `npm run dev` = dev (`vite.config.ts`).

## 2. Hotovo v S73
- SQL S72 (`dreams.negative_image`) spuštěné 2026-12-12. Proto předtím nešlo uložit sen s negativním obrázkem.
- Každé mazání (sen, cíl, zvyk, odměna) se ptá „Delete …? This can't be undone.“ a teprve druhé tlačítko maže.
- Chyba při ukládání snu se ukáže jako hláška místo tichého selhání.
- Ceník Pro: měsíčně $4.99, ročně $29.99, doživotně $99 (stejné funkce, jen jiný způsob placení). Ceny měsíc/rok jsou návrh, finální se nastaví v Play Console.
- Free limity vidět v Nastavení: 2 sny, 4 cíle, 3 odměny, 3 aktivní zvyky.

## 3. Co musí udělat majitel

### Hned
1. **Povolit veřejný přístup k vývojovému webu.** Vercel teď náhledy zamyká přihlášením do Vercelu, takže Northstar Dev by ukázal přihlašovací stránku Vercelu. Vercel → dream-tracker → Settings → Deployment Protection → Vercel Authentication vypnout. Vývojový web pak bude veřejný stejně jako ostrý (kdo nezná adresu, nenajde ho).
2. Nainstalovat obě APK (ostrou z ostrého webu, Dev z vývojového webu).
3. Supabase → Authentication → URL Configuration → přidat vývojovou adresu do Redirect URLs (kvůli resetu hesla ve vývojové verzi).

### Před nahráním na Google Play (blokery)
1. **Účet Google Play Console** ($25 jednorázově), ověření identity. Osobní účet založený po listopadu 2023 musí před ostrým vydáním projít **uzavřeným testem s aspoň 12 testery po dobu 14 dní**. Firemní účet (Dream IT Company, s D-U-N-S číslem) tuhle povinnost nemá.
2. **Cílové Android API.** Appka teď cílí na API 34 (Capacitor 6). Google Play vyžaduje pro nové appky aktuální úroveň (API 35, od srpna 2026 pravděpodobně 36). Potřeba upgrade Capacitor 6 → 7/8 — udělá Claude (S74), majitel jen otestuje.
3. **Podpisový klíč pro vydání** a balíček `.aab` místo debug APK. Klíč vytvoří Claude, majitel ho musí bezpečně uložit (ztráta = konec aktualizací; Play App Signing to zmírní).
4. **Právní texty:** doplnit `[TODO]` v `public/privacy.html` a `public/terms.html` (firma, IČO, adresa, e-mail).
5. **Název appky:** rozhodnout (`docs/NAMING.md`). „Northstar“ jako habit tracker na Google Play už existuje.
6. **Obsah obchodu:** ikona 512×512, grafika 1024×500, aspoň 2 screenshoty telefonu, krátký a dlouhý popis, kategorie, hodnocení obsahu, formulář Data safety, kontakt.
7. **Smazání účtu:** Google vyžaduje, aby šel účet smazat z appky i přes webový odkaz. V appce je zatím jen export dat → Claude doplní (S75).

### Platby (po nahrání do Play Console)
- U digitálního obsahu v appce z Google Play se musí platit přes **Google Play Billing** (karty přes Stripe apod. Google v appce nepovolí).
- Produkty (měsíční a roční předplatné, doživotní nákup) jde založit, až je v Play Console nahraný první balíček (stačí interní test).
- Doporučení: **RevenueCat** (zdarma do $2 500 měsíčního příjmu) — řeší předplatné, obnovení, vrácení a „Restore purchases“. Majitel založí účet a propojí ho s Play Console (servisní účet Google Cloud). Claude pak napojí appku a tabulku `entitlements` místo testovacího přepínače (S66).

### Přihlášení přes Google / Facebook
- Appka je WebView a Google v něm webové přihlášení blokuje. Musí se použít nativní přihlášení (plugin) → nové APK, pak `supabase.auth.signInWithIdToken`.
- Majitel založí v Google Cloud Console OAuth klienta (Web + Android se SHA-1 podpisového klíče) a zapne Google v Supabase → Authentication → Providers.
- Facebook: potřebuje Facebook Developer appku a její schválení (Meta review). Doporučení: spustit s Googlem, Facebook později — přináší málo registrací a hodně papírování.
- Kdy: Google přihlášení klidně až během uzavřeného testu (SHA-1 z Play App Signing je známé až po nahrání do Play Console). Na schválení appky nemá vliv.

## 4. Pořadí
1. S73 ✅ verze live/dev, potvrzení mazání, ceník, přepínač pro majitele.
2. S74 upgrade Capacitoru (cílové API), release podpis, `.aab`.
3. S75 smazání účtu v appce + webová stránka pro smazání.
4. Majitel: Play Console, texty, grafika → interní test → uzavřený test.
5. S66 platby (RevenueCat + Play Billing) během testu.
6. S76 přihlášení přes Google během testu.
7. Ostré vydání.
