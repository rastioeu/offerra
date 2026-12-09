# Offerra — príprava a podanie do App Store (9.12.2026)

Poradie podľa Rastia: 1) prázdne stavy + párovanie ✅ (report
`OFFERRA_PRAZDNE_STAVY_2026-12-09.md`) → 2) **Fáza 1 (tento report) →
STOP** → 3) fázy 2–4 → 4) build 1.4.0 (7) + submit len po „OK SUBMIT".

## Fáza 1 — čo chýbalo a čo je dorobené

| Bod | Chýbalo? | Stav |
|---|---|---|
| 1.1 Mazanie účtu | **áno, dve chyby**: mazalo zdieľané prihlásenie (MUTARK/Famiglia) a nemazalo súbory fotiek | ✅ RUNTIME — fotka 200 → **400 po 61 s**, SELECT Offerra = 0, prihlásenie aj MUTARK profil ostali |
| 1.2 Nahlásenie inzerátu / používateľa | nie (existovalo); pribudlo nahlásenie autora dopytu a v konverzácii | 🟡 UI |
| 1.2 Blokovanie používateľa | **áno** | ✅ RUNTIME (DB), 🟡 UI |
| 1.2 Súhlas s podmienkami pri registrácii | **áno** (len pasívna veta) | ✅ zápis RUNTIME, 🟡 obrazovka |
| 1.2 Kontakt na prevádzkovateľa | **áno** | 🟡 Nastavenia |
| 1.2 Admin skryje nahlásené do 24 h | skrytie existovalo; **chýbalo upozornenie adminovi** | ✅ RUNTIME 2/2 |
| 1.3 Apple + Google prihlásenie | nie | 🟡 (v DB 3 Apple + 2 Google účty, posledné 9/2026) |
| 1.4 Štítok UKÁŽKA | **na karte v katalógu áno** | 🟡 |
| 1.5 Prázdne stavy | áno | pozri report prázdnych stavov |

### Ako je vyriešené zdieľané prihlásenie (1.1)
Offerra maže **len** schému `offerra` a priečinok `offerra-media/<uid>/`.
`auth.users` sa nemaže: MUTARK trigger `handle_new_user` zakladá každému
účtu MUTARK profil, takže by sa zmazal aj ten. Po zmazaní ostane len holé
prihlásenie bez akýchkoľvek Offerra dát — po novom prihlásení appka začne
registráciou od nuly, nič sa neobnoví. **Pre Apple to zodpovedá „delete
the account and its data" v rámci appky**; ak by recenzent namietal, že
ostal e-mail v zdieľanom auth, riešenie je rozhodnutie Rastia (MUTARK
a Famiglia sa teraz nevyvíjajú).

### Nájdená a opravená chyba navyše
Odkaz „Podmienky používania"/„Ochrana súkromia" na prihlasovacej obrazovke
brána okamžite vracala na prihlásenie — recenzent by podmienky neotvoril.

## Čo má Rastio otestovať na builde 1.4.0
1. Prihlásenie: ťukni „Podmienky používania" → dokument ostane otvorený.
2. Odhlás sa a prihlás cez Apple, potom cez Google.
3. Prvé otvorenie po update: obrazovka „Podmienky používania" so štyrmi
   bodmi, políčkom a tlačidlami; bez políčka nepustí ďalej.
4. Katalóg: na seed kartách štítok UKÁŽKA.
5. Cudzí inzerát → „Zablokovať" → potvrdenie → návrat; inzerát z katalógu
   zmizne; Nastavenia → Zablokovaní → Odblokovať → vráti sa.
6. Nastavenia → Kontakt na prevádzkovateľa → ťuk na e-mail a telefón.
7. Na testovacom účte: Nastavenia → Zmazať účet → po novom prihlásení
   prezývka od nuly.

## Ďalej (po tvojom súhlase s Fázou 1)
Fáza 2 metadáta SK/EN/DE + offerra.sk/podpora, Fáza 3 screenshoty, Fáza 4
App Privacy + Review Notes. Build a submit až po „OK SUBMIT".
