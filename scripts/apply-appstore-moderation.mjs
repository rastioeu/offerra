/**
 * App Store review blokery (guideline 1.2 a 5.1.1(v)) — 9.12.2026.
 *
 * 1. `user_block` — blokovanie používateľa používateľom (nie admin blok).
 *    Blokujúci prestane vidieť inzeráty, dopyty, správy a hodnotenia
 *    zablokovaného; zablokovaný mu nevie poslať správu, ponuku, žiadosť
 *    o obhliadku ani osloviť jeho dopyt. Vynútené RESTRICTIVE politikami
 *    a v `send_message()` — nie len skryté v UI.
 * 2. `profile.terms_accepted_at` — výslovný súhlas s podmienkami (EULA
 *    s nulovou toleranciou nevhodného obsahu). `my_profile()` ho vracia,
 *    brána v appke bez neho nepustí ďalej.
 * 3. `delete_my_account()` — zmaže VŠETKY dáta v schéme `offerra`
 *    (kaskádou z `profile`) a uvoľní väzby NO ACTION, kvôli ktorým by
 *    mazanie padlo. Prihlásenie (`auth.users`) zmaže LEN keď ho nepoužíva
 *    MUTARK (`public.profiles`) ani iná appka (FK chyba → ostáva).
 *    Fotky v `offerra-media` maže appka cez Storage API PRED týmto
 *    volaním — SQL ich zmazať nevie (`storage.protect_delete`).
 * 4. Nové nahlásenie → upozornenie všetkým adminom (SYSTEMOVE), aby sa
 *    stihlo vybaviť do 24 h.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_… node scripts/apply-appstore-moderation.mjs
 *
 * Idempotentné. Token len z prostredia (repo je verejné, CLAUDE.md §4).
 */
const MGMT = 'https://api.supabase.com/v1/projects/vxqvpgzwefcehugmhaft/database/query';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!TOKEN) {
  console.error('Chýba SUPABASE_ACCESS_TOKEN');
  process.exit(1);
}

