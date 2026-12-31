# LifeVoyage: odpovědi do formulářů v Play Console

Připraveno 2026-12-31 podle toho, co appka opravdu dělá, a podle nápovědy Googlu. Formuláře vyplňuje a potvrzuje majitel. Přesné znění otázek se může lišit. Až přibudou platby nebo AI, odpovědi upravit.

## Data safety

**Společné otázky**
- Sbírá nebo sdílí appka data? **Ano, sbírá.** Sdílí: **ne** (viz poznámka).
- Jsou data při přenosu šifrovaná? **Ano** (vše jde přes HTTPS).
- Může uživatel požádat o smazání? **Ano**, v appce i na https://dream-tracker-ochre.vercel.app/delete-account
- Účet se zakládá: **jméno a heslo** (e-mail) a **OAuth** (Google).

**Druhy dat**

| Druh dat | Sbírá se | Povinné | Účel | Proč |
|---|---|---|---|---|
| Name | ano | volitelné | Account management | jen při přihlášení přes Google |
| Email address | ano | povinné | App functionality, Account management | přihlášení |
| User IDs | ano | povinné | App functionality, Account management | číslo účtu v databázi |
| Photos | ano | volitelné | App functionality | vlastní fotky u snů a odměn |
| In-app search history | ano | volitelné | App functionality | slova z hledání fotek jdou přes náš server na Pixabay a výsledky se na 12 hodin ukládají do mezipaměti |
| Other user-generated content | ano | povinné | App functionality | sny, cíle, zvyky, odměny, poznámky |
| Fitness info | ano | volitelné | App functionality | uživatel si může zapisovat běh nebo cvičení a ukázková data to obsahují |

Zpracování „ephemeral“ nezaškrtávat u ničeho.

Nesbírá se: poloha, kontakty, zprávy, finanční údaje, identifikátory zařízení pro reklamu, analytika, hlášení o pádech.

**Poznámka ke sdílení:** Supabase a Vercel zpracovávají data pro nás, to Google za sdílení nepovažuje. Pixabay dostane jen hledaná slova bez jména a e-mailu, a to až když uživatel sám něco hledá. Záložní Openverse dostane i IP adresu telefonu. Google má výjimku pro přenos, který uživatel sám spustí a čeká ho. Podle toho je odpověď „nesdílí“, je to ale náš výklad.

## Ostatní prohlášení (App content)

| Formulář | Odpověď |
|---|---|
| Privacy policy | https://www.dreamitcompany.cz/lifevoyage/privacy |
| Ads | Ne, appka nemá reklamy |
| App access | Celá appka je za přihlášením. Google potřebuje zkušební účet: majitel založí nový účet jen pro něj a údaje zadá přímo do Play Console. |
| Target audience | 18 a více. (V zásadách máme, že appka není pro děti do 16 let. Skupina 16–17 jde přidat, 18+ je jednodušší.) |
| News app | Ne |
| Government app | Ne |
| Financial features | Žádné |
| Health apps | Zaškrtnout **Activity and fitness**. Appka není zdravotní, ale ukázková data mají cvičení a běh a Google sem počítá i sledování pokroku v kondici. |
| Advertising ID | Ne, appka ho nepoužívá |

## Content rating (dotazník IARC)
- Kategorie: běžná appka (ne hra, ne sociální síť).
- Násilí, sex, vulgarity, drogy: ne. (Appka umí sledovat odvykání, třeba kouření, ale nic takového neukazuje ani nepodporuje.)
- Komunikují spolu uživatelé nebo sdílejí obsah? Ne.
- Sdílí appka polohu? Ne.
- Digitální nákupy? Zatím ne. **Změnit po zapnutí plateb.**
- Hazard: skutečné peníze ani výhry ne, náhodné předměty se nekupují. Jestli se dotazník ptá na **simulovaný hazard**, přečíst si přesnou definici: po splnění zvyku se točí pás s odměnami, které si uživatel sám zadal, bez sázky a bez peněz. Podle nás to hazard není.

## Co je potřeba opravit před nahráním
1. Hotovo (S93, APK 1.0.87): appka už nepoužívá `USE_EXACT_ALARM`. Přesný čas připomínek povoluje uživatel, bez něj přijde připomínka až o hodinu později.
2. **Okno Pro** ukazuje ceny a „Coming soon“. Do ostrého vydání zapojit platby, nebo ceny schovat.
3. **Adresa provozovatele** se v lednu 2027 mění: web, Dun & Bradstreet a platební profil Googlu musí mít stejnou.
