/**
 * Runtime test App Store blokerov (Fáza 1, 9.12.2026) proti živej DB.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_… node scripts/check-appstore-moderation.mjs
 *
 * Všetko ako PRIHLÁSENÝ používateľ (GoTrue → PostgREST/Storage), nie SQL
 * zadnými dverami — tak, ako to robí appka. Testovacie účty majú doménu
 * `.invalid` a na konci sa zmažú.
 *
 * Jeden test beží v SQL bloku, ktorý sa ZÁMERNE vráti (rollback cez
 * výnimku), aby nezanechali stopu mimo Offerry:
 *  - nahlásenie → upozornenie adminom (inak by skutočným adminom prišiel
 *    push o testovacom nahlásení),
 *
 * Mazanie účtu: zdieľané prihlásenie (MUTARK/Famiglia) ostáva vždy —
 * trigger `handle_new_user` dáva každému účtu MUTARK profil.
 */
import { ANON, URL_, check, createTestUser, dropTestUsers, login, q, rest, sql, summary } from './lib/test-db.mjs';

const BUCKET = 'offerra-media';

async function storage(jwt, path, init = {}) {
  const r = await fetch(`${URL_}/storage/v1/${path}`, {
    ...init,
    headers: { apikey: ANON, Authorization: `Bearer ${jwt}`, ...(init.headers ?? {}) },
  });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

async function activeProperty(owner, city) {
  const [{ id }] = await sql(`
    insert into offerra.property (owner_id, transaction_type, property_type, status, title, city, area_m2, rooms, is_seed)
    values (${q(owner)}, 'SALE', 'APARTMENT', 'DRAFT', 'Test', ${q(city)}, 50, 2, false) returning id`);
  await sql(`insert into offerra.media (property_id, url) values (${q(id)}, 'https://example.invalid/x.jpg')`);
  await sql(`update offerra.property set status = 'ACTIVE' where id = ${q(id)}`);
  return id;
}

try {
  await dropTestUsers();
  const city = `Testovo-${Date.now()}`;

  // ═══ 1.2 BLOKOVANIE ══════════════════════════════════════════════
  const A = await createTestUser('blocker');
  const B = await createTestUser('blocked');
  const jwtA = await login(A);
  const jwtB = await login(B);
  const propA = await activeProperty(A.id, city);
  const propB = await activeProperty(B.id, city);
  const [{ id: reqB }] = await sql(`insert into offerra.buyer_request (user_id, transaction_type, city, status, description, is_seed)
    values (${q(B.id)}, 'SALE', ${q(city)}, 'ACTIVE', 'test', false) returning id`);

  const msg1 = await rest(jwtB, 'rpc/send_message', { method: 'POST', body: { p_property_id: propA, p_request_id: null, p_recipient: A.id, p_content: 'Dobrý deň, je byt voľný?' } });
  check('pred blokovaním: B pošle A správu', msg1.status === 200, `${msg1.status} ${JSON.stringify(msg1.data)}`);
  const seeBefore = await rest(jwtA, `property?id=eq.${propB}&select=id`);
  check('pred blokovaním: A vidí inzerát B', seeBefore.data?.length === 1);

  const blk = await rest(jwtA, 'user_block', { method: 'POST', body: { blocker_id: A.id, blocked_id: B.id }, headers: { Prefer: 'return=representation' } });
  check('A zablokuje B (REST insert user_block)', blk.status === 201, `${blk.status} ${JSON.stringify(blk.data)}`);
  const fake = await rest(jwtB, 'user_block', { method: 'POST', body: { blocker_id: A.id, blocked_id: B.id } });
  check('B NEVIE vytvoriť blokovanie v mene A', fake.status >= 400, `${fake.status}`);

  const seeProp = await rest(jwtA, `property?id=eq.${propB}&select=id`);
  check('po blokovaní: A NEVIDÍ inzerát B', seeProp.status === 200 && seeProp.data.length === 0, JSON.stringify(seeProp.data));
  const seeReq = await rest(jwtA, `buyer_request?id=eq.${reqB}&select=id`);
  check('po blokovaní: A NEVIDÍ dopyt B', seeReq.status === 200 && seeReq.data.length === 0);
  const seeMsg = await rest(jwtA, `message?sender_id=eq.${B.id}&select=id`);
  check('po blokovaní: A NEVIDÍ staré správy od B', seeMsg.status === 200 && seeMsg.data.length === 0);
  const othersSee = await rest(jwtB, `property?id=eq.${propB}&select=id`);
  check('B svoj inzerát vidí ďalej (blokovanie je osobné, nie zmazanie)', othersSee.data?.length === 1);

  const msg2 = await rest(jwtB, 'rpc/send_message', { method: 'POST', body: { p_property_id: propA, p_request_id: null, p_recipient: A.id, p_content: 'Ešte raz?' } });
  check('po blokovaní: B NEPOŠLE A správu', msg2.status >= 400 && /neželá/.test(JSON.stringify(msg2.data)), `${msg2.status} ${JSON.stringify(msg2.data)}`);
  const offer = await rest(jwtB, 'property_offer', { method: 'POST', body: { property_id: propA, bidder_id: B.id, amount: 100000, status: 'PENDING' } });
  check('po blokovaní: B NEDÁ ponuku na inzerát A', offer.status >= 400, `${offer.status} ${JSON.stringify(offer.data)}`);
  const viewing = await rest(jwtB, 'viewing', { method: 'POST', body: { property_id: propA, requester_id: B.id, status: 'REQUESTED' } });
  check('po blokovaní: B NEPOŽIADA o obhliadku inzerátu A', viewing.status >= 400, `${viewing.status}`);

  const list = await rest(jwtA, 'rpc/my_blocked_users', { method: 'POST', body: {} });
  check('Nastavenia: zoznam zablokovaných obsahuje B', list.status === 200 && list.data.length === 1 && list.data[0].blocked_id === B.id);

  const unb = await rest(jwtA, `user_block?blocker_id=eq.${A.id}&blocked_id=eq.${B.id}`, { method: 'DELETE' });
  check('A odblokuje B', unb.status === 204, `${unb.status}`);
  const seeAgain = await rest(jwtA, `property?id=eq.${propB}&select=id`);
  check('po odblokovaní: A znova vidí inzerát B', seeAgain.data?.length === 1);

  // ═══ 1.2 SÚHLAS S PODMIENKAMI + jazyk (stĺpcové oprávnenia) ═════
  const patch = await rest(jwtA, `profile?id=eq.${A.id}`, { method: 'PATCH', body: { terms_accepted_at: new Date().toISOString(), lang: 'de' } });
  check('appka zapíše terms_accepted_at a lang (PATCH ako používateľ)', patch.status === 204, `${patch.status} ${JSON.stringify(patch.data)}`);
  const me = await rest(jwtA, 'rpc/my_profile', { method: 'POST', body: {} });
  check('my_profile() vráti terms_accepted_at', me.status === 200 && Boolean(me.data?.[0]?.terms_accepted_at), JSON.stringify(me.data));
  const peek = await rest(jwtB, `profile?id=eq.${A.id}&select=terms_accepted_at`);
  check('cudzí NEVIE prečítať čas súhlasu iného (stĺpec bez SELECT)', peek.status >= 400, `${peek.status}`);

  // ═══ 1.2 NAHLÁSENIE → ADMINI (v rollback bloku) ═════════════════
  let reportResult = '';
  try {
    await sql(`do $$ declare n int; c int; begin
      perform set_config('request.jwt.claims', json_build_object('sub', ${q(A.id)}, 'role', 'authenticated')::text, true);
      select count(*) into c from offerra.notification where type = 'SYSTEMOVE' and title = 'Nové nahlásenie';
      insert into offerra.report (reporter_id, target_type, target_id, reason) values (${q(A.id)}, 'USER', ${q(B.id)}, 'NEVHODNY_OBSAH');
      select count(*) - c into n from offerra.notification where type = 'SYSTEMOVE' and title = 'Nové nahlásenie';
      raise exception 'VYSLEDOK admin_notifikacie=% admini=%', n, (select count(*) from offerra.profile where role = 'ADMIN');
    end $$;`);
  } catch (e) {
    reportResult = /VYSLEDOK admin_notifikacie=(\d+) admini=(\d+)/.exec(String(e))?.slice(1).join('/') ?? String(e);
  }
  const [got, admins] = reportResult.split('/');
  check('nové nahlásenie → upozornenie každému adminovi (blok vrátený)', got && got === admins && Number(got) > 0, reportResult);
  const leaked = await sql(`select count(*)::int c from offerra.report where reporter_id = ${q(A.id)}`);
  check('rollback: testovacie nahlásenie v DB neostalo', leaked[0].c === 0);

  // ═══ 1.1 MAZANIE ÚČTU ═══════════════════════════════════════════
  const D = await createTestUser('delete');
  const jwtD = await login(D);
  const propD = await activeProperty(D.id, city);
  const path = `${D.id}/${propD}/test.jpg`;
  // 1×1 JPEG (najmenší platný súbor)
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
  const up = await storage(jwtD, `object/${BUCKET}/${path}`, { method: 'POST', body: jpeg, headers: { 'Content-Type': 'image/jpeg' } });
  check('fotka nahratá do offerra-media/<uid>/…', up.status === 200, `${up.status} ${JSON.stringify(up.data)}`);
  const avatar = await storage(jwtD, `object/${BUCKET}/${D.id}/avatar.jpg`, { method: 'POST', body: jpeg, headers: { 'Content-Type': 'image/jpeg' } });
  check('avatar nahratý', avatar.status === 200);
  const publicUrl = `${URL_}/storage/v1/object/public/${BUCKET}/${path}`;
  await sql(`update offerra.media set url = ${q(publicUrl)} where property_id = ${q(propD)}`);
  const before = await fetch(publicUrl);
  check('PRED zmazaním: verejná URL fotky vracia 200 image/jpeg', before.status === 200 && /image\/jpeg/.test(before.headers.get('content-type') ?? ''), `${before.status} ${before.headers.get('content-type')}`);

  // Presne kroky `src/lib/account.ts`: list (rekurzívne) → remove → kontrola → rpc.
  async function listAll(prefix) {
    const r = await storage(jwtD, `object/list/${BUCKET}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset: 0 }) });
    if (r.status !== 200) throw new Error(`list ${r.status} ${JSON.stringify(r.data)}`);
    const out = [];
    for (const o of r.data) {
      if (o.id == null) out.push(...(await listAll(`${prefix}/${o.name}`)));
      else out.push(`${prefix}/${o.name}`);
    }
    return out;
  }
  const files = await listAll(D.id);
  check('zoznam súborov účtu nájde obe fotky (aj vo vnorenom priečinku)', files.length === 2, JSON.stringify(files));
  const rm = await storage(jwtD, `object/${BUCKET}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: files }) });
  check('Storage remove prešiel', rm.status === 200, `${rm.status}`);
  const left = await listAll(D.id);
  check('po remove v priečinku nič neostalo', left.length === 0);
  const mutarkBefore = await sql(`select count(*)::int c from public.profiles where id = ${q(D.id)}`);
  const del = await rest(jwtD, 'rpc/delete_my_account', { method: 'POST', body: {} });
  // Každý účet v zdieľanom auth má MUTARK profil (trigger `handle_new_user`
  // na auth.users) → prihlásenie sa NEMAŽE nikdy, mažú sa len Offerra dáta.
  check('delete_my_account() → OFFERRA_ONLY (prihlásenie je zdieľané)', del.status === 200 && del.data === 'OFFERRA_ONLY', `${del.status} ${JSON.stringify(del.data)} mutark_profil_pred=${mutarkBefore[0].c}`);

  // CDN môže chvíľu držať starú kópiu — meria sa pôvodná URL, kým nespadne
  // (max 3 min), a zapíše sa, za koľko.
  const t0 = Date.now();
  let after = await fetch(publicUrl);
  while (after.status === 200 && Date.now() - t0 < 180000) {
    await new Promise((r) => setTimeout(r, 10000));
    after = await fetch(publicUrl);
  }
  check('PO zmazaní: pôvodná verejná URL fotky vracia 4xx', after.status >= 400 && after.status < 500, `HTTP ${after.status} po ${Math.round((Date.now() - t0) / 1000)} s`);
  const rows = await sql(`select
      (select count(*) from offerra.profile where id = ${q(D.id)})::int profile,
      (select count(*) from offerra.property where owner_id = ${q(D.id)})::int property,
      (select count(*) from offerra.media where property_id = ${q(propD)})::int media,
      (select count(*) from storage.objects where bucket_id = '${BUCKET}' and name like ${q(D.id + '/%')})::int objects,
      (select count(*) from auth.users where id = ${q(D.id)})::int auth_user,
      (select count(*) from public.profiles where id = ${q(D.id)})::int mutark_profile`);
  console.log('   SELECT po zmazaní:', JSON.stringify(rows[0]));
  const r0 = rows[0];
  check('SELECT: Offerra profil, inzerát, media aj storage objekty = 0', r0.profile + r0.property + r0.media + r0.objects === 0);
  check('MUTARK/Famiglia nedotknuté: auth.users aj MUTARK profil ostali', r0.auth_user === 1 && r0.mutark_profile === mutarkBefore[0].c);
  const jwtD2 = await login(D);
  const me2 = await rest(jwtD2, 'rpc/my_profile', { method: 'POST', body: {} });
  check('po opätovnom prihlásení NIČ z Offerry nie je (prázdny profil → nová registrácia)', me2.status === 200 && me2.data.length === 0, JSON.stringify(me2.data));
} finally {
  await dropTestUsers();
  const r = await sql(`select count(*)::int c from auth.users where email like '%@offerra-test.invalid'`);
  check('upratané: žiadny testovací účet nezostal', r[0].c === 0);
  summary();
}
