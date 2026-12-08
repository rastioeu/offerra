/**
 * Aktivuje 20 existujúcich seed inzerátov (12 predaj + 8 prenájom) pre
 * TestFlight a Apple review, aby katalóg nepôsobil prázdno.
 *
 * ZISTENÉ PRED PÍSANÍM TOHTO SKRIPTU (Rastio, 8.12.2026, zadanie „seed
 * dáta pre TestFlight"): appka UŽ MÁ 60 seed inzerátov (`is_seed=true`,
 * realistické mestá/ceny/fotky zo Fázy 1, august 2026) — ale VŠETKY sú
 * REJECTED/CLOSED/DRAFT, nie jediný ACTIVE. Presne to robilo katalóg
 * prázdnym, nie chýbajúce dáta. Vytvárať 20 ÚPLNE NOVÝCH inzerátov s
 * novými fotkami (ako pôvodné zadanie chcelo) by duplikovalo prácu a
 * pridalo riziko (licencovanie fotiek, nekonzistentná kvalita) bez
 * dôvodu — tento skript preto REAKTIVUJE vybraný, regionálne rozložený
 * podmnožinu existujúcich REJECTED seed inzerátov namiesto generovania
 * nových. CLOSED inzeráty sa NEDOTÝKAJÚ — majú `final_amount`/`closed_at`,
 * sú to zmysluplné uzavreté obchody z testovania, nie „len skryté".
 *
 * Fotky (`seed/APARTMENT/…`, `seed/HOUSE/…`) sú zdieľané stock obrázky
 * bez skutočných ľudí, overené že ich NEPOUŽÍVA žiadny neseed inzerát.
 *
 * Mení:
 *  1. status REJECTED → ACTIVE na 20 vybraných inzerátoch (12 SALE + 8
 *     RENT, rozložené po 7 z 8 krajov), zmaže rejection_reason/rejected_at.
 *  2. offer_deadline (bežiaci odpočet „Ponuky do…") na 5 z nich.
 *  3. 14 ponúk (`property_offer`, stav PENDING, 1-3 na inzerát) na 6 z
 *     nich, od seed uchádzačov, ktorí NIE SÚ vlastníkom.
 *
 * Konkrétne ID aj sumy sú pevné (nie random za behu) — nech je presne
 * vidieť a opakovateľné, čo sa zmenilo. `random.seed(42)` pri príprave,
 * aby sa dalo prepočítať.
 *
 * SPUSTENIE: SUPABASE_ACCESS_TOKEN=sbp_… node scripts/apply-seed-activation.mjs
 * IDEMPOTENTNÉ: UPDATE má `and status='REJECTED'`, takže druhý beh nič
 * znova neurobí (inzeráty už budú ACTIVE). Vklad ponúk má `where not
 * exists` kontrolu rovnakej dvojice (inzerát, uchádzač).
 * PO SPUSTENÍ: node scripts/check-seed-activation.mjs (rovnaký token).
 */
const MGMT = 'https://api.supabase.com/v1/projects/vxqvpgzwefcehugmhaft/database/query';

const CHOSEN_IDS = [
  '189504e9-37be-4ec2-830f-3a31ea5f5995',
  '28e90a6f-a958-4db7-a086-3911ed55445e',
  '65f9ac48-01b3-4e4f-8995-67c2e73ca182',
  '49f5c250-ea6d-487d-9229-6bb6ae9119c1',
  'c80e1349-327f-4946-a77f-1637597053c1',
  '9fbf530e-772a-4b95-b05e-63b167f9f3ce',
  '6d3d9c7e-2bf9-45ba-b329-ec7946ba8975',
  '38a4d694-4c1f-4b5b-9d83-4ef60b6f0579',
  'f8155d40-4448-4a70-9ac9-f1b0171e211a',
  '577a0d57-c762-4af9-bce1-886b904082ee',
  '4786809b-c447-4d0a-9b0b-6e7d32b1dcb6',
  'c2ce5a0f-f035-44de-af0c-aca973377c58',
  'eaff3f34-064d-4b3b-9f4d-bafa0ba9c2e0',
  'e04e724a-5cff-4c48-9fcb-de80a2a6ccdc',
  '5d59a18e-8b71-4250-95ec-1331d1e300f8',
  '6947bd4e-6680-4ba6-9d31-06b11528f293',
  '7e9ea1b5-359c-4d00-8b65-1e5e82903d23',
  'c2998b63-58cf-4e5c-a458-b897637aab3c',
  'f7515a53-400f-4cd6-8d23-28f4708825db',
  '9a0aac62-bf47-4e5a-9922-ccb7e8a3c170'
];