const SQL = String.raw`
-- ── 1. blokovanie používateľom ──────────────────────────────────────
create table if not exists offerra.user_block (
  blocker_id uuid not null references offerra.profile(id) on delete cascade,
  blocked_id uuid not null references offerra.profile(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_block_not_self check (blocker_id <> blocked_id)
);
alter table offerra.user_block enable row level security;
grant select, insert, delete on offerra.user_block to authenticated;

drop policy if exists user_block_select_own on offerra.user_block;
create policy user_block_select_own on offerra.user_block for select to authenticated
  using (blocker_id = auth.uid());
drop policy if exists user_block_insert_own on offerra.user_block;
create policy user_block_insert_own on offerra.user_block for insert to authenticated
  with check (blocker_id = auth.uid());
drop policy if exists user_block_delete_own on offerra.user_block;
create policy user_block_delete_own on offerra.user_block for delete to authenticated
  using (blocker_id = auth.uid());

-- SECURITY DEFINER: zablokovaný nesmie vidieť cudzie riadky user_block,
-- ale pri zápise sa musí dať overiť, či ho adresát zablokoval.
create or replace function offerra.has_blocked(p_blocker uuid, p_blocked uuid)
returns boolean language sql stable security definer
set search_path = offerra, public, pg_temp as $$
  select p_blocker is not null and p_blocked is not null and exists (
    select 1 from offerra.user_block b
     where b.blocker_id = p_blocker and b.blocked_id = p_blocked);
$$;

create or replace function offerra.property_owner_blocked_me(p_property uuid)
returns boolean language sql stable security definer
set search_path = offerra, public, pg_temp as $$
  select exists (
    select 1 from offerra.property p join offerra.user_block b
      on b.blocker_id = p.owner_id and b.blocked_id = auth.uid()
     where p.id = p_property);
$$;

create or replace function offerra.request_owner_blocked_me(p_request uuid)
returns boolean language sql stable security definer
set search_path = offerra, public, pg_temp as $$
  select exists (
    select 1 from offerra.buyer_request r join offerra.user_block b
      on b.blocker_id = r.user_id and b.blocked_id = auth.uid()
     where r.id = p_request);
$$;

-- RESTRICTIVE = AND so všetkými doterajšími permisívnymi politikami.
drop policy if exists block_hide_property on offerra.property;
create policy block_hide_property on offerra.property as restrictive for select to public
  using (not offerra.has_blocked(auth.uid(), owner_id));
drop policy if exists block_hide_request on offerra.buyer_request;
create policy block_hide_request on offerra.buyer_request as restrictive for select to public
  using (not offerra.has_blocked(auth.uid(), user_id));
drop policy if exists block_hide_message on offerra.message;
create policy block_hide_message on offerra.message as restrictive for select to public
  using (not offerra.has_blocked(auth.uid(), sender_id));
drop policy if exists block_hide_rating on offerra.rating;
create policy block_hide_rating on offerra.rating as restrictive for select to public
  using (not offerra.has_blocked(auth.uid(), rater_id));

drop policy if exists block_no_offer on offerra.property_offer;
create policy block_no_offer on offerra.property_offer as restrictive for insert to public
  with check (not offerra.property_owner_blocked_me(property_id));
drop policy if exists block_no_viewing on offerra.viewing;
create policy block_no_viewing on offerra.viewing as restrictive for insert to public
  with check (not offerra.property_owner_blocked_me(property_id));
drop policy if exists block_no_outreach on offerra.request_outreach;
create policy block_no_outreach on offerra.request_outreach as restrictive for insert to public
  with check (not offerra.request_owner_blocked_me(request_id));

-- send_message: doplnená len kontrola blokovania (zvyšok bez zmeny).
create or replace function offerra.send_message(p_property_id uuid, p_request_id uuid, p_recipient uuid, p_content text)
 returns offerra.message
 language plpgsql security definer
 set search_path to 'offerra', 'public', 'pg_temp'
as $function$
declare
  v_me      uuid := auth.uid();
  v_reason  text;
  v_owner   uuid;
  v_title   text;
  v_nick    text;
  v_row     offerra.message;
begin
  if v_me is null then
    raise exception 'Na písanie správ musíš byť prihlásený.' using errcode = '42501';
  end if;
  if offerra.is_blocked() then
    raise exception 'Účet je zablokovaný, správy sa z neho posielať nedajú.' using errcode = '42501';
  end if;
  if p_recipient = v_me then
    raise exception 'Sám sebe písať nemôžeš.' using errcode = '22023';
  end if;
  if offerra.has_blocked(p_recipient, v_me) then
    raise exception 'Tento používateľ si neželá dostávať od teba správy.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_content, ''))) = 0 then
    raise exception 'Prázdnu správu poslať nejde.' using errcode = '22023';
  end if;

  v_reason := offerra.contact_in_text(p_content);
  if v_reason is not null then
    raise exception
      'Správa vyzerá, že obsahuje %. Zdieľanie kontaktných údajov v správach nie je povolené — kontakt sa odkryje automaticky po prijatí ponuky alebo dohodnutí obhliadky.',
      v_reason
      using errcode = 'P0001';
  end if;

  if p_property_id is not null then
    select p.owner_id, p.title into v_owner, v_title
      from offerra.property p where p.id = p_property_id;
    if v_owner is null then
      raise exception 'Inzerát neexistuje.' using errcode = '23503';
    end if;
    if not (v_owner = v_me or v_owner = p_recipient) then
      raise exception 'Písať sa dá len s vlastníkom inzerátu.' using errcode = '42501';
    end if;
  else
    select r.user_id, left(coalesce(r.description, 'dopytu'), 40)
      into v_owner, v_title
      from offerra.buyer_request r where r.id = p_request_id;
    if v_owner is null then
      raise exception 'Dopyt neexistuje.' using errcode = '23503';
    end if;
    if not (v_owner = v_me or v_owner = p_recipient) then
      raise exception 'Písať sa dá len so zadávateľom dopytu.' using errcode = '42501';
    end if;
  end if;

  insert into offerra.message (property_id, request_id, sender_id, recipient_id, content)
  values (p_property_id, p_request_id, v_me, p_recipient, btrim(p_content))
  returning * into v_row;

  select pr.nickname into v_nick from offerra.profile pr where pr.id = v_me;

  perform offerra.push_notification(
    p_recipient, 'NOVA_SPRAVA',
    'Nová správa',
    coalesce(v_nick, 'Niekto') || ' ti píše k „' || coalesce(v_title, 'inzerátu') || '".',
    p_property_id, null, p_request_id);

  return v_row;
end;
$function$;

-- Zoznam mnou zablokovaných aj s prezývkou (pre Nastavenia).
create or replace function offerra.my_blocked_users()
returns table(blocked_id uuid, nickname text, created_at timestamptz)
language sql stable security definer
set search_path = offerra, public, pg_temp as $$
  select b.blocked_id, p.nickname, b.created_at
    from offerra.user_block b join offerra.profile p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;
grant execute on function offerra.my_blocked_users() to authenticated;

-- ── 2. súhlas s podmienkami ─────────────────────────────────────────
alter table offerra.profile add column if not exists terms_accepted_at timestamptz;
-- Stĺpcové oprávnenia ako pri notif_onboarded_at: zapísať áno, čítať LEN
-- cez my_profile() (cudzí čas súhlasu nikoho nezaujíma).
grant insert (terms_accepted_at), update (terms_accepted_at) on offerra.profile to authenticated;

drop function if exists offerra.my_profile();
create function offerra.my_profile()
 returns table(id uuid, nickname text, full_name text, phone text, avatar_url text,
               age_confirmed_at timestamptz, agent_declaration_at timestamptz,
               notif_onboarded_at timestamptz, terms_accepted_at timestamptz)
 language sql stable security definer
 set search_path to 'offerra', 'public'
as $function$
  select p.id, p.nickname, p.full_name, p.phone, p.avatar_url,
         p.age_confirmed_at, p.agent_declaration_at, p.notif_onboarded_at,
         p.terms_accepted_at
  from offerra.profile p where p.id = auth.uid();
$function$;
grant execute on function offerra.my_profile() to authenticated;

-- ── 3. mazanie účtu ─────────────────────────────────────────────────
drop function if exists offerra.delete_my_account();
create function offerra.delete_my_account()
 returns text
 language plpgsql security definer
 set search_path to 'offerra', 'public', 'auth', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Nie si prihlásený.';
  end if;

  -- Väzby NO ACTION, kvôli ktorým by kaskáda z profilu spadla.
  update offerra.property set closed_offer_id = null
   where closed_offer_id in (select o.id from offerra.property_offer o where o.bidder_id = v_uid);
  update offerra.admin_action_log set actor_id = null where actor_id = v_uid;
  update offerra.admin_action_log set target_id = null where target_id = v_uid;
  update offerra.app_config set updated_by = null where updated_by = v_uid;
  -- Nahlásenia NA tohto človeka (cieľ USER) — reporter_id kaskáduje sám.
  delete from offerra.report where target_type = 'USER' and target_id = v_uid;

  -- Kaskáda: inzeráty, fotky (riadky media), ponuky, dopyty, správy,
  -- obhliadky, hodnotenia, notifikácie, blokovania, push tokeny…
  delete from offerra.profile where id = v_uid;

  -- Prihlásenie je zdieľané s MUTARK/Famiglia. Zmaže sa len vtedy, keď
  -- ho nič iné nepoužíva — inak by Offerra zmazala cudzí účet.
  if exists (select 1 from public.profiles where id = v_uid) then
    return 'OFFERRA_ONLY';
  end if;
  begin
    delete from auth.users where id = v_uid;
    return 'FULL';
  exception when foreign_key_violation then
    return 'OFFERRA_ONLY';
  end;
end;
$function$;

grant execute on function offerra.delete_my_account() to authenticated;

-- ── 4. nahlásenie → upozornenie adminom ─────────────────────────────
create or replace function offerra.on_report_insert()
returns trigger language plpgsql security definer
set search_path = offerra, public, pg_temp as $$
declare
  a record;
begin
  for a in select p.id from offerra.profile p where p.role = 'ADMIN' loop
    perform offerra.push_notification(
      a.id, 'SYSTEMOVE', 'Nové nahlásenie',
      'Pribudlo nahlásenie (' || offerra.report_reason_label(new.reason) ||
      '). Vybav ho v Správe do 24 hodín.',
      case when new.target_type = 'PROPERTY' then new.target_id else null end,
      null);
  end loop;
  return new;
end;
$$;
drop trigger if exists report_notify_admins on offerra.report;
create trigger report_notify_admins after insert on offerra.report
  for each row execute function offerra.on_report_insert();

notify pgrst, 'reload schema';
`;

const r = await fetch(MGMT, {
  method: 'POST',
  headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: SQL }),
});
console.log('HTTP', r.status);
console.log(await r.text());
if (!r.ok) process.exit(1);
