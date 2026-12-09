# Offerra — prázdne stavy ako vstupná brána + párovanie dopytov (9.12.2026)

Podrobne: `OFFERRA_REGISTER.md`, Fáza 34. Nasadenie: **nový build 1.4.0**
(rozhodnutie Rastia — nie OTA). DB časť beží naostro už teraz.

| Bod | Stav | Dôkaz / čo otestovať |
|---|---|---|
| Zoznam prázdnych stavov (A1) | ✅ odovzdaný pred začatím | register 34.1 |
| Každý prázdny stav: nadpis + text + tlačidlo | 🟡 | Katalóg s filtrom obce, kde nič nie je; prepnúť na Mapu; „len obľúbené"; tab Dopyty s filtrom; Oznámenia; Profil s prázdnymi sekciami — povedz, či je všade nadpis, dve vety a terakotové tlačidlo |
| Prázdny filter → predvyplnený dopyt | ✅ logika (Node 17/17), 🟡 tok | Katalóg → filter Prenájom + Byt + obec + cena do → „Zadať dopyt" → formulár musí mať všetko vyplnené vrátane kraja a popisu; stačí „Zverejniť" |
| Texty SK/EN/DE | ✅ štruktúra (i18n 16/16) | jazykovú správnosť posúdi Rastio |
| Párovanie dopytov | ✅ RUNTIME 22/22 | `node scripts/check-request-matching.mjs` |
| Notifikácia otvorí detail inzerátu | ✅ logika (Node 6/6), 🟡 telefón | po prvej reálnej zhode ťukni na push |
| Typ sa dá vypnúť samostatne | ✅ RUNTIME (REST 201 → 0 notifikácií) | Nastavenia → „Inzerát podľa môjho dopytu" |
| Limit 3/deň + súhrn | ✅ RUNTIME | súhrn o 20:00 (pg_cron `0 19 * * *` UTC) |
| Počet zhôd pri dopyte | ✅ RUNTIME (RPC = 5), 🟡 UI | Profil → Moje dopyty, tab Dopyty, detail dopytu → sekcia ZHODY |
| Seed nespúšťa notifikácie | ✅ SELECT = 0 | register 34.4 |
| Podmienka mazania seedu v registri | ✅ | register 34.5 (reálne ACTIVE ≥ 10; dnes 1) |
| OTA nasadené | ⏸ zámerne nie | zmena zadania: ide do buildu 1.4.0 |

**Doručenie pushu na iPhone nie je overené** — DB vytvorí notifikáciu
a zavolá Expo Push; či príde na telefón, uvidí Rastio pri prvej zhode.

**Verzia nebumpnutá:** zvýšenie `version` by odstrihlo OTA od buildu #6.
Bumpne sa pri builde 1.4.0 (7) po „OK SUBMIT".
