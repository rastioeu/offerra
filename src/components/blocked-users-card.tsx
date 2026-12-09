/**
 * Nastavenia → Zablokovaní používatelia (App Store guideline 1.2,
 * 9.12.2026). Blokovanie musí byť vratné a človek musí vidieť, koho
 * zablokoval — inak by bolo tlačidlo „Zablokovať" jednosmerná pasca.
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { useToast } from '@/components/toast';
import { useTranslation } from '@/i18n';
import { listBlocked, unblockUser, type BlockedUser } from '@/lib/block';
import { errorText } from '@/lib/errors';
import { formatDate } from '@/lib/property';
import { Spacing, Type, Weight } from '@/theme/tokens';

import { Card, ErrorNote, SectionLabel } from './ui';

export function BlockedUsersCard() {
  const palette = useTheme();
  const { t, language } = useTranslation();
  const toast = useToast();
  const { session } = useSession();
  const myId = session?.user.id;
  const [items, setItems] = useState<BlockedUser[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      setItems(await listBlocked());
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[BLOKOVANIE] Zoznam zlyhal: ${m}`);
      setError(m);
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function unblock(u: BlockedUser) {
    if (!myId) return;
    try {
      await unblockUser(myId, u.blocked_id);
      toast(t('block.unblockedToast', { name: u.nickname }));
      await reload();
    } catch (e: unknown) {
      const m = errorText(e);
      console.log(`[BLOKOVANIE] Odblokovanie zlyhalo: ${m}`);
      Alert.alert(t('block.failedTitle'), m);
    }
  }

  return (
    <Card>
      <SectionLabel>{t('block.listSection')}</SectionLabel>
      <ErrorNote error={error} />
      {items && items.length === 0 ? (
        <Text style={[styles.hint, { color: palette.textMuted }]}>{t('block.listEmpty')}</Text>
      ) : null}
      {(items ?? []).map((u) => (
        <View key={u.blocked_id} style={[styles.row, { borderTopColor: palette.border }]}>
          <View style={styles.rowText}>
            <Text style={[styles.nick, { color: palette.textPrimary }]}>{u.nickname}</Text>
            <Text style={[styles.hint, { color: palette.textMuted }]}>
              {t('block.blockedOn', { date: formatDate(language, u.created_at) })}
            </Text>
          </View>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void unblock(u)}>
            <Text style={[styles.action, { color: palette.link }]}>{t('block.unblock')}</Text>
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
  },
  rowText: { flex: 1, gap: 2 },
  nick: { ...Type.bodyMd, fontWeight: Weight.semibold },
  hint: { ...Type.caption },
  action: { ...Type.bodyMd, fontWeight: Weight.semibold },
});
