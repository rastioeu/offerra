/**
 * Zmazanie účtu (App Store guideline 5.1.1(v), Rastio 9.12.2026).
 *
 * DVA kroky v pevnom poradí:
 *  1. FOTKY v `offerra-media/<uid>/…` cez Storage API. SQL ich zmazať
 *     nevie — Supabase to blokuje triggerom `storage.protect_delete`.
 *     Kaskáda z DB by zmazala len riadky `media`, súbory by ostali
 *     verejne čitateľné na svojej URL. Preto PRVÉ, kým je session platná
 *     (politika `offerra_media_delete_own` púšťa len vlastný priečinok).
 *  2. DÁTA cez `offerra.delete_my_account()` — kaskáda celej schémy
 *     `offerra` z `profile`. Prihlásenie (`auth.users`) je zdieľané
 *     s MUTARK/Famiglia; funkcia ho zmaže len vtedy, keď ho nič iné
 *     nepoužíva, a vráti `FULL` alebo `OFFERRA_ONLY`.
 *
 * Ak krok 1 zlyhá, krok 2 sa NESPUSTÍ — inak by po účte ostali fotky,
 * ku ktorým už nikto nemá prístup, aby ich zmazal.
 */
import { BUCKET } from './photo';
import { db } from './property';
import { supabase } from './supabase';

async function listAll(prefix: string): Promise<string[]> {
  const out: string[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    const rows = data ?? [];
    for (const r of rows) {
      const path = `${prefix}/${r.name}`;
      // Priečinok nemá `id` — Storage ho vracia ako „virtuálny" záznam.
      if (r.id == null) out.push(...(await listAll(path)));
      else out.push(path);
    }
    if (rows.length < 1000) break;
    offset += 1000;
  }
  return out;
}

export async function purgeMyStorage(userId: string, log: (m: string) => void): Promise<number> {
  const files = await listAll(userId);
  log(`fotiek na zmazanie: ${files.length}`);
  for (let i = 0; i < files.length; i += 100) {
    const chunk = files.slice(i, i + 100);
    const { error } = await supabase.storage.from(BUCKET).remove(chunk);
    if (error) throw error;
    log(`zmazané ${Math.min(i + 100, files.length)}/${files.length}`);
  }
  // Kontrola, nie viera: po zmazaní nesmie v priečinku nič ostať.
  const left = await listAll(userId);
  if (left.length > 0) throw new Error(`V úložisku ostalo ${left.length} súborov, účet sa preto nezmazal.`);
  return files.length;
}

export type DeleteResult = 'FULL' | 'OFFERRA_ONLY';

export async function deleteMyAccount(userId: string): Promise<{ photos: number; result: DeleteResult }> {
  const log = (m: string) => console.log(`[ZMAZANIE ÚČTU] ${m}`);
  log('1 START');
  const photos = await purgeMyStorage(userId, log);
  log('2 fotky zmazané');
  const { data, error } = await db().rpc('delete_my_account');
  if (error) throw error;
  log(`3 dáta zmazané (${String(data)})`);
  return { photos, result: data === 'FULL' ? 'FULL' : 'OFFERRA_ONLY' };
}
