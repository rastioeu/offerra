/**
 * Zvonček — oznámenia v appke.
 *
 * OD BUILDU 1.3.0 (#5) k tomu chodí aj SKUTOČNÝ push na telefón. Zvonček
 * ostáva, lebo je to úplný záznam: kto push nepovolil, alebo si ho
 * odklikol, nájde všetko tu. Riadok do zvončeka aj push zakladá jedna
 * funkcia `offerra.push_notification()`, takže sa nemôžu rozísť.
 *
 * Kam klik vedie, rozhoduje `notificationRoute()` — spoločne s klikom na
 * push notifikáciu. Dve cesty k tomu istému oznámeniu musia skončiť na
 * tej istej obrazovke.
 */
import { Stack, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { Card, ErrorNote, SectionLabel } from '@/components/ui';
import { useNotifications } from '@/hooks/use-notifications';
import { useTheme } from '@/hooks/use-theme';
import { useTranslation } from '@/i18n';
import { notificationRoute } from '@/lib/notification-route';
import { formatDate } from '@/lib/property';
import { Radius, Spacing, Type, Weight } from '@/theme/tokens';

export default function OznameniaScreen() {
  const palette = useTheme();
  const router = useRouter();
  const { t, language } = useTranslation();
  const { items, unread, error, markAllRead } = useNotifications();

  // Otvorením sa považujú za prečítané — presne to otvorenie znamená.
  useEffect(() => {
    if (unread > 0) void markAllRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['left', 'right', 'bottom']}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t('oznamenia.title'),
          headerTintColor: palette.primary,
          headerStyle: { backgroundColor: palette.surface },
        }}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <ErrorNote error={error} />

        <Text style={[styles.lead, { color: palette.textMuted }]}>{t('oznamenia.lead')}</Text>

        {items.length === 0 ? (
          // Dopyt je najrýchlejší zdroj upozornení — nič nemusíš vlastniť
          // (Rastio, 9.12.2026, A2).
          <EmptyState
            icon="bell"
            title={t('oznamenia.emptyTitle')}
            body={t('oznamenia.emptyBody')}
            benefit={t('oznamenia.emptyBenefit')}
            actionTitle={t('catalog.createDemand')}
            onAction={() => router.push('/dopyt/novy')}
          />
        ) : null}

        {items.map((n) => {
          const target = { propertyId: n.property_id, offerId: n.offer_id, requestId: n.request_id };
          return (
          <Pressable
            key={n.id}
            disabled={!notificationRoute(n.type, target)}
            onPress={() => {
              const route = notificationRoute(n.type, target);
              if (route) router.push(route as never);
            }}
            accessibilityRole={notificationRoute(n.type, target) ? 'button' : 'text'}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: pressed ? palette.surfacePressed : palette.surface,
                borderColor: n.read_at ? palette.border : palette.secondary,
              },
            ]}>
            <View style={styles.rowHead}>
              <Text style={[styles.title, { color: palette.textPrimary }]}>{n.title}</Text>
              {!n.read_at ? <View style={[styles.dot, { backgroundColor: palette.secondary }]} /> : null}
            </View>
            {n.body ? <Text style={[styles.body, { color: palette.textSecondary }]}>{n.body}</Text> : null}
            <Text style={[styles.date, { color: palette.textMuted }]}>{formatDate(language, n.created_at)}</Text>
          </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: Spacing.xxl },
  lead: { ...Type.caption },
  empty: { ...Type.body, textAlign: 'center', marginTop: Spacing.xxl },
  row: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  title: { ...Type.bodyLg, fontWeight: Weight.semibold, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  body: { ...Type.bodyMd },
  date: { ...Type.caption },
});
