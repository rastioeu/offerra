/**
 * Načítanie inzerátov. Tri hooky, lebo tri rôzne otázky:
 *  - `useProperties`      — verejný katalóg (RLS pustí len ACTIVE)
 *  - `useProperty`        — detail jedného
 *  - `useMyProperties`    — moje vrátane DRAFT (RLS pustí vlastníkovi)
 *
 * ŽIADNY TICHÝ CATCH: každá chyba sa vracia volajúcemu ako `error` a
 * obrazovka ju MUSÍ zobraziť. „Nestane sa nič" je zakázaná reakcia.
 */
import { useCallback, useEffect, useState } from 'react';

import { stemQuery, type CatalogFilter } from '@/lib/search';
import { db, sortProperties, type CatalogSort, type Media, type Property, type PropertyWithMedia } from '@/lib/property';
import { isOfferExpired } from '@/lib/offer-validity';
import { errorText } from '@/lib/errors';
import type { PgBinding } from '@/lib/realtime';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';

/**
 * Odbery detailu inzerátu ako DÁTA, nie ako reťaz volaní — presne to je
 * dôvod, prečo sa `.on()` po `.subscribe()` už nedá napísať (§CLAUDE.md 11).
 */
const PROPERTY_DETAIL_BINDINGS = (id: string | undefined): PgBinding[] =>
  id ? [{ event: 'UPDATE', schema: 'offerra', table: 'property', filter: `id=eq.${id}` }] : [];

/** Fotky sa doťahujú jedným dotazom pre celý zoznam, nie N+1 na kartu. */
async function attachMedia(rows: Property[]): Promise<PropertyWithMedia[]> {
  if (rows.length === 0) return [];
  const { data, error } = await db()
    .from('media')
    .select('*')
    .in('property_id', rows.map((r) => r.id))
    .order('sort_order', { ascending: true });
  if (error) throw error;

  const byProperty = new Map<string, Media[]>();
  for (const m of (data ?? []) as Media[]) {
    const list = byProperty.get(m.property_id);
    if (list) list.push(m);
    else byProperty.set(m.property_id, [m]);
  }
  return rows.map((r) => ({ ...r, media: byProperty.get(r.id) ?? [] }));
}

/**
 * Súhrn ponúk pre karty v katalógu — najvyššia ŽIVÁ ponuka a ich počet.
 * Jeden dotaz na celú stránku, nie jeden na kartu.
 */
async function attachOfferStats(rows: PropertyWithMedia[]): Promise<PropertyWithMedia[]> {
  if (rows.length === 0) return rows;
  const { data, error } = await db()
    .from('property_offer')
    .select('property_id, amount, status, valid_until')
    .in('property_id', rows.map((r) => r.id));
  if (error) throw error;

  // ŽIVÁ ponuka = tá, ktorá ešte stojí. Stiahnutá ani odmietnutá sa
  // nepočíta — inak by karta hlásila „2 ponuky" pri inzeráte, kde obe
  // dávno padli. Rovnaká definícia ako v detaile (`price-display`).
  //
  // Platnosť sa počíta ŽIVO (`isOfferExpired`), nie len z `status`: cron
  // `offerra.expire_offers()` beží každých 5 minút, takže PENDING ponuka
  // s prešlou platnosťou by bez toho ešte chvíľu vyhrávala v katalógu ako
  // najvyššia, hoci ju už nikto nemôže prijať.
  const best = new Map<
    string,
    { top: number | null; topValidUntil: string | null; count: number; pending: number; nearestValidUntil: string | null }
  >();
  for (const o of (data ?? []) as { property_id: string; amount: number; status: string; valid_until: string | null }[]) {
    if (o.status !== 'PENDING' && o.status !== 'ACCEPTED') continue;
    if (o.status === 'PENDING' && isOfferExpired(o.status, o.valid_until)) continue;
    const cur = best.get(o.property_id) ?? { top: null, topValidUntil: null, count: 0, pending: 0, nearestValidUntil: null };
    cur.count += 1;
    // ČAKAJÚCE sa počítajú zvlášť: v „Moje inzeráty" sa podľa nich riadok
    // zvýrazní. Prijatá ponuka už nič nečaká, tá zvýraznenie nezaslúži.
    if (o.status === 'PENDING') {
      cur.pending += 1;
      // Najbližšie vypršiavajúca ČAKAJÚCA ponuka — ISO 8601 sa dá
      // porovnávať priamo ako reťazec, netreba `Date`.
      if (o.valid_until && (cur.nearestValidUntil == null || o.valid_until < cur.nearestValidUntil)) {
        cur.nearestValidUntil = o.valid_until;
      }
    }
    if (cur.top == null || o.amount > cur.top) {
      cur.top = o.amount;
      cur.topValidUntil = o.valid_until;
    }
    best.set(o.property_id, cur);
  }
  return rows.map((r) => ({
    ...r,
    top_offer: best.get(r.id)?.top ?? null,
    top_offer_valid_until: best.get(r.id)?.topValidUntil ?? null,
    pending_count: best.get(r.id)?.pending ?? 0,
    offer_count: best.get(r.id)?.count ?? 0,
    nearest_offer_valid_until: best.get(r.id)?.nearestValidUntil ?? null,
  }));
}

