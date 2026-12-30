# LifeVoyage (dříve Northstar) — ostrá a vývojová verze, cesta na Google Play

> Založeno 2026-12-12 (S73). Zdroj pravdy pro to, jak se vyvíjí, testuje a vydává.

> **Stav 2026-12-12: vývojová verze (`dev`) je uspaná.** Majitel nejdřív dodělá ostrou verzi (platby, přihlášení, Google Play). Pracuje se jen na `main`, do `dev` se nic nekopíruje. Kód Coache je uložený v `main`, jen vypnutý (`FEATURES.coach` v `src/lib/channel.ts`). Až se k němu vrátíme, stačí `main` sloučit do `dev`.

## 1. Dvě verze

| | Ostrá (live) | Vývojová (dev) |
|---|---|---|
| Git větev | `main` | `dev` |
| Web | https://dream-tracker-ochre.vercel.app | https://dream-tracker-git-dev-balharzs-projects.vercel.app |
| Android appka | **LifeVoyage** `com.dreamtracker.app` (později z Google Play) | **Northstar Dev** `com.dreamtracker.app.dev`, oranžové DEV v ikoně |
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
2. ~~**Cílové Android API.**~~ ✅ S74: Capacitor 8, cílové API 36. Majitel otestuje nové APK na telefonu.
3. ~~**Podpisový klíč pro vydání** a balíček `.aab`~~ ✅ S74: klíč vytvořen, `.aab` se staví (viz §5). **Majitel musí klíč zálohovat** (ztráta = konec aktualizací; Play App Signing to zmírní).
4. ~~**Právní texty**~~ ✅ S92: jediné znění je na firemním webu (https://www.dreamitcompany.cz/lifevoyage/privacy a https://www.dreamitcompany.cz/lifevoyage/terms, složka `DIT moon`), appka tam odkazuje a staré adresy přesměrovává. Do Play Console dát tyhle adresy. **Upravit, až se zapnou platby** (teď tam je, že placené plány nejsou) **a AI**. Adresa firmy se mění v lednu 2027.
5. ~~**Název appky**~~ ✅ LifeVoyage (S84, `docs/NAMING.md`).
6. **Obsah obchodu:** ikona 512×512, grafika 1024×500, aspoň 2 screenshoty telefonu, krátký a dlouhý popis, kategorie, hodnocení obsahu, formulář Data safety, kontakt.
7. **Smazání účtu:** Google vyžaduje, aby šel účet smazat z appky i přes webový odkaz. Kód hotový (S75): v appce Nastavení → Delete account, na webu `/delete-account` (tuhle adresu dát do Data safety). SQL spuštěno 2026-12-30.

### Platby (po nahrání do Play Console)
- U digitálního obsahu v appce z Google Play se musí platit přes **Google Play Billing** (karty přes Stripe apod. Google v appce nepovolí).
- Produkty (měsíční a roční předplatné, doživotní nákup) jde založit, až je v Play Console nahraný první balíček (stačí interní test).
- Doporučení: **RevenueCat** (zdarma do $2 500 měsíčního příjmu) — řeší předplatné, obnovení, vrácení a „Restore purchases“. Majitel založí účet a propojí ho s Play Console (servisní účet Google Cloud). Claude pak napojí appku a tabulku `entitlements` místo testovacího přepínače (S66).

### Přihlášení přes Google / Facebook
- Appka je WebView a Google v něm webové přihlášení blokuje. Musí se použít nativní přihlášení (plugin) → nové APK, pak `supabase.auth.signInWithIdToken`.
- **Kód je hotový (S76, APK 1.0.80):** nativní plugin `GoogleSignInPlugin` (Credential Manager), web `src/lib/google-sign-in.ts`. V prohlížeči jde přihlášení přes přesměrování Supabase OAuth. Tlačítko „Continue with Google“ se ukáže, až bude nastavená proměnná `VITE_GOOGLE_WEB_CLIENT_ID`.
- **Nastaveno 2026-12-12 (osobní Gmail majitele):** Google Cloud projekt **Dream Tracker** (ID `dream-tracker-app`), souhlasová obrazovka „Dream Tracker“ zveřejněná (In production, jen základní rozsahy → bez ověřování Googlem). Klienti: webový „Dream Tracker web“ (Client ID `800650815688-llt4cl31iivlkj2oc1ua7n5lsl48osfs.apps.googleusercontent.com`, secret jen u majitele a v Supabase), Android „APK z webu (debug)“, „release (upload key)“, „Northstar Dev (debug)“. Supabase: Google provider zapnutý. Vercel: `VITE_GOOGLE_WEB_CLIENT_ID` (Production + Preview). Ověřeno přihlášení na localhostu. Starý projekt `northstar-517510` vypnutý (smaže se po 30 dnech).
- Při testu dokončit výběr účtu do pár minut, jinak Supabase vrátí „OAuth state has expired“ a pošle na Site URL nepřihlášeného.
- V okně Googlu je „Pokračovat do aplikace cqhggjhidxmtmnunhzjx.supabase.co“. Hezký název by chtěl vlastní doménu pro Supabase Auth (placené).
- Název v Google Auth Platform → Branding je od 2026-12-30 „LifeVoyage“. Google ho uživatelům ukáže až po ověření („Verify branding“), to zatím odeslané není.
- **Původní postup (pro případ, že by se nastavovalo znovu):**
  1. [Google Cloud Console](https://console.cloud.google.com) → nový projekt (např. „Northstar“) → *APIs & Services → OAuth consent screen*: External, název appky, e-mail podpory, rozsahy `openid`, `email`, `profile` → publikovat (In production).
  2. *Credentials → Create credentials → OAuth client ID → Web application.* Do *Authorized redirect URIs* dát `https://cqhggjhidxmtmnunhzjx.supabase.co/auth/v1/callback`. Opsat **Client ID** a **Client secret**.
  3. Ve stejném projektu *OAuth client ID → Android*, balíček `com.dreamtracker.app`, jeden klient pro každý otisk SHA-1:
     - `81:3B:41:64:DC:AC:38:D6:B5:EB:E0:D2:BF:20:B3:C4:DF:35:B7:EB` — debug klíč na PC majitele, tím je podepsané APK ke stažení z webu (`/DreamTracker.apk`),
     - `76:77:00:61:BE:7E:2B:5D:64:F6:F6:BF:29:D1:48:F2:C9:2A:EE:66` — upload klíč (release build),
     - později SHA-1 z Play Console → *App integrity → App signing* (verze z Google Play).
     - Appka Northstar Dev (`com.dreamtracker.app.dev`) potřebuje vlastního Android klienta se stejným debug SHA-1.
  4. Supabase → *Authentication → Providers → Google*: zapnout, vložit Client ID a Client secret webového klienta. *Skip nonce check* nechat vypnuté. V *URL Configuration* musí být mezi Redirect URLs `https://dream-tracker-ochre.vercel.app`.
  5. Vercel → projekt → *Settings → Environment Variables*: `VITE_GOOGLE_WEB_CLIENT_ID` = Client ID webového klienta → Redeploy. (Pro lokální vývoj totéž do `.env.local`.)
- Účet založený e-mailem a heslem se při přihlášení Googlem se stejným e-mailem propojí, protože e-maily jsou potvrzené (auto-potvrzení je zapnuté).
- Chyba `DEVELOPER_ERROR` / „No credentials available“ v appce většinou znamená chybějícího Android klienta pro daný SHA-1 nebo balíček.
- Facebook: potřebuje Facebook Developer appku a její schválení (Meta review). Doporučení: spustit s Googlem, Facebook později — přináší málo registrací a hodně papírování.
- Verze z Google Play bude fungovat až po přidání SHA-1 z Play App Signing (bod 3). Na schválení appky nemá vliv.

## 4. Pořadí
1. S73 ✅ verze live/dev, potvrzení mazání, ceník, přepínač pro majitele.
2. S74 ✅ upgrade Capacitoru (cílové API 36), release podpis, `.aab`.
3. S75 smazání účtu v appce + webová stránka pro smazání ✅.
4. Majitel: Play Console, texty, grafika → interní test → uzavřený test.
5. S66 platby (RevenueCat + Play Billing) během testu.
6. S76 přihlášení přes Google během testu.
7. Ostré vydání.

## 5. Build nativní appky (od S74)

Capacitor 8, cílové API 36, min API 24, Gradle 8.14.3, Java 21. Systémová Java na PC je 17, proto `JAVA_HOME` na JDK z Android Studia.

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
cd android
.\gradlew.bat bundleLiveRelease     # Google Play: app\build\outputs\bundle\liveRelease\app-live-release.aab
.\gradlew.bat assembleLiveDebug     # APK ke stažení z ostrého webu
.\gradlew.bat assembleDevDebug      # APK Northstar Dev
```

- Pokud `gradlew.bat` spadne na „Unable to access jarfile …Northstar Goals\gradle…“ (kvůli „&“ v cestě), spustit wrapper přímo: `& "$env:JAVA_HOME\bin\java.exe" -classpath "gradle\wrapper\gradle-wrapper.jar" org.gradle.wrapper.GradleWrapperMain assembleLiveDebug`.

- S86: vlastní upozornění na nové APK se u instalací z Google Play nesmí ukázat (pravidla Play). Hlídá to `installer` v `HabitsWidgetPlugin.getInfo`; balíček pro Play proto musí být sestavený až z kódu od S86.
- Před každým nahráním do Play Console zvýšit `versionCode` v `android/app/build.gradle` (teď 1) a podle potřeby `versionName`.
- Cesta k projektu obsahuje „&“, a na tom na Windows padá `npx cap …`. Volat CLI přímo: `node node_modules/@capacitor/cli/bin/capacitor sync`.

### Podpisový klíč (upload key)
- `android/keystore/northstar-release.jks`, alias `northstar`, RSA 4096, platnost 10 000 dní.
- Hesla jsou v `android/keystore.properties`. Oba soubory jsou v gitignore a **existují jen na tomhle PC**.
- **Zálohovat** oba soubory (správce hesel nebo šifrovaný disk mimo PC). Při nahrání zapnout v Play Console **Play App Signing**: Google pak drží podpisový klíč appky a tenhle klíč slouží jen k nahrávání. Když se ztratí, dá se přes podporu Google vyměnit.
- Otisk upload klíče: SHA-1 `76:77:00:61:BE:7E:2B:5D:64:F6:F6:BF:29:D1:48:F2:C9:2A:EE:66`. Pro přihlášení přes Google (S76) bude potřeba hlavně SHA-1 z Play App Signing, ten bude znát až Play Console.
