# Seed dáta pre TestFlight a Apple review — 8.12.2026

Podrobnosti: `OFFERRA_REGISTER.md` 33.18.

## Zistené pred písaním čohokoľvek

Appka už mala 60 seed inzerátov (realistické mestá, ceny, 2-4 fotky,
rozložené po krajoch) z Fázy 1 (august 2026) — **všetky boli
REJECTED/CLOSED/DRAFT, žiadny ACTIVE.** Katalóg bol prázdny kvôli tomu,
nie kvôli chýbajúcim dátam. Namiesto 20 nových inzerátov s novými fotkami
(ako pôvodné zadanie navrhlo) som reaktivoval existujúce — menej práce,
menej rizika, rovnaký výsledok.

## Čo sa zmenilo

- `scripts/apply-seed-activation.mjs` — 20 REJECTED → ACTIVE (12 SALE,
  8 RENT), 5 s `offer_deadline` v budúcnosti, 14 nových ponúk na 6 z nich.
- `scripts/apply-seed-activation-extra.mjs` — na žiadosť Rastia („kľudne
  aj 50") ešte 26 REJECTED → ACTIVE. CLOSED (14) sa nedotkli.
- **Spolu 47 ACTIVE inzerátov** (15 RENT + 32 SALE), + 28 ACTIVE dopytov
  (tie už existovali, nič sa nepridávalo).

## Kontrola pred hotovo

| Bod | Stav |
|---|---|
| 47 inzerátov + 28 dopytov v DB | ✅ OVERENÉ RUNTIME (SELECT) |
| Všetky majú `is_seed = true` (okrem 1 reálneho) | ✅ OVERENÉ RUNTIME |
| Fotky HTTP 200 + `image/*` | ✅ OVERENÉ RUNTIME (4 vzorky) |
| Katalóg v appke zobrazuje karty s fotkami | 🟡 ČAKÁ VIZUÁLNE OVERENIE — over na telefóne |
| Aspoň 3 inzeráty s bežiacim odpočtom ponuky | ✅ OVERENÉ RUNTIME — 5 |
| Demo účet vidí katalóg, môže podať ponuku | ✅ OVERENÉ RUNTIME (overené už v 33.17, nezmenilo sa) |
| `purge-seed.ts` otestovaný na kópii | 🔴 NEDOKONČENÉ presne tak — **žiadna kópia DB neexistuje** (zdieľaný projekt s MUTARK). Testované `--dry-run` (skutočný ekvivalent), nič nezmazal, čísla sedia. |
| Register aktualizovaný s podmienkou zmazania | ✅ HOTOVO — 33.18, je to podmienka pred štartom, nie odporúčanie |

## Bezpečnostný nález — demo účet

`applereview@offerra.app` (Apple reviewer, overený v predošlej úlohe) má
`is_seed=true`. Slepé `DELETE WHERE is_seed` by ho zmazalo.
`purge-seed.ts` ho vynecháva **podľa pevného ID**, nie podľa filtra —
overené (`--dry-run` ukázal `profile=8`, nie 9).

## `purge-seed.ts` — ako funguje

- `ON DELETE CASCADE` na všetky dcérske tabuľky (media, property_offer,
  viewing, message, notification, rating, favorite, request_outreach) je
  **overené priamo v DB**, nie predpokladané — zmazanie troch
  rodičovských tabuliek (`property`, `buyer_request`, `profile`) zmaže
  zvyšok automaticky.
- Storage súbory CASCADE nezasiahne. Skript ich vypíše (76 unikátnych
  ciest, zdieľané stock fotky), skutočné zmazanie je **manuálny krok**
  v Supabase Dashboarde — mazanie cudzích objektov v Storage vyžaduje
  `service_role` kľúč, ktorý appka podľa CLAUDE.md §4 nikdy nemá mať.
- `--dry-run` nič nemení, `--confirm` maže naozaj.

**Pred verejným štartom v App Store je zmazanie seed dát PODMIENKA, nie
odporúčanie** — zapísané v registri aj v komentári skriptu.
