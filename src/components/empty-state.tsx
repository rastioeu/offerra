/**
 * Prázdne stavy s obrázkom, nie holá veta (bod 13C).
 *
 * Prázdna obrazovka je najhoršie miesto na jednoriadkovú informáciu —
 * človek nevie, či sa nič nenašlo, alebo sa niečo pokazilo. Preto tvar
 * „symbol → čo sa deje → čo s tým".
 *
 * Ilustrácia je SF Symbol v tlmenom krúžku, nie bitmapa: nepribúda tým
 * žiadny asset do balíka, škáluje sa s písmom a `Icon` má textovú náhradu
 * pre prípad, že by natívny modul chýbal.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { Radius, Spacing, Type, Weight } from '@/theme/tokens';

import { Icon, type IconName } from './icon';
import { Button } from './ui';

export function EmptyState({
  icon,
  title,
  body,
  benefit,
  actionTitle,
  onAction,
  secondaryTitle,
  onSecondary,
}: {
  icon: IconName;
  title: string;
  /** Čo sa stalo — jedna veta, bez ospravedlňovania. */
  body: string;
  /**
   * Čo z toho človek má, ak koná (Rastio, 9.12.2026, A2). Samostatný
   * riadok v navy, aby nesplynul s vysvetlením.
   */
  benefit?: string;
  /** Hlavná akcia — výrazné terakotové tlačidlo. */
  actionTitle?: string;
  onAction?: () => void;
  /** Vedľajšia akcia ako odkaz pod tlačidlom (napr. „Zrušiť filtre"). */
  secondaryTitle?: string;
  onSecondary?: () => void;
}) {
  const palette = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <View style={[styles.badge, { backgroundColor: palette.accentSoft }]}>
        <Icon name={icon} size={34} color={palette.accentDeep} />
      </View>
      <Text style={[styles.title, { color: palette.primary }]}>{title}</Text>
      <Text style={[styles.body, { color: palette.textSecondary }]}>{body}</Text>
      {benefit ? <Text style={[styles.benefit, { color: palette.primary }]}>{benefit}</Text> : null}
      {actionTitle && onAction ? (
        <View style={styles.action}>
          <Button title={actionTitle} onPress={onAction} />
        </View>
      ) : null}
      {secondaryTitle && onSecondary ? (
        <Pressable onPress={onSecondary} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.secondary, { color: palette.link }]}>{secondaryTitle}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Drobná verzia do karty (sekcie v Profile). Od 9.12.2026 aj s akciou —
 * holá sivá veta bez cesty ďalej bola presne to, čo zadanie A2 zakazuje.
 */
export function EmptyNote({
  children,
  actionTitle,
  onAction,
}: {
  children: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  const palette = useTheme();
  return (
    <View style={styles.noteWrap}>
      <Text style={[styles.note, { color: palette.textMuted }]}>{children}</Text>
      {actionTitle && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.noteAction, { color: palette.accentDeep }]}>{actionTitle} →</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badge: {
    width: 74,
    height: 74,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  title: { ...Type.subtitle, fontWeight: Weight.bold, textAlign: 'center' },
  body: { ...Type.bodyMd, textAlign: 'center', maxWidth: 300 },
  benefit: { ...Type.bodyMd, fontWeight: Weight.semibold, textAlign: 'center', maxWidth: 300 },
  action: { marginTop: Spacing.sm, alignSelf: 'stretch' },
  secondary: { ...Type.bodyMd, fontWeight: Weight.semibold, marginTop: Spacing.xs },
  noteWrap: { gap: Spacing.xs },
  noteAction: { ...Type.bodyMd, fontWeight: Weight.semibold },
  note: { ...Type.bodyMd },
});
