/**
 * Blokovanie používateľa používateľom (App Store guideline 1.2,
 * Rastio 9.12.2026). Nie je to admin blok účtu (`profile.is_blocked`) —
 * to je rozhodnutie správcu. Toto je osobné: „tohto človeka už nechcem
 * vidieť ani od neho nič dostávať".
 *
 * Účinok NEDRŽÍ appka, ale databáza (`offerra.user_block` + RESTRICTIVE
 * politiky, `scripts/apply-appstore-moderation.mjs`):
 *  - blokujúci prestane vidieť inzeráty, dopyty, správy a hodnotenia
 *    zablokovaného,
 *  - zablokovaný mu nevie poslať správu, ponuku, žiadosť o obhliadku ani
 *    osloviť jeho dopyt.
 * Zablokovaný sa o blokovaní nedozvie inak než tým, že akcia neprejde.
 */
import { db } from './property';

export type BlockedUser = { blocked_id: string; nickname: string; created_at: string };

export async function blockUser(myId: string, otherId: string): Promise<void> {
  const { error } = await db().from('user_block').insert({ blocker_id: myId, blocked_id: otherId });
  // Už zablokovaný = cieľový stav je splnený, nie chyba.
  if (error && !/duplicate key/i.test(error.message)) throw error;
}

export async function unblockUser(myId: string, otherId: string): Promise<void> {
  const { error } = await db().from('user_block').delete().eq('blocker_id', myId).eq('blocked_id', otherId);
  if (error) throw error;
}

export async function listBlocked(): Promise<BlockedUser[]> {
  const { data, error } = await db().rpc('my_blocked_users');
  if (error) throw error;
  return (data ?? []) as BlockedUser[];
}