const SQL = `
update offerra.property
   set status = 'ACTIVE', rejection_reason = null, rejected_at = null
 where id in ({CHOSEN_IDS}) and status = 'REJECTED';

update offerra.property
   set offer_deadline = case id
    when '189504e9-37be-4ec2-830f-3a31ea5f5995' then now() + interval '3 days'
    when '28e90a6f-a958-4db7-a086-3911ed55445e' then now() + interval '5 days'
    when '65f9ac48-01b3-4e4f-8995-67c2e73ca182' then now() + interval '7 days'
    when '49f5c250-ea6d-487d-9229-6bb6ae9119c1' then now() + interval '10 days'
    when 'c80e1349-327f-4946-a77f-1637597053c1' then now() + interval '14 days'
    else offer_deadline
   end
 where id in ({DEADLINE_IDS});

insert into offerra.property_offer (property_id, bidder_id, amount)
select v.property_id::uuid, v.bidder_id::uuid, v.amount::numeric
  from (values
  ('189504e9-37be-4ec2-830f-3a31ea5f5995', 'd7a94dca-4ae8-40b0-942d-3dffaf58b744', 134800.0),
  ('189504e9-37be-4ec2-830f-3a31ea5f5995', '0ee67338-2a4b-4083-bfe5-271af34df9af', 131700.0),
  ('189504e9-37be-4ec2-830f-3a31ea5f5995', 'cd32d6c1-03bb-4a00-b5f1-f6640ba2695a', 130600.0),
  ('28e90a6f-a958-4db7-a086-3911ed55445e', '4f52dc9e-386f-4ae1-94fb-aa0f0149e2b4', 317700.0),
  ('28e90a6f-a958-4db7-a086-3911ed55445e', 'd7a94dca-4ae8-40b0-942d-3dffaf58b744', 291000.0),
  ('28e90a6f-a958-4db7-a086-3911ed55445e', '0ee67338-2a4b-4083-bfe5-271af34df9af', 303900.0),
  ('65f9ac48-01b3-4e4f-8995-67c2e73ca182', 'cad70799-8a38-4441-94de-e3293c3157d6', 114800.0),
  ('65f9ac48-01b3-4e4f-8995-67c2e73ca182', 'd7a94dca-4ae8-40b0-942d-3dffaf58b744', 126400.0),
  ('65f9ac48-01b3-4e4f-8995-67c2e73ca182', '0ee67338-2a4b-4083-bfe5-271af34df9af', 123700.0),
  ('49f5c250-ea6d-487d-9229-6bb6ae9119c1', 'cad70799-8a38-4441-94de-e3293c3157d6', 124900.0),
  ('c80e1349-327f-4946-a77f-1637597053c1', '0ee67338-2a4b-4083-bfe5-271af34df9af', 78900.0),
  ('9fbf530e-772a-4b95-b05e-63b167f9f3ce', 'cad70799-8a38-4441-94de-e3293c3157d6', 299600.0),
  ('9fbf530e-772a-4b95-b05e-63b167f9f3ce', '34679bd8-41d1-4507-a2c6-29efb1aa74e7', 354100.0),
  ('9fbf530e-772a-4b95-b05e-63b167f9f3ce', 'dbc9c702-b281-4e74-a16a-3d0b8993bc34', 311900.0)
  ) as v(property_id, bidder_id, amount)
 where not exists (
   select 1 from offerra.property_offer po
    where po.property_id = v.property_id::uuid and po.bidder_id = v.bidder_id::uuid
 );
`
  .replace('{CHOSEN_IDS}', CHOSEN_IDS.map((id) => `'${id}'`).join(','))
  .replace('{DEADLINE_IDS}', ['189504e9-37be-4ec2-830f-3a31ea5f5995','28e90a6f-a958-4db7-a086-3911ed55445e','65f9ac48-01b3-4e4f-8995-67c2e73ca182','49f5c250-ea6d-487d-9229-6bb6ae9119c1','c80e1349-327f-4946-a77f-1637597053c1'].map((id) => `'${id}'`).join(','));

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error('Chýba SUPABASE_ACCESS_TOKEN v prostredí.');
  process.exit(1);
}
const res = await fetch(MGMT, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: SQL }),
});
const body = await res.text();
console.log(`HTTP ${res.status}: ${body}`);
process.exit(res.ok ? 0 : 1);
