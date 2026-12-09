/**
 * Karta inzerátu v katalógu — redizajn podľa mockupu „Dôveryhodne teplá"
 * (schválený Rastiom 8.8.2026).
 *
 * Tri veci, ktoré sa oproti pôvodnej karte zmenili, a prečo:
 *
 * 1. **Fotka je ~60 % karty.** Pri nehnuteľnosti sa človek rozhoduje očami;
 *    predtým fotka súperila so šiestimi riadkami textu pod ňou.
 * 2. **Cena je terakotová, pätkovým rezom a najväčšia na karte.** Oko ju
 *    nájde bez čítania.
 * 3. **Hlavné číslo je NAJVYŠŠIA PONUKA, keď nejaká je** — orientačná cena
 *    je vedľa, menšia a sivá. Skutočná ponuka je dôležitejšia než želanie
 *    predávajúceho (rozhoduje o tom `priceDisplay`, nie táto karta).
 *
 * Telo je zámerne krátke: názov, jeden riadok faktov, cena. Uzávierka
 * a počet zobrazení sa presunuli na fotku a do pätky, aby nerozbíjali
 * pomer 60/40.
 */
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { useOfferCountdownTick } from '@/hooks/use-offer-countdown-tick';
import { useTheme } from '@/hooks/use-theme';
import { useTranslation, type TFunc } from '@/i18n';
import { chosenCoverIndex } from '@/lib/cover-photo';
import { formatAmount } from '@/lib/offers';
import { offerCountdown } from '@/lib/offer-validity';
import { offerCountLabel, priceDisplay } from '@/lib/price-display';
import {
  deadlineLabel,
  deadlineUrgency,
  formatArea,
  formatRooms,
  formatDate,
  formatPrice,
  getPropertyLabel,
  getTransactionLabel,
  type PropertyWithMedia,
} from '@/lib/property';
import { Money as MoneyType, Radius, Shadow, Spacing, Type, Weight } from '@/theme/tokens';

import { FavoriteHeart } from './favorite-heart';
import { Icon } from './icon';
import { LongPressMenu, tapFeedback, type LongPressAction } from './long-press-menu';
import { OfferCountdownPill } from './offer-countdown';
import { Badge, Eyebrow, PhotoBadge } from './ui';
import { errorText } from '@/lib/errors';