export function useProperties(filter?: CatalogFilter, sort: CatalogSort = 'NEWEST') {
  const [items, setItems] = useState<PropertyWithMedia[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // Filter je objekt — bez tohto by sa `reload` menil pri každom rendere.
  const key = JSON.stringify(filter ?? null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const f = (JSON.parse(key) ?? null) as CatalogFilter | null;
      let q = db().from('property').select('*').eq('status', 'ACTIVE');

      if (f?.transaction) q = q.eq('transaction_type', f.transaction);
      if (f?.propertyType) q = q.eq('property_type', f.propertyType);
      if (f?.city) q = q.eq('city', f.city);
      if (f?.roomsMin != null) q = q.gte('rooms', f.roomsMin);
      if (f?.areaMin != null) q = q.gte('area_m2', f.areaMin);
      // Inzerát BEZ ceny sa cenovým filtrom nesmie stratiť — je to celá
      // pointa Offerry, že cena je nepovinná. Preto `or` s `is null`.
      if (f?.priceMax != null) q = q.or(`asking_price_hint.lte.${f.priceMax},asking_price_hint.is.null`);
      if (f?.priceMin != null) q = q.or(`asking_price_hint.gte.${f.priceMin},asking_price_hint.is.null`);
      if (f?.text) {
        // JEDEN normalizovaný stĺpec namiesto troch `or` vetiev: hľadá
        // bez diakritiky a využije trigramový index.
        //
        // Každé slovo sa hľadá ZVLÁŠŤ a musia sedieť všetky. Predtým išla
        // do dotazu celá fráza ako jeden podreťazec, takže „byt Nitra"
        // nenašlo nič — v texte tie dve slová vedľa seba nestoja.
        //
        // Slová idú cez `stemSk`: „Banskej" → „bansk", čo v „banska
        // bystrica" JE. Bez toho skloňovaný tvar nenašiel nič
        // (Rastio, 9.8.2026).
        for (const w of stemQuery(f.text.replace(/[%,()]/g, ' ')).split(' ')) {
          if (w) q = q.like('search_norm', `%${w}%`);
        }
      }

      // Server radí od najnovšieho — to je predvolené poradie katalógu.
      // „Čoskoro končí" sa dorovná v `sortProperties`, lebo SQL by dalo
      // hore inzeráty, ktorým termín DÁVNO vypršal (viď komentár tam).
      // Obľúbené: id-čka sa najprv vytiahnu a dotaz sa nimi obmedzí.
      // Robí sa to TU a nie filtrovaním výsledku, aby limit 200 platil
      // na obľúbené, nie na celý katalóg — inak by sa obľúbený inzerát
      // na 300. mieste stratil.
      if (f?.onlyFavorites) {
        const { data: favs, error: fe } = await db().from('favorite').select('property_id');
        if (fe) throw fe;
        const ids = (favs ?? []).map((x) => (x as { property_id: string }).property_id);
        if (ids.length === 0) {
          setItems([]);
          return;
        }
        q = q.in('id', ids);
      }

      const { data, error: e } = await q.order('created_at', { ascending: false }).limit(200);
      if (e) throw e;
      const rows = await attachOfferStats(await attachMedia((data ?? []) as Property[]));
      setItems(sortProperties(rows, sort));
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[KATALÓG] Načítanie zlyhalo: ${m}`);
      setError(m);
      setItems([]);
    }
  }, [key, sort]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, error, reload };
}

export function useProperty(id: string | undefined) {
  const [item, setItem] = useState<PropertyWithMedia | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      // Prezývka vlastníka sa doťahuje spolu s inzerátom — na detaile má byť
      // vidieť, kto inzeruje (Rastio, 8.8.2026). `nickname` je verejný;
      // meno a telefón stĺpcový grant nepustí a ani sa tu nepýtame.
      const { data, error: e } = await db()
        .from('property')
        .select('*, owner:owner_id(nickname, avatar_url)')
        .eq('id', id)
        .maybeSingle();
      if (e) throw e;
      if (!data) {
        setItem(null);
        return;
      }
      const [withMedia] = await attachMedia([data as Property]);
      setItem(withMedia);
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[DETAIL] Načítanie zlyhalo: ${m}`);
      setError(m);
      setItem(null);
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Stav inzerátu sa môže zmeniť (napr. admin ho skryje po nahlásení) kým
  // je táto obrazovka otvorená — bez tohto by appka ukazovala neplatný stav
  // ešte niekoľko minút a klik na akciu (napr. „Chcem obhliadku") by narazil
  // na nezrozumiteľnú RLS chybu namiesto jasnej správy (Rastio, 13.8.2026).
  // Kanál je len doplnok — `useRefreshOnFocus` na obrazovke je druhá poistka.
  //
  // PADALO TU (Rastio, 17.8.2026): `useProperty(id)` je na ŠTYROCH
  // obrazovkách (detail, editor, ponuka, ponuky) a expo-router necháva
  // predchádzajúcu obrazovku namontovanú. Klik na „Upraviť" na detaile teda
  // otvoril editor s TÝM ISTÝM `id` → `supabase.channel('property-X')`
  // vrátilo ten už pripojený kanál detailu → `.on()` naň → pád. Odteraz to
  // rieši zdieľaný register (§CLAUDE.md 11), ručný kanál tu už nie je.
  useRealtimeChannel({
    topic: id ? `property-${id}` : null,
    label: '[DETAIL]',
    bindings: PROPERTY_DETAIL_BINDINGS(id),
    onChange: () => {
      console.log('[DETAIL] Zmena inzerátu — obnovujem');
      void reload();
    },
    onStatus: (status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.log(`[DETAIL] Kanál sa neotvoril: ${status} — ostáva obnova pri návrate na obrazovku`);
      }
    },
  });

  return { item, error, reload };
}

