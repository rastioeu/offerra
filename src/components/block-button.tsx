/**
 * „Zablokovať používateľa" — vedľa „Nahlásiť používateľa" všade, kde
 * stojí cudzí človek (App Store guideline 1.2, Rastio 9.12.2026).
 *
 * Dvojkrok: potvrdenie, ČO blokovanie spraví (nie len „Naozaj?"), a až
 * potom zápis. Po úspechu volajúci obrazovku zvyčajne zavrie — obsah
 * zablokovaného mu databáza už aj tak nevráti.
 */
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { useSession } from '@/hooks/use-session';
import { useToast } from '@/components/toast';
import { useTheme } from '@/hooks/use-theme';
import { useTranslation } from '@/i18n';
import { blockUser } from '@/lib/block';
import { errorText } from '@/lib/errors';
import { Type, Weight } from '@/theme/tokens';

export function BlockButton({
  userId,
  nickname,
  onBlocked,
}: {
  userId: string;
  nickname?: string | null;
  onBlocked?: () => void;
}) {
  const palette = useTheme();
  const { t } = useTranslation();
  const toast = useToast();
  const { session } = useSession();
  const myId = session?.user.id;
  const [busy, setBusy] = useState(false);

  if (!myId || myId === userId) return null;

  async function doBlock() {
    if (!myId || busy) return;
    setBusy(true);
    console.log(`[BLOKOVANIE] 1 START ${userId}`);
    try {
      await blockUser(myId, userId);
      console.log('[BLOKOVANIE] 2 HOTOVO');
      toast(t('block.doneToast', { name: nickname ?? t('block.thisUser') }));
      onBlocked?.();
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[BLOKOVANIE] zlyhalo: ${m}`);
      Alert.alert(t('block.failedTitle'), m);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      disabled={busy}
      onPress={() =>
        Alert.alert(
          t('block.confirmTitle', { name: nickname ?? t('block.thisUser') }),
          t('block.confirmBody'),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('block.confirmAction'), style: 'destructive', onPress: () => void doBlock() },
          ]
        )
      }>
      <Text style={[styles.compact, { color: palette.danger }]}>{t('block.button')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  compact: { ...Type.caption, fontWeight: Weight.semibold },
});
