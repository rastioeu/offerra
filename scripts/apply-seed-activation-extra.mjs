/**
 * Druhé kolo aktivácie seed inzerátov (Rastio, 8.12.2026: „kľudne daj aj
 * viacej inzerátov, aj 50"). Nadväzuje na `apply-seed-activation.mjs`
 * (prvých 20) — aktivuje VŠETKÝCH 26 zvyšných REJECTED seed inzerátov
 * z toho istého, už preverenej kandidátnej skupiny (majú fotky,
 * majú izby alebo sú pozemok). Spolu s pôvodnými 20 a 1 reálnym to dá
 * **47 ACTIVE** inzerátov v katalógu — Rastio chcel „kľudne aj 50",
 * toto je maximum, čo táto overená skupina (60 seed, minus CLOSED/DRAFT)
 * dovoľuje bez znižovania kvality (menej fotiek, chýbajúce izby).
 *
 * CLOSED seed inzeráty sa ani tu NEDOTÝKAJÚ — majú `final_amount`,
 * sú to uzavreté obchody z testovania, aktivovať ich by znamenalo
 * predstierať rozbehnutý obchod, ktorý už skončil.
 *
 * Mení LEN status REJECTED → ACTIVE (bez nových ponúk/termínov —
 * tie už existujú v dostatočnom počte z prvého kola).
 *
 * SPUSTENIE: SUPABASE_ACCESS_TOKEN=sbp_… node scripts/apply-seed-activation-extra.mjs
 * IDEMPOTENTNÉ (`and status='REJECTED'`).
 */
const MGMT = 'https://api.supabase.com/v1/projects/vxqvpgzwefcehugmhaft/database/query';

const IDS = [
  'a8d5c607-c053-46f5-8073-bff0ff4f9a9e',
  '255d9af6-d00c-45a5-b060-67873af7f997',
  'c5e3e15f-ea5c-4d67-bddc-3225e10a76d9',
  '7095b979-545a-4f7b-9698-dd8ae7fdca99',
  'fea2dc5b-e3b4-4caf-9346-0d97fb0ea235',
  'a8dfd893-48e2-47e3-86e5-7146d2779422',
  '8006e28f-192a-4978-816f-1402844ad4f6',
  '499e7ebc-afc2-4c9d-b90f-5f6f71e5d645',
  '4dd44c15-13c2-4a89-a306-72a120b61e99',
  'f3f6b195-1b64-4427-a836-36155aa373dd',
  '413b29c0-7d0b-4f81-9509-152d188ab897',
  'ec2e378c-fd33-41c9-993d-fde2d2844cdf',
  'fa3b25cf-787b-4784-a115-6dca297ab66d',
  '6c1dbd2d-1b72-442f-bd29-a21dbd959305',
  '8ff584f2-31e0-41f6-ba5e-e9f8d49936c1',
  '517972b0-aef9-497d-bace-73dc11990da8',
  'a11a954e-70f3-4c2a-9c89-06d71745cd0d',
  '6cf2c002-ba75-4e16-a64d-ef862355049e',
  '0c8a5e5d-e631-4668-b5f0-91f2862825f9',
  '43595698-2dd4-4161-9525-9af1f882e3b1',
  'dc20330e-373b-4443-9476-49d9a55fc3e0',
  '4fb0dca9-c8b5-433e-a944-0dba4b1f0543',
  '1c362124-6975-4343-9016-d838f294bab3',
  'a3a438b5-f86b-4fe8-9276-0ae2e69e8ae2',
  '8bce74d6-bc94-4767-8d46-159ee59fa03b',
  'fdfe975f-832a-4b73-855f-23ac28711b1c',
];

const SQL = `
update offerra.property
   set status = 'ACTIVE', rejection_reason = null, rejected_at = null
 where id in (${IDS.map((id) => `'${id}'`).join(',')}) and status = 'REJECTED';
`;

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error('Chýba SUPABASE_ACCESS_TOKEN');
  process.exit(1);
}
const res = await fetch(MGMT, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: SQL }),
});
console.log(`HTTP ${res.status}: ${await res.text()}`);
process.exit(res.ok ? 0 : 1);