export function useMyProperties(userId: string | undefined) {
  const [items, setItems] = useState<PropertyWithMedia[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) {
      setItems([]);
      return;
    }
    setError(null);
    try {
      const { data, error: e } = await db()
        .from('property')
        .select('*')
        .eq('owner_id', userId)
        .order('updated_at', { ascending: false });
      if (e) throw e;
      // Ponuky sa doťahujú aj pre MOJE inzeráty — vlastník musí v profile
      // vidieť, či jeho inzerát niekoho zaujal, nielen že existuje.
      setItems(await attachOfferStats(await attachMedia((data ?? []) as Property[])));
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[MOJE] Načítanie zlyhalo: ${m}`);
      setError(m);
      setItems([]);
    }
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, error, reload };
}

/**
 * Zhody k MOJIM dopytom (Rastio, 9.12.2026, B5) — počet na dopyt.
 *
 * Počíta ich server tým istým pravidlom, podľa ktorého chodia notifikácie
 * (`offerra.request_matches_property`), takže číslo v appke a upozornenia
 * sa nikdy nerozídu. Seed inzeráty sa nerátajú (C3).
 */
export function useMyRequestMatchCounts(userId: string | undefined) {
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) {
      setCounts(new Map());
      return;
    }
    setError(null);
    const { data, error: e } = await db().rpc('my_request_match_counts');
    if (e) {
      const m = errorText(e);
      console.log(`[ZHODY] Počty zhôd zlyhali: ${m}`);
      setError(m);
      return;
    }
    setCounts(
      new Map(((data ?? []) as { request_id: string; matches: number }[]).map((r) => [r.request_id, r.matches]))
    );
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { counts, error, reload };
}

/** Zoznam inzerátov, ktoré sedia na môj dopyt (B5). Cudzí dopyt → prázdny. */
export function useRequestMatches(requestId: string | undefined, enabled: boolean) {
  const [items, setItems] = useState<PropertyWithMedia[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!requestId || !enabled) {
      setItems([]);
      return;
    }
    setError(null);
    try {
      const { data: ids, error: e1 } = await db().rpc('request_match_ids', { p_request: requestId });
      if (e1) throw e1;
      const list = (ids ?? []) as string[];
      if (list.length === 0) {
        setItems([]);
        return;
      }
      const { data, error: e2 } = await db().from('property').select('*').in('id', list);
      if (e2) throw e2;
      const rows = await attachOfferStats(await attachMedia((data ?? []) as Property[]));
      // Poradie zo servera (najnovšie hore), nie náhodné poradie `in()`.
      const order = new Map(list.map((id, i) => [id, i]));
      setItems(rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)));
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[ZHODY] Zoznam zhôd zlyhal: ${m}`);
      setError(m);
      setItems([]);
    }
  }, [requestId, enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, error, reload };
}
