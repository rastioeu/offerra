/**
 * Node test pre `src/lib/demand-prefill.ts` (A3 — prázdny filter →
 * predvyplnený dopyt). Spusti: npx --yes tsx scripts/check-demand-prefill.ts
 */
import {
  decodeDemandPrefill,
  encodeDemandPrefill,
  filterToDemandPrefill,
  hasPrefill,
  numField,
  suggestedDescription,
} from '../src/lib/demand-prefill';
import { EMPTY_FILTER } from '../src/lib/search';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL: ${name}${detail !== undefined ? ' ' + JSON.stringify(detail) : ''}`);
  }
}

const filter = {
  ...EMPTY_FILTER,
  transaction: 'RENT' as const,
  propertyType: 'APARTMENT' as const,
  city: 'Banská Bystrica',
  priceMin: 400,
  priceMax: 750,
  roomsMin: 2,
  areaMin: 45,
  text: '  balkón ',
};
const p = filterToDemandPrefill(filter);
check('typ obchodu sa prenesie', p.transaction === 'RENT');
check('typ nehnuteľnosti sa prenesie', p.propertyType === 'APARTMENT');
check('mesto sa prenesie', p.city === 'Banská Bystrica');
check('cenové rozpätie → rozpočet od/do', p.budgetMin === 400 && p.budgetMax === 750);
check('izby a výmera sa prenesú', p.roomsMin === 2 && p.areaMin === 45);
check('voľný text sa oreže', p.text === 'balkón');

const round = decodeDemandPrefill(encodeDemandPrefill(p));
check('zakódovanie → dekódovanie vráti to isté', JSON.stringify(round) === JSON.stringify(p), round);

check('prázdny filter → nič na predvyplnenie', !hasPrefill(filterToDemandPrefill(EMPTY_FILTER)));
check('prázdny filter sa dekóduje ako null', decodeDemandPrefill(encodeDemandPrefill(filterToDemandPrefill(EMPTY_FILTER))) === null);

// Route parameter sa dá podvrhnúť — nič nečakané nesmie prejsť.
check('pokazený JSON → null, nespadne', decodeDemandPrefill('{nie json') === null);
check('ne-reťazec → null', decodeDemandPrefill(['x']) === null && decodeDemandPrefill(undefined) === null);
const evil = decodeDemandPrefill(
  JSON.stringify({ transaction: 'DROP', propertyType: 'CASTLE', city: 'Nitra', budgetMax: -5, roomsMin: 'tri', areaMin: Infinity })
);
check('neznáme hodnoty sa zahodia, platné ostanú', evil?.transaction === null && evil?.propertyType === null && evil?.city === 'Nitra' && evil?.budgetMax === null && evil?.roomsMin === null, evil);
check('dlhé mesto sa skráti', (decodeDemandPrefill(JSON.stringify({ city: 'x'.repeat(500) }))?.city ?? '').length === 80);

check('numField: null → prázdne pole', numField(null) === '');
check('numField: 750 → "750"', numField(750) === '750');

const labels = {
  demand: { SALE: 'Kúpim', RENT: 'Hľadám prenájom' },
  type: { APARTMENT: 'Byt', HOUSE: 'Dom', LAND: 'Pozemok', COMMERCIAL: 'Komerčný priestor', OTHER: 'Iné' },
  anyType: 'akúkoľvek nehnuteľnosť',
  upTo: (a: string) => `do ${a}`,
  fromRooms: (n: number) => `od ${n} izieb`,
};
const desc = suggestedDescription(p, labels, (n) => `${n} €`);
check('popis sa poskladá z filtra', desc === 'Hľadám prenájom · Byt · Banská Bystrica · od 2 izieb · do 750 €. balkón', desc);
check('popis nie je prázdny ani bez filtra', suggestedDescription(filterToDemandPrefill(EMPTY_FILTER), labels, String).length > 0);

console.log(`\n${pass}/${pass + fail} OK`);
if (fail > 0) process.exit(1);
