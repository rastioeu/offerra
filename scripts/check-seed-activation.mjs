/**
 * Overenie `apply-seed-activation.mjs` naozaj v DB — nie len že skript
 * doletel bez chyby. Číta skutočné SELECTy, nič nemení.
 *
 * SPUSTENIE: SUPABASE_ACCESS_TOKEN=sbp_… node scripts/check-seed-activation.mjs
 */
const MGMT = 'https://api.supabase.com/v1/projects/vxqvpgzwefcehugmhaft/database/query';
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error('Chýba SUPABASE_ACCESS_TOKEN');
  process.exit(1);
}

async function q(query) {
  const r = await fetch(MGMT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  return JSON.parse(await r.text());
}

let fails = 0;
function check(label, ok, detail) {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}\n        ${detail}`);
  if (!ok) fails++;
}

const byType = await q(
  "select transaction_type, count(*) n from offerra.property where status='ACTIVE' and is_seed group by 1"
);
const sale = Number(byType.find((r) => r.transaction_type === 'SALE')?.n ?? 0);
const rent = Number(byType.find((r) => r.transaction_type === 'RENT')?.n ?? 0);
check('12 seed SALE + 8 seed RENT aktívnych', sale === 12 && rent === 8, `SALE=${sale} RENT=${rent}`);

const deadlines = await q(
  "select count(*) n from offerra.property where status='ACTIVE' and offer_deadline > now()"
);
const deadlineCount = Number(deadlines[0].n);
check('aspoň 3 ACTIVE inzeráty s bežiacim odpočtom ponuky', deadlineCount >= 3, `${deadlineCount}`);

const regions = await q(
  "select count(distinct region) n from offerra.property where status='ACTIVE' and is_seed"
);
check('rozložené po viacerých krajoch (nie len Bratislava)', Number(regions[0].n) >= 5, `${regions[0].n} krajov`);

const demandCount = await q("select count(*) n from offerra.buyer_request where status='ACTIVE'");
check('aspoň 5 ACTIVE dopytov', Number(demandCount[0].n) >= 5, `${demandCount[0].n}`);

const demoOk = await q(
  "select is_blocked, role, nickname is not null and nickname <> '' as has_nick from offerra.profile where nickname='demo_ucet'"
);
check(
  'demo účet nie je ovplyvnený (nie seed vo výsledku čistenia, nie blocked, nie admin)',
  demoOk[0] && demoOk[0].is_blocked === false && demoOk[0].role === 'USER' && demoOk[0].has_nick,
  JSON.stringify(demoOk[0])
);

console.log(fails === 0 ? '\nVŠETKO OK' : `\n${fails} ZLYHALO`);
process.exit(fails === 0 ? 0 : 1);