/** Zdieľanie karty — rovnaký text ako v detaile, len iné spúšťacie miesto. */
export async function shareProperty(item: PropertyWithMedia) {
  try {
    await Share.share({
      title: item.title,
      message: [
        item.title,
        [item.city, formatArea(item.area_m2)].filter(Boolean).join(' · '),
        `offerra://nehnutelnost/${item.id}`,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  } catch (e: unknown) {
    console.log(`[ZDIEĽANIE] Zlyhalo: ${errorText(e)}`);
  }
}

/** Od koľkých zobrazení sa číslo ukazuje. Nižšie čísla nič nehovoria. */
const VIEWS_SHOWN_FROM = 5;

export function PropertyCard({
  item,
  favorite,
  onToggleFavorite,
  onReport,
  mine,
  now,
}: {
  item: PropertyWithMedia;
  favorite?: boolean;
  onToggleFavorite?: () => Promise<boolean | null>;
  /** Nahlásenie z podržania prstu. Chýba = vlastný inzerát. */
  onReport?: () => void;
  /** Je to MÔJ inzerát? Rozhoduje volajúci porovnaním s vlastným id. */
  mine?: boolean;
  /**
   * Spoločný tikajúci čas z obrazovky (katalóg tiká raz pre celý zoznam,
   * nie karta od karty — Rastio, 1.9.2026 pre `OfferList`, tá istá zásada
   * platí aj tu). Bez neho si karta tikne SAMA — pre miesta, kde `now`
   * (zatiaľ) neposiela nikto.
   */
  now?: number;
}) {
  const palette = useTheme();
  const router = useRouter();
  const { t, language } = useTranslation();
  const ownTick = useOfferCountdownTick([item.top_offer_valid_until], now == null);
  const liveNow = now ?? ownTick;
  const [menuOpen, setMenuOpen] = useState(false);
  // Vlastníkom vybraná titulná je vždy ona; inak rotuje raz za spustenie
  // appky, nie pri každom prekreslení — pozri `cover-photo.ts`.
  const coverIdx = chosenCoverIndex(item.id, item.media);
  const cover = item.media[coverIdx]?.url;
  // REGRESIA (Rastio, 14.8.2026): keď je `cover` neprázdny reťazec, ale
  // adresa sa nedá natiahnuť (napr. zlé dáta), appka doteraz ukázala len
  // prázdne farebné pozadie bez signálu, že niečo chýba — `noPhoto` fallback
  // nižšie sa spúšťal LEN keď `cover` bol prázdny, nie keď zlyhalo sťahovanie.
  // `imgFailed` chytá aj tento druhý prípad.
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [cover]);
  const showPlaceholder = !cover || imgFailed;
  const deadline = deadlineLabel(t, language, item.offer_deadline);
  // Menej než 3 dni = štítok sa sfarbí varovne. Urgencia patrí do FARBY,
  // text ostáva ten istý.
  const urgency = deadlineUrgency(item.offer_deadline);
  // Text sa počíta zo ŽIVÉHO počtu ponúk, nie z toho, či je vyplnená cena.
  const pd = priceDisplay(t, item.asking_price_hint, item.top_offer ?? null, item.offer_count ?? 0);

  const facts = [
    item.city,
    formatRooms(t, language, item.rooms),
    formatArea(item.area_m2),
  ].filter(Boolean) as string[];

  // Ľavý stĺpec pätky = hlavné číslo. Pravý = to druhé, menšie a sivé.
  const isOffer = pd.headline === 'TOP_OFFER' && pd.topOffer != null;
  // Odpočet platnosti NAJVYŠŠEJ ponuky, verejne na karte (Rastio, 2.9.2026)
  // — vytvára prirodzenú naliehavosť pre ďalších záujemcov. Zobrazuje sa
  // DOLU PRI SUME, nie na fotke (druhý screenshot 2.9.2026 ukázal, že
  // štítok na fotke vedľa uzávierky vyzeral ako DRUHÝ odpočet do TEJ
  // ISTEJ veci) — kontext pri sume „Najvyššia ponuka" je jednoznačný.
  // `status` posielam napevno ako 'PENDING': `top_offer_valid_until` sem
  // príde LEN z ponuky, ktorá už pri načítaní prešla filtrom „nie je
  // expirovaná" (`attachOfferStats`), takže vetva `status === 'EXPIRED'`
  // v `offerCountdown` sa tu nemá ako spustiť inak než živým odtikaním času.
  const offerCd = isOffer && item.top_offer_valid_until
    ? offerCountdown(t, language, 'PENDING', item.top_offer_valid_until, liveNow)
    : null;
  const headlineLabel = isOffer ? t('propertyCard.topOffer') : t('propertyCard.askingPrice');
  const headlineValue = isOffer
    ? formatAmount(t, pd.topOffer as number, item.transaction_type)
    : formatPrice(t, pd.asking, item.transaction_type);
  const asideLines = isOffer
    ? pd.asking != null
      ? [t('priceDisplay.indicative'), formatPrice(t, pd.asking, item.transaction_type) as string]
      : [t('propertyCard.priceNotGiven1'), t('propertyCard.priceNotGiven2')]
    : [offerCountLabel(t, language, pd.offerCount) ?? t('propertyCard.noOffersYet1'), offerCountLabel(t, language, pd.offerCount) ? '' : t('propertyCard.noOffersYet2')];

  const actions: LongPressAction[] = [
    ...(onToggleFavorite
      ? [
          {
            label: favorite ? t('propertyCard.removeFavorite') : t('propertyCard.addFavorite'),
            icon: favorite ? ('heart.fill' as const) : ('heart' as const),
            onPress: () => void onToggleFavorite(),
          },
        ]
      : []),
    { label: t('propertyCard.share'), icon: 'square.and.arrow.up' as const, onPress: () => void shareProperty(item) },
    ...(onReport
      ? [{ label: t('propertyCard.report'), icon: 'flag' as const, onPress: onReport, destructive: true }]
      : []),
  ];

  const card = (
    <View
      style={[
        styles.card,
        Shadow.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}>
      <View style={[styles.photo, { backgroundColor: palette.surfacePressed }]}>
        {!showPlaceholder ? (
          <Image
            source={{ uri: cover }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={160}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <View style={styles.noPhotoWrap}>
            <Icon name="house" size={32} color={palette.textMuted} />
            <Text style={[styles.noPhoto, { color: palette.textMuted }]}>{t('propertyCard.noPhoto')}</Text>
          </View>
        )}
        <View style={styles.badges}>
          {/* UKÁŽKA ako PRVÝ štítok priamo na fotke (Rastio, 9.12.2026,
              App Store 1.4) — seed inzerát musí byť rozpoznateľný už
              v katalógu, nie až v detaile. Výstražný tón, nie navy. */}
          {item.is_seed ? <Badge text={t('propertyDetail.sampleBadge')} tone="warning" /> : null}
          <Badge text={getTransactionLabel(t)[item.transaction_type].toUpperCase()} tone="navy" />
          <Badge text={getPropertyLabel(t)[item.property_type]} tone="onPhoto" />
          {/* „Tvoj inzerát" vidí LEN vlastník — porovnáva sa na klientovi
              s jeho vlastným id. Cudziemu sa nezobrazí nič navyše a nič
              sa tým neodkrýva: `owner_id` je vo verejnom výpise aj tak. */}
          {mine ? <Badge text={t('propertyCard.yourListing')} tone="accent" /> : null}
        </View>
        <View style={styles.actions}>
          <Pressable
            onPress={() => void shareProperty(item)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('propertyCard.shareListing')}>
            <Icon name="square.and.arrow.up" size={22} color={palette.surface} weight="semibold" />
          </Pressable>
          {onToggleFavorite ? (
            <FavoriteHeart active={Boolean(favorite)} onToggle={onToggleFavorite} />
          ) : null}
        </View>
        {/* Spodná lišta fotky: uzávierka vľavo, počet fotiek vpravo.
            JEDEN riadok, nie dva absolútne prvky — takto sa nemôžu
            prekryť ani pri dlhom texte uzávierky (Rastio žiadal overiť
            kolízie). Vľavo hore sú pilulky, vpravo hore zdieľať a
            srdiečko, takže spodok je jediné voľné miesto.

            Platnosť NAJVYŠŠEJ PONUKY sem ZÁMERNE NEPATRÍ (Rastio,
            2.9.2026, po druhom screenshote): tento štítok patrí
            INZERÁTU (uzávierka príjmu ponúk) a keby vedľa neho pribudol
            druhý, rovnako vyzerajúci štítok o platnosti KONKRÉTNEJ
            ponuky, čítalo by sa to ako dva odpočty do TOHO ISTÉHO —
            presne to Rastio nahlásil. Odpočet platnosti ponuky je
            namiesto toho dolu pri sume „Najvyššia ponuka" (§ nižšie,
            `styles.offerExpiry`), kde je z kontextu jasné, čoho sa týka. */}
        {deadline || item.media.length > 1 ? (
          <View style={styles.photoFoot}>
            {deadline ? (
              <PhotoBadge
                text={deadline}
                tone={urgency === 'PASSED' ? 'muted' : urgency === 'SOON' ? 'urgent' : 'warm'}
              />
            ) : (
              <View />
            )}
            {/* Pri jednej fotke sa počítadlo nezobrazuje vôbec. Číslo
                vpredu ukazuje SKUTOČNÚ pozíciu rotujúcej titulky, nie
                vždy „1". */}
            {item.media.length > 1 ? <PhotoBadge text={`${coverIdx + 1}/${item.media.length}`} /> : null}
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text numberOfLines={2} style={[styles.title, { color: palette.textPrimary }]}>
          {item.title}
        </Text>
        {facts.length > 0 ? (
          <Text numberOfLines={1} style={[styles.facts, { color: palette.textMuted }]}>
            {facts.join(' · ')}
          </Text>
        ) : null}

        {/* REGRESIA Z REDIZAJNU (Rastio, 9.8.2026): dátum pridania z karty
            vypadol. Pri inzeráte je to podstatná informácia — „visí tu tri
            mesiace" hovorí o cene viac než samotná cena.

            POČET ZOBRAZENÍ sem ZÁMERNE NEDÁVAM. Je to metrika VLASTNÍKA
            a v Profile → Moje inzeráty už je. Cudziemu človeku „0 zobrazení"
            pri inzeráte, ktorý práve otvára, nehovorí nič užitočné — a pri
            malej appke to vyzerá horšie, než aká je pravda.

            Počet ponúk na karte JE — v pravom stĺpci pätky ako
            „2 ponuky" / „zatiaľ bez ponúk". */}
        <Text numberOfLines={1} style={[styles.facts, { color: palette.textMuted }]}>
          {/* Počet zobrazení je VEREJNÝ — je to bežné pri inzerátoch
              a hovorí, či je o vec záujem. Pod piatimi sa ale NEUKAZUJE:
              „1 zobrazenie" pri inzeráte, ktorý človek práve otvoril,
              vyzerá mŕtvo a nepovie nič. Rovnaký prah ako pri konverzii
              v „Moje inzeráty" — jedno pravidlo, nie dve. */}
          {[
            t('propertyCard.addedOn', { date: formatDate(language, item.created_at) }),
            item.view_count >= VIEWS_SHOWN_FROM ? t('propertyCard.viewCount', { count: item.view_count }) : null,
            // Počet ponúk hovorí, či sa oplatí kliknúť — veľa ponúk =
            // žiadaný inzerát. Pri NULE sa vynecháva: `offerCountLabel`
            // vracia `null` a „0 ponúk" by pôsobilo sucho. Absenciu už
            // aj tak povie pätka vpravo („zatiaľ bez ponúk"), takže by
            // to bolo aj dvakrát to isté.
            offerCountLabel(t, language, pd.offerCount),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>

        <View style={styles.foot}>
          <View style={styles.footMain}>
            {headlineValue ? (
              <>
                <Eyebrow>{headlineLabel}</Eyebrow>
                <Text
                  style={[
                    styles.money,
                    { color: isOffer ? palette.accent : palette.primary },
                  ]}>
                  {headlineValue}
                </Text>
                {offerCd ? (
                  offerCd.urgent ? (
                    // ČERVENÁ LEN v poslednej hodine — tam má poplašná farba
                    // zmysel (Rastio, 2.9.2026). Plain text, žiaden pill:
                    // ten by naliehavosť len zoslabil.
                    <Text style={[styles.offerExpiryUrgent, { color: palette.danger }]}>{offerCd.text}</Text>
                  ) : offerCd.tier === 'expired' ? (
                    // Uplynutá platnosť je FAKT, nie odpočet — tlmená sivá,
                    // bez pill-u.
                    <Text style={[styles.offerExpiry, { color: palette.textMuted }]}>{offerCd.text}</Text>
                  ) : (
                    // Bežiaci, NIE naliehavý odpočet — VLASTNÁ vizuálna
                    // forma (pill + ikona hodín), nie len farba textu.
                    // Tlmená sivá splývala s ostatnými meta údajmi na
                    // karte a odpočet zanikol úplne (Rastio, 2.9.2026,
                    // štvrté kolo). `offerCd.text` už obsahuje podmet
                    // („Ponuka platí ešte…") — appka ho tu neskladá sama.
                    <OfferCountdownPill text={offerCd.text} style={styles.offerExpiryPill} />
                  )
                ) : null}
              </>
            ) : (
              <Text style={[styles.facts, { color: palette.textMuted }]}>{pd.note}</Text>
            )}
          </View>
          {headlineValue ? (
            <View style={styles.footAside}>
              {asideLines.filter(Boolean).map((line) => (
                <Text key={line} style={[styles.aside, { color: palette.textMuted }]}>
                  {line}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    <>
      {/* Ťuknutie aj podržanie sedia na TOM ISTOM prvku — celá karta.
          Preto to nie je `Link asChild`: vnorené `Pressable` by si dlhé
          stlačenie navzájom zobrali a podržanie by sa nikdy nespustilo. */}
      <Pressable
        onPress={() => router.push({ pathname: '/nehnutelnost/[id]', params: { id: item.id } })}
        onLongPress={() => {
          tapFeedback();
          setMenuOpen(true);
        }}
        delayLongPress={330}
        accessibilityRole="button"
        accessibilityLabel={item.title}
        style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
        {card}
      </Pressable>

      <LongPressMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        preview={card}
        actions={actions}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
  // ~60 % karty. Telo pod ňou má zámerne len tri riadky.
  photo: { height: 208, justifyContent: 'center', alignItems: 'center' },
  noPhotoWrap: { alignItems: 'center', gap: 4 },
  noPhoto: { ...Type.caption },
  actions: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  badges: { position: 'absolute', top: Spacing.sm, left: Spacing.sm, flexDirection: 'row', gap: Spacing.xs },
  photoFoot: {
    position: 'absolute',
    left: Spacing.sm,
    right: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  body: { padding: Spacing.md, gap: 2 },
  title: { ...Type.subtitle, fontWeight: Weight.semibold },
  facts: { ...Type.bodyMd },
  foot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.sm, marginTop: Spacing.sm },
  footMain: { flexShrink: 1, gap: 2 },
  footAside: { alignItems: 'flex-end' },
  money: { fontFamily: MoneyType.fontFamily, fontWeight: Weight.bold, ...MoneyType.large },
  // Platnosť najvyššej ponuky — priamo pod jej sumou, nie na fotke
  // (Rastio, 2.9.2026): kontext („Najvyššia ponuka" nad tým) jednoznačne
  // hovorí, čoho sa odpočet týka, bez kolízie s badge uzávierky inzerátu.
  offerExpiry: { ...Type.caption },
  offerExpiryUrgent: { ...Type.caption, fontWeight: Weight.bold },
  offerExpiryPill: { marginTop: 2 },
  aside: { ...Type.caption, textAlign: 'right' },
});
