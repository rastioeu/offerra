/**
 * Runtime test párovania dopytov (časť B + C3) proti živej DB.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_… node scripts/check-request-matching.mjs
 *
 * Založí dočasné účty (`@offerra-test.invalid`), dopyt, inzeráty v
 * neexistujúcej obci „Testovo-…" (aby sa nič nepárovalo so skutočnými
 * dátami), zverejní ich a overí SELECTom zhody, notifikácie, limit 3/deň,
 * súhrn, vypnutý typ, seed a počítadlo zhôd volané AKO používateľ. Na
 * konci všetko zmaže.
 */
import { check, createTestUser, dropTestUsers, login, q, rest, sql, summary } from './lib/test-db.mjs';

const CITY = `Testovo-${Date.now()}`;
const PHOTO = 'https://example.invalid/test.jpg';

async function property(owner, { price, rooms = 3, tx = 'SALE', seed = false }) {
  const [{ id }] = await sql(`
    insert into offerra.property (owner_id, transaction_type, property_type, status, title, city, region,
      area_m2, rooms, asking_price_hint, is_seed)
    values (${q(owner)}, ${q(tx)}, 'APARTMENT', 'DRAFT', 'Test byt', ${q(CITY)}, 'Bratislavský kraj',
      70, ${rooms}, ${price ?? 'null'}, ${seed})
    returning id`);
  await sql(`insert into offerra.media (property_id, url, is_cover) values (${q(id)}, ${q(PHOTO)}, true)`);
  await sql(`update offerra.property set status = 'ACTIVE' where id = ${q(id)}`);
  return id;
}

