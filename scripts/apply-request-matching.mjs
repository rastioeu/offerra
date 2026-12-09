/**
 * Párovanie dopytov s novými inzerátmi (Rastio, 9.12.2026 — „prázdne
 * stavy ako vstupná brána + párovanie dopytov", časť B a C3).
 *
 * 1. `request_matches_property(r, p)` — JEDINÉ miesto, kde je pravidlo
 *    zhody. Používa ho trigger aj počítadlo zhôd v appke (B5), aby sa
 *    nikdy nerozišli. Mierne tolerantné (B1): izby o 1 menej, cena +10 %
 *    nad strop / −10 % pod spodok, výmera −10 %. Inzerát BEZ ceny sa
 *    cenou nevylúči (pointa Offerry). Seed sa nepáruje NIKDY (C3).
 * 2. Typ notifikácie `ZHODA_DOPYTU` — samostatne vypínateľný (B3).
 * 3. `request_match` — evidencia, komu už čo odišlo. Max 3 jednotlivé
 *    notifikácie denne (Europe/Bratislava); zvyšok čaká a o 20:00 odíde
 *    JEDNA súhrnná (B4, pg_cron `offerra-match-digest`).
 * 4. `profile.lang` — jazyk appky (sk/en/de), aby notifikácia prišla
 *    v jazyku, ktorý má človek nastavený (B2). Zapisuje ho appka.
 * 5. Seed inzeráty nespúšťajú ani staré notifikácie (`NOVA_ZHODA` za
 *    uložené hľadanie, `NOVY_DOPYT_ZODPOVEDA_INZERATU`) — C3.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_… node scripts/apply-request-matching.mjs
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
-- ── jazyk používateľa ───────────────────────────────────────────────
alter table offerra.profile add column if not exists lang text;
alter table offerra.profile drop constraint if exists profile_lang_check;
alter table offerra.profile add constraint profile_lang_check
  check (lang is null or lang in ('sk','en','de'));
-- Appka jazyk len ZAPISUJE; čítať ho nepotrebuje nikto okrem DB triggerov.
grant insert (lang), update (lang) on offerra.profile to authenticated;

-- ── nový typ notifikácie ────────────────────────────────────────────
alter table offerra.notification drop constraint if exists notification_type_check;
alter table offerra.notification add constraint notification_type_check check (type = any (array[
  'NOVA_PONUKA','PONUKA_AKCEPTOVANA','PONUKA_ZAMIETNUTA','PONUKA_EXPIROVANA',
  'NOVY_DOPYT_ZODPOVEDA_INZERATU','OSLOVENIE_DOPYTU','NOVA_ZHODA','ZHODA_DOPYTU',
  'ZIADOST_O_OBHLIADKU','OBHLIADKA_POTVRDENA','OBHLIADKA_ZAMIETNUTA','NOVA_SPRAVA','SYSTEMOVE']));
alter table offerra.notification_preference drop constraint if exists notification_preference_type_check;
alter table offerra.notification_preference add constraint notification_preference_type_check check (type = any (array[
  'NOVA_PONUKA','PONUKA_AKCEPTOVANA','PONUKA_ZAMIETNUTA','PONUKA_EXPIROVANA',
  'NOVY_DOPYT_ZODPOVEDA_INZERATU','OSLOVENIE_DOPYTU','NOVA_ZHODA','ZHODA_DOPYTU',
  'ZIADOST_O_OBHLIADKU','OBHLIADKA_POTVRDENA','OBHLIADKA_ZAMIETNUTA','NOVA_SPRAVA','SYSTEMOVE']));

-- ── pravidlo zhody ──────────────────────────────────────────────────
create or replace function offerra.request_matches_property(r offerra.buyer_request, p offerra.property)
returns boolean language sql stable
set search_path = offerra, public, pg_temp as $$
  select
        p.status = 'ACTIVE' and r.status = 'ACTIVE'
    and not coalesce(p.is_seed, false) and not coalesce(r.is_seed, false)
    and p.owner_id <> r.user_id
    and p.transaction_type = r.transaction_type
    and (r.property_type is null or p.property_type = r.property_type)
    -- lokalita: mesto má prednosť; bez mesta stačí kraj; bez oboch celé SK
    and (r.city is null or offerra.norm(p.city) = offerra.norm(r.city))
    and (r.city is not null or r.region is null or p.region = r.region)
    and (r.rooms_min is null or p.rooms is null or p.rooms >= r.rooms_min - 1)
    and (r.area_min  is null or p.area_m2 is null or p.area_m2 >= r.area_min * 0.9)
    and (r.budget_max is null or p.asking_price_hint is null or p.asking_price_hint <= r.budget_max * 1.1)
    and (r.budget_min is null or p.asking_price_hint is null or p.asking_price_hint >= r.budget_min * 0.9);
$$;

-- ── evidencia zhôd ──────────────────────────────────────────────────
create table if not exists offerra.request_match (
  request_id  uuid not null references offerra.buyer_request(id) on delete cascade,
  property_id uuid not null references offerra.property(id) on delete cascade,
  user_id     uuid not null references offerra.profile(id) on delete cascade,
  created_at  timestamptz not null default now(),
  -- IHNED = šla jednotlivá notifikácia, SUHRN = zbalená do súhrnu,
  -- CAKA = čaká na večerný súhrn, VYPNUTE = typ má človek vypnutý
  delivery    text not null default 'CAKA'
              check (delivery in ('IHNED','SUHRN','CAKA','VYPNUTE')),
  primary key (request_id, property_id)
);
create index if not exists request_match_user_day on offerra.request_match (user_id, created_at);
alter table offerra.request_match enable row level security;
grant select on offerra.request_match to authenticated;
drop policy if exists request_match_select_own on offerra.request_match;
create policy request_match_select_own on offerra.request_match for select to authenticated
  using (user_id = auth.uid());

-- ── texty notifikácie (B2) ──────────────────────────────────────────
create or replace function offerra.match_type_label(p_type text, p_lang text)
returns text language sql immutable as $$
  select case coalesce(p_lang,'sk')
    when 'en' then case p_type when 'APARTMENT' then 'Apartment' when 'HOUSE' then 'House'
      when 'LAND' then 'Plot' when 'COMMERCIAL' then 'Commercial space' else 'Property' end
    when 'de' then case p_type when 'APARTMENT' then 'Wohnung' when 'HOUSE' then 'Haus'
      when 'LAND' then 'Grundstück' when 'COMMERCIAL' then 'Gewerbefläche' else 'Immobilie' end
    else case p_type when 'APARTMENT' then 'Byt' when 'HOUSE' then 'Dom'
      when 'LAND' then 'Pozemok' when 'COMMERCIAL' then 'Komerčný priestor' else 'Nehnuteľnosť' end
  end;
$$;

create or replace function offerra.match_price_label(p_price numeric, p_tx text, p_lang text)
returns text language sql immutable as $$
  select case
    when p_price is null then case coalesce(p_lang,'sk')
      when 'en' then 'no asking price' when 'de' then 'ohne Preisangabe' else 'bez uvedenej ceny' end
    else replace(to_char(round(p_price), 'FM999G999G999'), ',', ' ') || ' €' ||
         case when p_tx = 'RENT' then case coalesce(p_lang,'sk')
           when 'en' then '/month' when 'de' then '/Monat' else '/mes.' end else '' end
  end;
$$;

-- ── jedna zhoda → notifikácia alebo čakanie na súhrn ────────────────
create or replace function offerra.notify_request_matches(p offerra.property)
returns integer language plpgsql security definer
set search_path = offerra, public, pg_temp as $$
declare
  u        record;
  v_today  timestamptz := (date_trunc('day', now() at time zone 'Europe/Bratislava')) at time zone 'Europe/Bratislava';
  v_sent   integer;
  v_lang   text;
  v_title  text;
  v_body   text;
  v_n      integer := 0;
begin
  if p.status <> 'ACTIVE' or coalesce(p.is_seed, false) then return 0; end if;

  -- všetky zodpovedajúce dopyty; blokovanie v oboch smeroch vylučuje
  insert into offerra.request_match (request_id, property_id, user_id)
  select r.id, p.id, r.user_id
    from offerra.buyer_request r
   where offerra.request_matches_property(r, p)
     and not offerra.has_blocked(r.user_id, p.owner_id)
     and not offerra.has_blocked(p.owner_id, r.user_id)
  on conflict do nothing;

  -- jeden človek = jedna notifikácia na inzerát, aj keď sedí na viac dopytov
  for u in
    select m.user_id, min(m.request_id::text)::uuid as request_id
      from offerra.request_match m
     where m.property_id = p.id and m.delivery = 'CAKA'
     group by m.user_id
  loop
    if not offerra.should_notify(u.user_id, 'ZHODA_DOPYTU') then
      update offerra.request_match set delivery = 'VYPNUTE'
       where property_id = p.id and user_id = u.user_id and delivery = 'CAKA';
      continue;
    end if;

    select count(distinct m.property_id) into v_sent
      from offerra.request_match m
     where m.user_id = u.user_id and m.delivery = 'IHNED' and m.created_at >= v_today;

    if v_sent >= 3 then
      continue;  -- ostáva CAKA → večerný súhrn
    end if;

    select pr.lang into v_lang from offerra.profile pr where pr.id = u.user_id;
    v_title := case coalesce(v_lang,'sk')
      when 'en' then 'New listing matching your request'
      when 'de' then 'Neues Inserat passend zu deiner Suchanfrage'
      else 'Pribudol inzerát podľa tvojho dopytu' end;
    v_body := offerra.match_type_label(p.property_type, v_lang) ||
      case coalesce(v_lang,'sk') when 'en' then ' in ' else ' v ' end ||
      coalesce(p.city, p.region, '?') || ', ' ||
      offerra.match_price_label(p.asking_price_hint, p.transaction_type, v_lang) ||
      case coalesce(v_lang,'sk')
        when 'en' then ' – take a look while it''s fresh.'
        when 'de' then ' – schau es dir an, solange es frisch ist.'
        else ' – pozri sa, kým je čerstvý.' end;

    perform offerra.push_notification(u.user_id, 'ZHODA_DOPYTU', v_title, v_body, p.id, null, null);
    update offerra.request_match set delivery = 'IHNED'
     where property_id = p.id and user_id = u.user_id and delivery = 'CAKA';
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function offerra.on_property_published_match()
returns trigger language plpgsql security definer
set search_path = offerra, public, pg_temp as $$
begin
  if new.status <> 'ACTIVE' or coalesce(new.is_seed, false) then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'ACTIVE' then return new; end if;
  perform offerra.notify_request_matches(new);
  return new;
end;
$$;
drop trigger if exists property_request_match on offerra.property;
create trigger property_request_match after insert or update of status on offerra.property
  for each row execute function offerra.on_property_published_match();

-- ── večerný súhrn (B4) ──────────────────────────────────────────────
create or replace function offerra.send_match_digest()
returns integer language plpgsql security definer
set search_path = offerra, public, pg_temp as $$
declare
  u      record;
  v_lang text;
  v_n    integer := 0;
begin
  for u in
    select m.user_id, count(distinct m.property_id)::int as cnt,
           case when count(distinct m.request_id) = 1 then min(m.request_id::text)::uuid end as request_id
      from offerra.request_match m
      join offerra.property p on p.id = m.property_id and p.status = 'ACTIVE'
     where m.delivery = 'CAKA'
     group by m.user_id
  loop
    select pr.lang into v_lang from offerra.profile pr where pr.id = u.user_id;
    if offerra.should_notify(u.user_id, 'ZHODA_DOPYTU') then
      perform offerra.push_notification(
        u.user_id, 'ZHODA_DOPYTU',
        case coalesce(v_lang,'sk') when 'en' then 'New listings matching your requests'
          when 'de' then 'Neue Inserate passend zu deinen Suchanfragen'
          else 'Nové inzeráty podľa tvojich dopytov' end,
        case coalesce(v_lang,'sk')
          when 'en' then u.cnt || ' more listings matching your requests were added today.'
          when 'de' then 'Heute kamen ' || u.cnt || ' weitere Inserate passend zu deinen Suchanfragen hinzu.'
          else 'Pribudlo ' || u.cnt || ' ' ||
               case when u.cnt = 1 then 'inzerát' when u.cnt < 5 then 'inzeráty' else 'inzerátov' end ||
               ' podľa tvojich dopytov.' end,
        null, null, u.request_id);
      update offerra.request_match set delivery = 'SUHRN'
       where user_id = u.user_id and delivery = 'CAKA';
      v_n := v_n + 1;
    else
      update offerra.request_match set delivery = 'VYPNUTE'
       where user_id = u.user_id and delivery = 'CAKA';
    end if;
  end loop;
  -- čakajúce zhody na inzeráty, ktoré medzitým zmizli, už nikoho nezaujímajú
  update offerra.request_match set delivery = 'VYPNUTE' where delivery = 'CAKA';
  return v_n;
end;
$$;

do $$ begin
  perform cron.unschedule('offerra-match-digest')
   where exists (select 1 from cron.job where jobname = 'offerra-match-digest');
end $$;
-- 19:00 UTC = 20:00 SEČ / 21:00 SELČ
select cron.schedule('offerra-match-digest', '0 19 * * *', 'select offerra.send_match_digest();');

-- ── B5: zhody k môjmu dopytu (živé, rovnaké pravidlo) ───────────────
create or replace function offerra.my_request_match_counts()
returns table(request_id uuid, matches integer)
language sql stable security definer
set search_path = offerra, public, pg_temp as $$
  select r.id, (select count(*)::int from offerra.property p
                 where offerra.request_matches_property(r, p)
                   and not offerra.has_blocked(auth.uid(), p.owner_id))
    from offerra.buyer_request r
   where r.user_id = auth.uid();
$$;
grant execute on function offerra.my_request_match_counts() to authenticated;

create or replace function offerra.request_match_ids(p_request uuid)
returns setof uuid
language sql stable security definer
set search_path = offerra, public, pg_temp as $$
  select p.id
    from offerra.buyer_request r, offerra.property p
   where r.id = p_request and r.user_id = auth.uid()
     and offerra.request_matches_property(r, p)
     and not offerra.has_blocked(auth.uid(), p.owner_id)
   order by p.created_at desc;
$$;
grant execute on function offerra.request_match_ids(uuid) to authenticated;

-- ── C3: seed nespúšťa ani staré notifikácie ─────────────────────────
create or replace function offerra.notify_saved_search_match()
 returns trigger language plpgsql security definer
 set search_path to 'offerra', 'pg_temp'
as $function$
declare r record;
begin
  if new.status <> 'ACTIVE' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'ACTIVE' then return new; end if;
  -- Ukážkový inzerát nikoho neupozorňuje (Rastio, 9.12.2026, C3).
  if coalesce(new.is_seed, false) then return new; end if;

  for r in
    select s.user_id, s.name
    from offerra.saved_search s
    where s.user_id <> new.owner_id
      and (s.filter->>'transaction'  is null or s.filter->>'transaction'  = new.transaction_type)
      and (s.filter->>'propertyType' is null or s.filter->>'propertyType' = new.property_type)
      and (s.filter->>'city'         is null or s.filter->>'city'         = new.city)
      and (s.filter->>'roomsMin' is null or (new.rooms   is not null and new.rooms   >= (s.filter->>'roomsMin')::numeric))
      and (s.filter->>'areaMin'  is null or (new.area_m2 is not null and new.area_m2 >= (s.filter->>'areaMin')::numeric))
      and (s.filter->>'priceMax' is null or new.asking_price_hint is null or new.asking_price_hint <= (s.filter->>'priceMax')::numeric)
      and (s.filter->>'priceMin' is null or new.asking_price_hint is null or new.asking_price_hint >= (s.filter->>'priceMin')::numeric)
  loop
    perform offerra.push_notification(
      r.user_id, 'NOVA_ZHODA',
      'Nový inzerát podľa tvojho hľadania',
      'Pribudlo „' || coalesce(new.title, 'niečo nové') || '" v hľadaní „' || r.name || '".',
      new.id, null);
  end loop;
  return new;
end;
$function$;

create or replace function offerra.on_request_insert()
 returns trigger language plpgsql security definer
 set search_path to 'offerra', 'public', 'pg_temp'
as $function$
declare
  r record;
begin
  if new.status <> 'ACTIVE' then return new; end if;
  -- Ukážkový dopyt ani ukážkový inzerát nikoho neupozorňuje (C3).
  if coalesce(new.is_seed, false) then return new; end if;

  for r in
    select distinct p.owner_id, p.id, p.title
    from offerra.property p
    where p.status = 'ACTIVE'
      and not coalesce(p.is_seed, false)
      and p.owner_id <> new.user_id
      and p.transaction_type = new.transaction_type
      and (new.city is null or p.city = new.city)
      and (new.property_type is null or p.property_type = new.property_type)
      and (new.budget_max is null or p.asking_price_hint is null
           or p.asking_price_hint <= new.budget_max)
  loop
    perform offerra.push_notification(
      r.owner_id, 'NOVY_DOPYT_ZODPOVEDA_INZERATU',
      'Niekto hľadá to, čo ponúkaš',
      'Nový dopyt sedí na tvoj inzerát „' || coalesce(r.title, '') || '".',
      r.id, null);
  end loop;
  return new;
end;
$function$;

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
