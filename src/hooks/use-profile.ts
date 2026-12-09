/**
 * Vlastný profil používateľa — JEDEN zdieľaný stav pre celú appku.
 *
 * CHYBA, KTORÚ TO OPRAVUJE (7.8.2026, nahlásil Rastio): pôvodne volal
 * `useProfile()` každý, kto profil potreboval — brána v `_layout.tsx`,
 * obrazovka prezývky aj Profil. Boli to TRI nezávislé stavy. Keď si
 * používateľ uložil prezývku, obnovila sa len tá inštancia na obrazovke
 * prezývky; brána o novom profile nevedela a držala ho tam ďalej. Ďalšie
 * ťuknutie na „Pokračovať" poslalo druhý INSERT → „Túto prezývku už niekto
 * má" na vlastnú prezývku, a všetko vyplnené (vrátane telefónu) sa stratilo.
 *
 * Preto je profil teraz v kontexte: jeden `reload()` vidia všetci.
 *
 * `full_name` a `phone` sa NEDAJÚ prečítať cez tabuľku — rola
 * `authenticated` na tie stĺpce nemá SELECT (stĺpcový grant v DB).
 * Preto sa načítavajú cez `offerra.my_profile()`. Zápis cez tabuľku ide.
 */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { TFunc } from '@/i18n';
import { db } from '@/lib/property';
import { errorText } from '@/lib/errors';

export type MyProfile = {
  id: string;
  nickname: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  /**
   * Kedy používateľ potvrdil, že má 18+. `null` = nepotvrdil.
   *
   * Offerra sprostredkúva REÁLNE právne úkony (kúpa, predaj, nájom
   * nehnuteľnosti) a na tie nemá neplnoletá osoba na Slovensku plnú
   * spôsobilosť. Preto 18+, nie 16+ ako MUTARK, ktorý je sociálna hra.
   */
  age_confirmed_at: string | null;
  /**
   * Kedy používateľ potvrdil, že koná vo vlastnom mene ako fyzická osoba.
   *
   * Offerra je trh medzi ľuďmi. Toto potvrdenie je právny základ na
   * zablokovanie účtu, ak sa ukáže, že ide o realitnú kanceláriu —
   * preto čas, nie `true`: pri spore je podstatné KEDY to odklikol.
   */
  agent_declaration_at: string | null;
  /**
   * Kedy človek prešiel krokom „Upozornenia" v onboardingu. `null` = ešte
   * nevidel a brána ho tam pošle.
   *
   * Čas, nie `true`: rovnaký dôvod ako vyššie — keď sa texty alebo typy
   * upozornení zmenia, treba vedieť, KTORÚ verziu videl.
   *
   * POZOR: `authenticated` má na tento stĺpec len UPDATE, nie SELECT.
   * Chodí VÝHRADNE cez `my_profile()` (SECURITY DEFINER, vlastný riadok).
   * Keby sme dali SELECT, každý by vedel vyčítať, kedy si kto nastavoval
   * upozornenia — a to nikoho iného nezaujíma.
   */
  notif_onboarded_at: string | null;
  /**
   * Kedy človek výslovne odsúhlasil Podmienky používania (App Store
   * guideline 1.2 — EULA s nulovou toleranciou nevhodného obsahu,
   * 9.12.2026). `null` = neodsúhlasil → brána ho pošle na `/podmienky`.
   * Rovnako ako `notif_onboarded_at`: zapísať áno, čítať len cez
   * `my_profile()`.
   */
  terms_accepted_at: string | null;
};

type ProfileState = {
  /**
   * `undefined` = ešte NEVIEME (načítava sa, alebo sa nepodarilo načítať)
   * `null`      = server ODPOVEDAL a profil naozaj neexistuje
   *
   * Ten rozdiel je podstatný: `null` posiela používateľa na obrazovku
   * prezývky. Preto sa `null` smie nastaviť LEN po úspešnej odpovedi.
   */
  profile: MyProfile | null | undefined;
  error: string | null;
  reload: () => Promise<void>;
};

function message(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return errorText(e);
}

const ProfileContext = createContext<ProfileState | null>(null);

