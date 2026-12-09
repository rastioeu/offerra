/**
 * Súhlas s Podmienkami používania — povinný krok brány (App Store
 * guideline 1.2, Rastio 9.12.2026).
 *
 * Apple pri appke s obsahom od používateľov chce, aby človek VÝSLOVNE
 * odsúhlasil podmienky so zákazom nevhodného obsahu („zero tolerance").
 * Pasívna veta „pokračovaním súhlasíš" na prihlásení na to nestačí.
 *
 * Noví používatelia to odsúhlasia priamo na obrazovke prezývky; sem sa
 * dostanú len účty založené pred týmto krokom (`terms_accepted_at` null).
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormScreen } from '@/components/form-screen';
import { Button, CheckRow, ErrorNote } from '@/components/ui';
import { saveProfile, useProfile } from '@/hooks/use-profile';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { useTranslation } from '@/i18n';
import { signOut } from '@/lib/auth';
import { errorText } from '@/lib/errors';
import { Spacing, Type, Weight } from '@/theme/tokens';

export default function PodmienkyScreen() {
  const palette = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useSession();
  const { reload } = useProfile();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    const userId = session?.user.id;
    if (!userId || busy) return;
    if (!accepted) {
      setError(t('terms.mustAccept'));
      return;
    }
    setBusy(true);
    setError(null);
    console.log('[PODMIENKY] 1 START');
    const problem = await saveProfile(t, userId, { terms_accepted_at: new Date().toISOString() }, false);
    if (problem) {
      console.log(`[PODMIENKY] zlyhalo: ${problem}`);
      setError(problem);
      setBusy(false);
      return;
    }
    console.log('[PODMIENKY] 2 HOTOVO');
    // Presmerovanie robí brána v `_layout.tsx`, keď dorazí nový profil.
    await reload();
  }

  async function decline() {
    try {
      await signOut();
    } catch (e: unknown) {
      setError(errorText(e));
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <FormScreen>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('terms.title')}</Text>
        <Text style={[styles.lead, { color: palette.textSecondary }]}>{t('terms.lead')}</Text>

        <Text style={[styles.point, { color: palette.textPrimary }]}>• {t('terms.pointZeroTolerance')}</Text>
        <Text style={[styles.point, { color: palette.textPrimary }]}>• {t('terms.pointReportBlock')}</Text>
        <Text style={[styles.point, { color: palette.textPrimary }]}>• {t('terms.pointModeration')}</Text>
        <Text style={[styles.point, { color: palette.textPrimary }]}>• {t('terms.pointNoAgents')}</Text>

        <Text
          style={[styles.link, { color: palette.link }]}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}>
          {t('terms.readFull')}
        </Text>

        <CheckRow checked={accepted} onToggle={() => setAccepted((v) => !v)} label={t('terms.checkLabel')} />

        <ErrorNote error={error} />

        <Button title={busy ? t('terms.saving') : t('terms.acceptButton')} onPress={accept} disabled={busy} />
        <Button title={t('terms.declineButton')} onPress={decline} variant="outline" disabled={busy} />
      </FormScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  title: { ...Type.hero, fontWeight: Weight.bold },
  lead: { ...Type.bodyLg },
  point: { ...Type.bodyMd, marginLeft: Spacing.xs },
  link: { ...Type.bodyMd, fontWeight: Weight.semibold, textDecorationLine: 'underline' },
});
