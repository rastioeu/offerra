/**
 * Node test pre `src/lib/notification-route.ts` — kam vedie ťuknutie na
 * upozornenie o zhode s dopytom (B2/B4, 9.12.2026).
 * Spusti: npx --yes tsx scripts/check-notification-route.ts
 */
import { notificationRoute, routeFromPushData } from '../src/lib/notification-route';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL: ${name} ${JSON.stringify(detail)}`);
  }
}

const one = notificationRoute('ZHODA_DOPYTU', { propertyId: 'P1', requestId: null });
check('jednotlivá zhoda → detail inzerátu', one?.pathname === '/nehnutelnost/[id]' && one.params?.id === 'P1', one);

const digestOne = notificationRoute('ZHODA_DOPYTU', { propertyId: null, requestId: 'R1' });
check('súhrn pri jednom dopyte → detail dopytu', digestOne?.pathname === '/dopyt/[id]' && digestOne.params?.id === 'R1', digestOne);

const digestMany = notificationRoute('ZHODA_DOPYTU', { propertyId: null, requestId: null });
check('súhrn pri viacerých dopytoch → Profil (nie null, nie „nič")', digestMany?.pathname === '/profil', digestMany);

// Push `data` presne v tvare, aký posiela `offerra.send_expo_push()`.
const push = routeFromPushData({ type: 'ZHODA_DOPYTU', propertyId: 'P9', offerId: null, requestId: null });
check('push dáta zhody → detail inzerátu', push?.pathname === '/nehnutelnost/[id]' && push.params?.id === 'P9', push);
const pushDigest = routeFromPushData({ type: 'ZHODA_DOPYTU', propertyId: null, offerId: null, requestId: 'R2' });
check('push dáta súhrnu → detail dopytu', pushDigest?.pathname === '/dopyt/[id]', pushDigest);

check('ostatné typy bez zmeny (NOVA_PONUKA → správa ponúk)', notificationRoute('NOVA_PONUKA', { propertyId: 'P1' })?.pathname === '/ponuky/[id]');

console.log(`\n${pass}/${pass + fail} OK`);
if (fail > 0) process.exit(1);
