/**
 * Kontakt na prevádzkovateľa priamo v appke (App Store guideline 1.2 —
 * appka s obsahom od používateľov musí mať „published contact
 * information"; Rastio 9.12.2026). Rovnaké údaje ako stránka podpory.
 */
import { Alert, Linking, Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { useTranslation } from '@/i18n';
import { errorText } from '@/lib/errors';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '@/lib/legal';
import { Spacing, Type, Weight } from '@/theme/tokens';

import { Card, SectionLabel } from './ui';

export function OperatorContactCard() {
  const palette = useTheme();
  const { t } = useTranslation();

  // Otvorenie pošty/telefónu môže zlyhať (simulátor, žiadna poštová
  // appka) — človek sa to musí dozvedieť a údaj vidí aj tak napísaný.
  const open = (url: string) =>
    Linking.openURL(url).catch((e: unknown) => {
      console.log(`[KONTAKT] Otvorenie ${url} zlyhalo: ${errorText(e)}`);
      Alert.alert(t('operatorContact.openFailedTitle'), t('operatorContact.openFailedBody', { value: url.replace(/^(mailto|tel):/, '') }));
    });

  return (
    <Card>
      <SectionLabel>{t('operatorContact.section')}</SectionLabel>
      <Text style={[styles.hint, { color: palette.textMuted }]}>{t('operatorContact.hint')}</Text>
      <Pressable accessibilityRole="link" onPress={() => void open(`mailto:${SUPPORT_EMAIL}`)} hitSlop={6}>
        <Text style={[styles.link, { color: palette.link }]}>{SUPPORT_EMAIL}</Text>
      </Pressable>
      <Pressable accessibilityRole="link" onPress={() => void open(`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`)} hitSlop={6}>
        <Text style={[styles.link, { color: palette.link }]}>{SUPPORT_PHONE}</Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  hint: { ...Type.caption, marginBottom: Spacing.xs },
  link: { ...Type.bodyMd, fontWeight: Weight.semibold },
});
