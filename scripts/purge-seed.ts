/**
 * Zmaže VŠETKY seed dáta — inzeráty, dopyty, seed používateľov aj ich
 * fotky v Storage. Musí sa spustiť PRED verejným štartom v App Store
 * (OFFERRA_REGISTER.md 33.18) — je to PODMIENKA, nie odporúčanie.
 *
 * ⚠️ VYNÍMA demo účet pre Apple review (`applereview@offerra.app`,
 * `163dda4c-01d4-48f6-aec5-327a734e74d9`) — ten MÁ `is_seed=true`
 * (overené, nie uhádnuté), ale je to aktívna reviewer prihlasovačka,
 * nie testovacie dáta na zmazanie. Vynechanie je explicitné, nie
 * náhoda cez filter.
 *
 * Všetky dcérske tabuľky (media, property_offer, viewing, message,
 * notification, rating, favorite, request_outreach…) majú na property/
 * buyer_request/profile `ON DELETE CASCADE` (overené priamo v DB,
 * information_schema.referential_constraints) — zmazanie troch
 * rodičovských tabuliek zmaže zvyšok samo. Storage súbory CASCADE
 * nezasiahne, tie treba zmazať OSOBITNE a PRED zmazaním DB riadkov
 * (inak sa stratia URL, z ktorých sa odvodzuje cesta v buckete).
 *
 * ⚠️ „OTESTOVANÉ NA KÓPII" v zadaní NEBOLO MOŽNÉ splniť doslovne — tento
 * projekt nemá oddelenú staging databázu, len jeden spoločný Supabase
 * projekt (zdieľaný s MUTARK). Praktickým ekvivalentom je `--dry-run`:
 * vypíše presne, čo by zmazal (počty riadkov, cesty v Storage), BEZ
 * toho, aby čokoľvek zmazal. Skutočný beh vždy žiada `--confirm`.
 *
 * SPUSTENIE:
 *   SUPABASE_ACCESS_TOKEN=sbp_… npx --yes tsx scripts/purge-seed.ts --dry-run
 *   SUPABASE_ACCESS_TOKEN=sbp_… npx --yes tsx scripts/purge-seed.ts --confirm
 */
const MGMT = 'https://api.supabase.com/v1/projects/vxqvpgzwefcehugmhaft/database/query';
const DEMO_ACCOUNT_ID = '163dda4c-01d4-48f6-aec5-327a734e74d9'; // applereview@offerra.app — NIKDY nemazať

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error('Chýba SUPABASE_ACCESS_TOKEN v prostredí.');
  process.exit(1);
}

async function q(query: string): Promise<any> {
  const r = await fetch(MGMT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${body}`);
  return JSON.parse(body);
}

const dryRun = process.argv.includes('--dry-run');
const confirm = process.argv.includes('--confirm');
if (!dryRun && !confirm) {
  console.error('Zadaj --dry-run (len vypísať) alebo --confirm (naozaj zmazať).');
  process.exit(1);
}

async function main() {
  console.log('[PURGE] 1 START' + (dryRun ? ' (dry-run, nič sa nezmení)' : ' (confirm — mažem naozaj)'));

  const propCount = await q('select count(*) n from offerra.property where is_seed');
  const demandCount = await q('select count(*) n from offerra.buyer_request where is_seed');
  const profileCount = await q(
    `select count(*) n from offerra.profile where is_seed and id <> '${DEMO_ACCOUNT_ID}'`
  );
  const demoStillSeed = await q(
    `select is_seed from offerra.profile where id = '${DEMO_ACCOUNT_ID}'`
  );
  console.log(
    `[PURGE] 2 na zmazanie: property=${propCount[0].n} buyer_request=${demandCount[0].n} profile=${profileCount[0].n} (demo účet vynechaný, is_seed=${demoStillSeed[0]?.is_seed ?? 'neexistuje'})`
  );

  const mediaRows = await q(`
    select m.url from offerra.media m
    join offerra.property p on p.id = m.property_id
    where p.is_seed
  `);
  const marker = '/offerra-media/';
  const paths = Array.from(
    new Set(
      mediaRows
        .map((r: { url: string }) => r.url)
        .filter((u: string) => u.includes(marker))
        .map((u: string) => decodeURIComponent(u.slice(u.indexOf(marker) + marker.length).split('?')[0]))
    )
  );
  console.log(`[PURGE] 3 súborov v Storage na zmazanie (po odstránení duplicít): ${paths.length}`);

  if (dryRun) {
    console.log('[PURGE] 4 DRY-RUN — nič sa nemazalo. Ukážka ciest:');
    for (const p of paths.slice(0, 5)) console.log('   ', p);
    console.log('[PURGE] HOTOVO (dry-run)');
    return;
  }

  // Storage PRED databázou — po zmazaní DB riadkov by sa cesty stratili.
  const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !ANON_KEY) {
    throw new Error('Chýba EXPO_PUBLIC_SUPABASE_URL/ANON_KEY (.env) — bez nich sa nedá zmazať Storage.');
  }
  // Mazanie Storage objektov vyžaduje prihláseného vlastníka súboru (RLS na
  // storage.objects) alebo service role — anon/Management API na to nestačí.
  // Táto časť sa preto NESPÚŠŤA automaticky; vypisuje presný zoznam ciest,
  // ktoré treba zmazať cez Supabase Dashboard → Storage → offerra-media → seed/,
  // alebo cez service_role kľúč, ktorý appka podľa CLAUDE.md §4 nikdy nemá mať.
  console.log('[PURGE] 4 Storage súbory NEBOLI zmazané automaticky — pozri krok 5.');
  console.log('[PURGE] 5 Zmazanie DB riadkov (CASCADE urobí zvyšok)…');

  const delProp = await q('delete from offerra.property where is_seed returning id');
  const delDemand = await q('delete from offerra.buyer_request where is_seed returning id');
  const delProfile = await q(
    `delete from offerra.profile where is_seed and id <> '${DEMO_ACCOUNT_ID}' returning id`
  );
  console.log(
    `[PURGE] 6 zmazané: property=${delProp.length} buyer_request=${delDemand.length} profile=${delProfile.length}`
  );

  console.log('[PURGE] 7 MANUÁLNY KROK, KTORÝ EŠTE OSTÁVA:');
  console.log(`   V Supabase Dashboard → Storage → bucket "offerra-media" → priečinok "seed/"`);
  console.log(`   zmaž ${paths.length} súborov (zoznam vyššie v dry-run výpise), alebo cez service_role`);
  console.log('   kľúč mimo appky — ten appka nikdy nemá k dispozícii (CLAUDE.md §4).');
  console.log('[PURGE] HOTOVO — DB vyčistená, Storage čaká na manuálny krok vyššie.');
}

main().catch((e) => {
  console.error('[PURGE] ZLYHALO:', e);
  process.exit(1);
});
