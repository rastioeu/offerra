/**
 * Prázdny katalóg → dopyt s PREDVYPLNENÝMI parametrami z filtra
 * (Rastio, 9.12.2026, A3: „Človek nesmie nič prepisovať znova").
 *
 * Filter katalógu a formulár dopytu sú dve rôzne obrazovky; medzi nimi
 * ide predvyplnenie ako JEDEN reťazcový parameter route (`prefill`).
 * Route parametre prichádzajú ako text a dajú sa podvrhnúť odkazom —
 * preto `decodeDemandPrefill` NIČ nepredpokladá a všetko nečakané zahodí.
 *
 * Čisté funkcie bez React Native — overuje ich
 * `npx --yes tsx scripts/check-demand-prefill.ts`.
 */
import type { CatalogFilter } from './search';

type Tx = 'SALE' | 'RENT';
type PType = 'APARTMENT' | 'HOUSE' | 'LAND' | 'COMMERCIAL' | 'OTHER';

export type DemandPrefill = {
  transaction: Tx | null;
  propertyType: PType | null;
  city: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  roomsMin: number | null;
  areaMin: number | null;
  /** Voľný text z hľadania, ktorý sa nerozložil na polia. */
  text: string | null;
};

const TX: readonly Tx[] = ['SALE', 'RENT'];
const PT: readonly PType[] = ['APARTMENT', 'HOUSE', 'LAND', 'COMMERCIAL', 'OTHER'];

export function filterToDemandPrefill(f: CatalogFilter): DemandPrefill {
  return {
    transaction: f.transaction,
    propertyType: f.propertyType,
    city: f.city,
    budgetMin: f.priceMin,
    budgetMax: f.priceMax,
    roomsMin: f.roomsMin,
    areaMin: f.areaMin,
    text: f.text?.trim() || null,
  };
}

/** Je vo filtri vôbec niečo, čo sa dá do dopytu preniesť? */
export function hasPrefill(p: DemandPrefill): boolean {
  return Object.values(p).some((v) => v != null);
}

export function encodeDemandPrefill(p: DemandPrefill): string {
  return JSON.stringify(p);
}

function posNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}
function shortText(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null;
}

export function decodeDemandPrefill(raw: unknown): DemandPrefill | null {
  if (typeof raw !== 'string' || raw === '') return null;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    // Pokazený odkaz nie je chyba používateľa — formulár sa otvorí
    // prázdny, presne ako bez predvyplnenia. Zaloguje sa, nie je tichý.
    console.log('[DOPYT] Predvyplnenie sa nedalo prečítať, formulár ide prázdny.');
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const d = o as Record<string, unknown>;
  const p: DemandPrefill = {
    transaction: TX.includes(d.transaction as Tx) ? (d.transaction as Tx) : null,
    propertyType: PT.includes(d.propertyType as PType) ? (d.propertyType as PType) : null,
    city: shortText(d.city, 80),
    budgetMin: posNum(d.budgetMin),
    budgetMax: posNum(d.budgetMax),
    roomsMin: posNum(d.roomsMin),
    areaMin: posNum(d.areaMin),
    text: shortText(d.text, 200),
  };
  return hasPrefill(p) ? p : null;
}

/** Číslo do textového poľa formulára — bez medzier, aby ho `num()` prečítal. */
export function numField(v: number | null): string {
  return v == null ? '' : String(v);
}

/**
 * Popis dopytu je v DB povinný. Keby ho človek musel písať, porušilo by
 * to „nič neprepisovať" — preto ho poskladáme z toho, čo už povedal.
 * Je to NÁVRH v bežnom poli: dá sa zmeniť alebo zmazať.
 */
export function suggestedDescription(
  p: DemandPrefill,
  labels: { demand: Record<Tx, string>; type: Record<PType, string>; anyType: string; upTo: (amount: string) => string; fromRooms: (n: number) => string },
  formatMoney: (n: number) => string
): string {
  const parts = [
    labels.demand[p.transaction ?? 'SALE'],
    // Bez .toLowerCase(): nemecké podstatné mená sa píšu veľkým.
    p.propertyType ? labels.type[p.propertyType] : labels.anyType,
    // Mesto bez predložky: „v Bratislava" by bolo zle a skloňovať
    // názvy obcí spoľahlivo nevieme.
    p.city,
    p.roomsMin != null ? labels.fromRooms(p.roomsMin) : null,
    p.budgetMax != null ? labels.upTo(formatMoney(p.budgetMax)) : null,
  ].filter(Boolean);
  const head = parts.join(' · ');
  return p.text ? `${head}. ${p.text}` : `${head}.`;
}
