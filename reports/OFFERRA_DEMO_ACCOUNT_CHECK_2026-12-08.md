# Overenie demo účtu pre Apple review — 8.12.2026

Zadanie: overiť presne účet `applereview@offerra.app` / heslo zadané
Rastiom, nemeniť ho, a potvrdiť, že účet appku pre recenzenta naozaj
ukáže funkčnú (profil, katalóg, podanie ponuky, žiadosť o obhliadku,
žiadne blokovanie/admin práva).

## ✅ OVERENÉ RUNTIME

| Kontrola | Výsledok |
|---|---|
| Heslo v `/root/.offerra-secrets` (`DEMO_PASSWORD`) zhoduje sa so zadaným | ✅ zhoda, **nemenené** |
| `POST /auth/v1/token?grant_type=password` s `applereview@offerra.app` | ✅ **HTTP 200**, platný `access_token` vrátený |
| Profil (`offerra.profile`, priamy SELECT) | `nickname: "demo_ucet"` (vyplnená, nie prázdna), `is_blocked: false`, `role: "USER"` |
| Katalóg — ACTIVE inzerát viditeľný **cez vlastný token demo účtu** (nie anon, nie Management API) | `GET /rest/v1/property?status=eq.ACTIVE` s Authorization demo účtu → **HTTP 200**, 1 inzerát (`Predám dom v širšom centre Banskej Štiavnice`) |
| Podanie ponuky — skutočný `INSERT` pod rolou `authenticated` s JWT demo účtu, v transakcii zámerne zrušenej na konci | ✅ prešlo (`offer=t`) |
| Žiadosť o obhliadku — rovnako, skutočný `INSERT` | ✅ prešlo (`viewing=t`) |
| Po teste: žiadny nový riadok v DB | `property_offer` od demo účtu: **0** (rollback fungoval), `viewing` od demo účtu: 7 (nezmenené, staré dáta, moje testy sa nezapísali) |

**Dôležitý detail z postupu, nie chyba appky:** prvý pokus o test ponuky
zlyhal na RLS (`new row violates row-level security policy`), lebo môj
testovací SQL použil `status = 'ACTIVE'` — to je stav **inzerátu**, nie
ponuky. Appka sama vždy vkladá ponuku s predvoleným stavom `PENDING`
(DB default aj appkový kód), takže sa to reálneho používateľa/recenzenta
netýka. Po oprave testu (bez explicitného stavu, necháva sa na default)
prešlo bez problému.

## Zhrnutie pre Apple review

Demo účet `applereview@offerra.app`:
- prihlási sa heslom, ktoré je uložené v App Store Connect → App Review notes (nezmenené),
- má vyplnenú prezývku, nie je prázdny profil,
- vidí aspoň jeden ACTIVE inzerát v katalógu,
- môže podať ponuku aj požiadať o obhliadku (overené skutočným zápisom do
  databázy pod jeho identitou, nie len prečítaním kódu/politiky),
- nie je blokovaný, nemá admin práva (recenzent tak uvidí appku presne
  tak, ako ju vidí bežný používateľ, nie špeciálny pohľad).

Recenzent by pri tomto účte nemal naraziť na prázdnu obrazovku ani chybu
pri žiadnom z týchto krokov.
