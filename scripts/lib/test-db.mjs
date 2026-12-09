/**
 * Pomocník pre runtime testy proti živej (zdieľanej) DB.
 *
 * - `sql()` = Supabase Management API (CLAUDE.md §4), token LEN z prostredia.
 * - `createTestUser()` založí dočasný účet v `auth.users` s heslom
 *   vygenerovaným PRI BEHU (nikdy v repe — `rastioeu/offerra` je verejný),
 *   aby sa dalo prihlásiť cez GoTrue a volať PostgREST/Storage ako
 *   skutočný používateľ (RLS, auth.uid()).
 * - `dropTestUsers()` ich zmaže; e-maily majú doménu `.invalid`, takže
 *   sa nedajú pomýliť so skutočným účtom.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const MGMT = 'https://api.supabase.com/v1/projects/vxqvpgzwefcehugmhaft/database/query';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!TOKEN) {
  console.error('Chýba SUPABASE_ACCESS_TOKEN');
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(new URL('../../.env', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
);
export const URL_ = env.EXPO_PUBLIC_SUPABASE_URL;
export const ANON = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const TEST_DOMAIN = 'offerra-test.invalid';

export async function sql(query) {
  const r = await fetch(MGMT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`SQL HTTP ${r.status}: ${text}\n--- ${query.slice(0, 300)}`);
  return JSON.parse(text);
}

export const q = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);

export async function createTestUser(label, profile = {}) {
  const id = randomUUID();
  const email = `${label}-${id.slice(0, 8)}@${TEST_DOMAIN}`;
  const password = randomBytes(18).toString('base64url');
  await sql(`
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', ${q(id)}, 'authenticated', 'authenticated', ${q(email)},
      crypt(${q(password)}, gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
    values (gen_random_uuid(), ${q(id)}, ${q(id)},
      jsonb_build_object('sub', ${q(id)}, 'email', ${q(email)}), 'email', now(), now(), now());
  `);
  if (profile !== null) {
    const nick = profile.nickname ?? `test_${label}_${id.slice(0, 6)}`;
    await sql(`insert into offerra.profile (id, nickname, is_seed, lang, terms_accepted_at, notif_onboarded_at, age_confirmed_at, agent_declaration_at)
      values (${q(id)}, ${q(nick)}, false, ${q(profile.lang ?? null)}, now(), now(), now(), now())`);
  }
  return { id, email, password };
}

export async function login(user) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: user.password }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`login HTTP ${r.status}: ${JSON.stringify(j)}`);
  return j.access_token;
}

/** PostgREST volanie ako prihlásený používateľ (schéma offerra). */
export async function rest(jwt, path, { method = 'GET', body, headers = {} } = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
      'Accept-Profile': 'offerra',
      'Content-Profile': 'offerra',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, data };
}

export async function dropTestUsers() {
  // `.invalid` doména = výhradne účty z týchto testov.
  await sql(`delete from offerra.profile where id in (select id from auth.users where email like '%@${TEST_DOMAIN}');
             delete from auth.users where email like '%@${TEST_DOMAIN}';`);
}

let pass = 0, fail = 0;
export function check(name, ok, detail = '') {
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? `  — ${detail}` : ''}`);
}
export function summary() {
  console.log(`\n${pass}/${pass + fail} OK`);
  if (fail > 0) process.exitCode = 1;
}