export function ProfileProvider({ userId, children }: { userId: string | undefined; children: ReactNode }) {
  const [profile, setProfile] = useState<MyProfile | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    // CHYBA, KTORÚ TO OPRAVUJE (nahlásil Rastio 7.8.2026 so screenshotom):
    // obrazovka „Ako ťa máme volať?" naskakovala pri KAŽDOM otvorení appky.
    //
    // Pôvodne sa tu pri chýbajúcom `userId` nastavovalo `null`. Lenže
    // `null` znamená „prihlásený, ale BEZ prezývky" — a presne to posiela
    // na onboarding. Pri štarte appky session ešte nie je načítaná, takže
    // `userId` je `undefined` → profil sa nastavil na `null` → brána
    // poslala používateľa na prezývku, hoci ju v DB dávno má.
    //
    // Zhoršoval to poriadok efektov: `RootLayoutInner` je DIEŤA
    // `ProfileProvider`, a v Reacte bežia efekty dieťaťa SKÔR než rodiča.
    // Brána teda stihla prečítať staré `null` prv, než ho rodič prepísal.
    if (!userId) {
      setProfile(undefined); // NEVIEME, nie „bez prezývky"
      return;
    }
    setError(null);
    try {
      const { data, error: e } = await db().rpc('my_profile');
      if (e) throw e;
      const rows = (data ?? []) as MyProfile[];
      // `null` až TERAZ — server odpovedal a riadok naozaj nie je.
      setProfile(rows[0] ?? null);
    } catch (e: unknown) {
      const m = message(e);
      console.log(`[PROFIL] Načítanie zlyhalo: ${m}`);
      setError(m);
      // ZÁMERNE NIE `null`: výpadok siete pri štarte by inak vyzeral ako
      // „nemáš prezývku" a poslal by na onboarding niekoho, kto ju má.
      setProfile(undefined);
    }
  }, [userId]);

  useEffect(() => {
    setProfile(undefined);
    void reload();
  }, [reload]);

  const value = useMemo(() => ({ profile, error, reload }), [profile, error, reload]);
  return createElement(ProfileContext.Provider, { value }, children);
}

export function useProfile(): ProfileState {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile sa dá volať len vnútri <ProfileProvider>.');
  return ctx;
}

/**
 * Profil ako FORMULÁR. Rovnaký vzor ako `listing-form.ts` pri inzeráte:
 * polia sú dáta, nie stav obrazovky, a napĺňajú sa cez `useFormDraft`.
 *
 * PREČO: profil mal tú istú chybu ako editor inzerátu (9.8.2026) — polia
 * sa napĺňali v `useEffect(…, [profile])`, a zmena profilovky volá
 * `reload()`. Kto si teda medzi vyplnením mena a uložením zmenil fotku,
 * prišiel o rozpísané meno aj telefón.
 */
export type ProfileForm = { nickname: string; fullName: string; phone: string };

export function profileForm(p: MyProfile): ProfileForm {
  return { nickname: p.nickname, fullName: p.full_name ?? '', phone: p.phone ?? '' };
}

/** Vracia chybovú hlášku, alebo `null` pri úspechu. */
export async function saveProfile(
  t: TFunc,
  userId: string,
  patch: Partial<Omit<MyProfile, 'id'>>,
  isNew: boolean
): Promise<string | null> {
  try {
    const { error } = isNew
      ? await db().from('profile').insert({ id: userId, ...patch })
      : await db().from('profile').update(patch).eq('id', userId);
    if (error) throw error;
    return null;
  } catch (e: unknown) {
    const m = message(e);
    console.log(`[PROFIL] Uloženie zlyhalo: ${m}`);
    // Kolízia na primárnom kľúči = profil už existuje (dvojité odoslanie).
    // Nie je to chyba používateľa a nesmie vyzerať ako obsadená prezývka.
    if (/profile_pkey|duplicate key.*pkey/i.test(m)) {
      return null;
    }
    if (/profile_nickname_key|duplicate key/i.test(m)) {
      return t('useProfile.nicknameTaken');
    }
    if (/check constraint|nickname_check/i.test(m)) {
      return t('useProfile.nicknameLength');
    }
    return m;
  }
}