try {
  await dropTestUsers();
  const buyer = await createTestUser('buyer', { lang: 'en' });
  const muted = await createTestUser('muted', { lang: 'sk' });
  const ownerB = await createTestUser('ownerb');
  const ownerC = await createTestUser('ownerc');

  // dopyt kupujúceho + rovnaký dopyt človeka s vypnutým typom ZHODA_DOPYTU
  const mkReq = async (uid) =>
    (await sql(`insert into offerra.buyer_request (user_id, transaction_type, property_type, city, region,
       budget_max, rooms_min, status, is_seed)
       values (${q(uid)}, 'SALE', 'APARTMENT', ${q(CITY)}, 'Bratislavský kraj', 200000, 3, 'ACTIVE', false)
       returning id`))[0].id;
  const reqBuyer = await mkReq(buyer.id);
  const reqMuted = await mkReq(muted.id);
  // Vypnutie presne tak, ako ho robí prepínač v Nastaveniach
  // (`use-notification-prefs.ts`: upsert onConflict user_id,type) — ako
  // prihlásený používateľ cez PostgREST, nie SQL zadnými dverami.
  const jwtMuted = await login(muted);
  const pref = await rest(jwtMuted, 'notification_preference?on_conflict=user_id,type', {
    method: 'POST',
    body: { user_id: muted.id, type: 'ZHODA_DOPYTU', enabled: false, frequency: 'IHNED' },
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
  });
  check('B3: prepínač zapíše vypnutie typu ZHODA_DOPYTU (REST ako používateľ)', pref.status === 201, `${pref.status} ${JSON.stringify(pref.data)}`);

  const p = {};
  p.exact = await property(ownerB.id, { price: 180000 });
  p.tolerant = await property(ownerB.id, { price: 219000, rooms: 2 }); // +9,5 % a o izbu menej
  p.tooExpensive = await property(ownerB.id, { price: 230000 }); // +15 % → nie
  p.noPrice = await property(ownerC.id, { price: null, rooms: 4 });
  p.cheap = await property(ownerC.id, { price: 150000 });
  p.fifth = await property(ownerC.id, { price: 190000 });
  p.seed = await property(ownerC.id, { price: 150000, seed: true });
  p.rent = await property(ownerB.id, { price: 700, tx: 'RENT' });

  const matches = await sql(`select property_id, delivery from offerra.request_match where request_id = ${q(reqBuyer)}`);
  const ids = new Set(matches.map((m) => m.property_id));
  check('presná zhoda sa spárovala', ids.has(p.exact));
  check('tolerancia: +9,5 % ceny a o 1 izbu menej sa spárovala', ids.has(p.tolerant));
  check('inzerát bez ceny sa spároval (cena ho nevylúči)', ids.has(p.noPrice));
  check('+15 % nad strop sa NESPÁROVAL', !ids.has(p.tooExpensive));
  check('prenájom na dopyt „kúpim" sa NESPÁROVAL', !ids.has(p.rent));
  check('C3: seed inzerát sa NESPÁROVAL', !ids.has(p.seed));
  check('spolu 5 zhôd', matches.length === 5, `${matches.length}`);

  const ihned = matches.filter((m) => m.delivery === 'IHNED').length;
  const caka = matches.filter((m) => m.delivery === 'CAKA').length;
  check('B4: 3 odišli hneď, 2 čakajú na súhrn', ihned === 3 && caka === 2, `IHNED=${ihned} CAKA=${caka}`);

  const notifs = await sql(`select type, title, body, property_id, request_id from offerra.notification
                            where user_id = ${q(buyer.id)} order by created_at`);
  console.log('   notifikácie kupujúceho:', JSON.stringify(notifs, null, 1));
  check('B4: presne 3 jednotlivé notifikácie ZHODA_DOPYTU', notifs.length === 3 && notifs.every((n) => n.type === 'ZHODA_DOPYTU'));
  check('B2: nadpis v jazyku používateľa (en)', notifs[0]?.title === 'New listing matching your request');
  check('B2: text „<typ> in <mesto>, <cena> – …"', notifs[0]?.body === `Apartment in ${CITY}, 180 000 € – take a look while it's fresh.`, notifs[0]?.body);
  check('B2: notifikácia nesie property_id → otvorí detail', notifs.every((n) => n.property_id));

  const seedNotif = await sql(`select count(*)::int c from offerra.notification where property_id = ${q(p.seed)}`);
  check('C3: na seed inzerát nevznikla ŽIADNA notifikácia (žiadny typ)', seedNotif[0].c === 0, `${seedNotif[0].c}`);

  const mutedRows = await sql(`select delivery, count(*)::int c from offerra.request_match where request_id = ${q(reqMuted)} group by 1`);
  const mutedNotif = await sql(`select count(*)::int c from offerra.notification where user_id = ${q(muted.id)}`);
  check('B3: vypnutý typ → zhody evidované ako VYPNUTE, 0 notifikácií',
    mutedRows.length === 1 && mutedRows[0].delivery === 'VYPNUTE' && mutedNotif[0].c === 0, JSON.stringify(mutedRows));

  // večerný súhrn (cron volá presne túto funkciu)
  await sql(`select offerra.send_match_digest()`);
  const digest = await sql(`select title, body, property_id, request_id from offerra.notification
                            where user_id = ${q(buyer.id)} and property_id is null`);
  console.log('   súhrn:', JSON.stringify(digest));
  check('B4: jedna súhrnná notifikácia so správnym počtom',
    digest.length === 1 && digest[0].body === '2 more listings matching your requests were added today.');
  check('B4: súhrn pri jednom dopyte vedie na ten dopyt (request_id)', digest[0]?.request_id === reqBuyer);
  const left = await sql(`select count(*)::int c from offerra.request_match where user_id = ${q(buyer.id)} and delivery = 'CAKA'`);
  check('B4: po súhrne nič nečaká', left[0].c === 0);

  // B5: počítadlo a zoznam ako prihlásený používateľ (RLS / auth.uid())
  const jwt = await login(buyer);
  const counts = await rest(jwt, 'rpc/my_request_match_counts', { method: 'POST', body: {} });
  const mine = counts.data?.find?.((c) => c.request_id === reqBuyer);
  check('B5: my_request_match_counts vráti 5 zhôd', counts.status === 200 && mine?.matches === 5, JSON.stringify(counts.data));
  const list = await rest(jwt, 'rpc/request_match_ids', { method: 'POST', body: { p_request: reqBuyer } });
  check('B5: request_match_ids vráti 5 id', list.status === 200 && list.data.length === 5);
  const jwtB = await login(ownerB);
  const foreign = await rest(jwtB, 'rpc/request_match_ids', { method: 'POST', body: { p_request: reqBuyer } });
  check('B5: cudzí dopyt → prázdny zoznam (nevidí cudzie zhody)', foreign.status === 200 && foreign.data.length === 0);
} finally {
  await dropTestUsers();
  const rest_ = await sql(`select count(*)::int c from auth.users where email like '%@offerra-test.invalid'`);
  check('upratané: žiadny testovací účet nezostal', rest_[0].c === 0);
  summary();
}
