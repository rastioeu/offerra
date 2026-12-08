# Offerra — TestFlight, 8.12.2026

Nadväzuje na `OFFERRA_REGISTER.md` 33.11 (odkaz pôvodne vydaný 29.9.2026)
a 33.13–33.15 (toto zadanie). **Žiadny nový build sa nespúšťal** — appka
na rodinnom telefóne jednoducho nebola nainštalovaná, čo bol celý pôvodne
nahlásený problém „appka nejde". Diagnostika z 8.12.2026 (appka v dev
režime naozaj zbalila 1231 modulov pre iOS bez chyby, backend/RLS/
Realtime/demo prihlásenie overené priamo, nie odhadom) nenašla nič
rozbité — zodpovedá tomu.

## Verejný odkaz na inštaláciu

**https://testflight.apple.com/join/35NuYwZZ**

Otvor na iPhone, ktorý to má testovať. Po inštalácii appku otvor,
**zavri a otvor ešte raz** — appka má `expo-updates` s kontrolou OTA pri
každom spustení, druhé otvorenie zaručí, že beží najnovší balík (nie len
to, čo bolo zabalené v samotnom builde #5 ešte v auguste).

## Demo účet (keby bolo treba prihlásiť sa inak než cez vlastný Apple/Google)

- E-mail: `applereview@offerra.app`
- Heslo: je v `/root/.offerra-secrets` (`DEMO_PASSWORD`) — **zámerne
  nie je napísané tu**, tento report ide do verejného repa
  `rastioeu/offerra` (CLAUDE.md §4). Poslal som ho priamo v chate.

## Čo otestovať (5 bodov)

1. **Appka sa spustí a nabehne na katalóg** (alebo na prihlásenie, ak si
   ešte neprihlásený) — žiadna biela obrazovka, žiadne zamrznutie.
2. **Prihlásenie cez Apple alebo Google** prejde a appka ťa vráti do
   katalógu (nie na `localhost` ani na chybu).
3. **V úprave inzerátu s aspoň 2 fotkami:** skús „+ Fotky" a vyber v albume
   viac fotiek naraz (nie len jednu) — mal by sa ich pridať viac súčasne,
   s počítadlom `n/10`.
4. **Tlačidlo „Nastaviť titulnú"** pri niektorej fotke (okrem tej s
   odznakom TITULNÁ) — po kliknutí sa má tá fotka presunúť na prvé miesto
   a odznak prejde na ňu; po zatvorení a znovuotvorení appky má katalóg
   stále ukazovať tú istú fotku pre tento inzerát (nemá sa striedať).
5. **Vytvor nový inzerát a nahraj prvú fotku** — má automaticky dostať
   odznak TITULNÁ bez toho, aby si čokoľvek klikal (DB trigger z 25.9.2026).

Pri čomkoľvek, čo nesadí, napíš mi prosím presné znenie toho, čo appka
ukázala (text chyby, alebo čo presne vidíš na obrazovke) — nie len „nejde".

## Čo je v builde #5 cez OTA, ale ešte nie je menovite potvrdené (zdedené z registra)

Appka a backend sa od commitu `fe1dc03` (29.9.2026) **nezmenili** — nižšie
je presne to, čo aktuálny build/OTA obsahuje, ale Rastio to ešte
nepotvrdil menovite pre konkrétnu obrazovku (§1 CLAUDE.md: slovné
hlásenie bez názvu obrazovky sa nepočíta ako „✅ POTVRDENÉ POUŽÍVATEĽOM"):

- **10 fotiek k inzerátu + výber viacerých naraz z albumu** (33.1–33.4).
- **Titulná fotka, ktorú si vlastník vyberie, ostáva stále titulná**
  (33.5, opravená v 33.7 — predtým mala odznak vždy prvá fotka bez
  tlačidla, teraz má tlačidlo každá fotka okrem skutočne vybranej).
- **Staré inzeráty majú pevnú titulnú fotku** (backfill, 33.8 — dátová
  zmena v DB, nepotrebuje OTA ani potvrdenie na telefóne, len vizuálne
  že katalóg dnes nerotuje).
- **Nová fotka k inzerátu bez vybranej titulnej sa stane titulnou
  automaticky** (DB trigger, 33.10 — funguje v DB, potvrdené testom nad
  skutočnou databázou, chýba len potvrdenie „vyzerá to tak aj na
  obrazovke").

Toto **nie je nedokončená práca** — kód aj DB sú hotové a overené tak, ako
sa dalo overiť bez telefónu. Je to presne ten zoznam vecí, ktoré čakajú na
tvoje „vyskúšal som a vyzerá to takto", nič viac.

## Čo ostáva mimo appky (App Store Connect, nesúvisí s TestFlight odkazom vyššie)

- Age rating: **vedome ponechaný podľa `advisory`** (nie 18+) —
  zapísané v registri 33.13.
- Overenie Apple zmluvy (Agreements, Tax and Banking) — na tebe, 33.14.
- App Privacy dotazník, Pricing and Availability, screenshoty, finálne
  Submit for Review — stále manuálne kroky z `APP_STORE_METADATA_EAS_PUSH.md`,
  nezmenené.
