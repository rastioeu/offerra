/**
 * Verejný katalóg. RLS pustí len `status='ACTIVE'` — DRAFT sa sem nemá ako
 * dostať ani omylom, filtrovanie nie je len v `.eq()` v dotaze.
 *
 * Zobrazenie sa prepína medzi ZOZNAMOM a MAPOU. Filter platí pre obe —
 * mapa nie je iná obrazovka, len iný pohľad na tú istú množinu.
 */
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PropertyCard } from '@/components/property-card';
import { PropertyMap } from '@/components/property-map';
import { ReportButton } from '@/components/report-button';

import { AppHeader } from '@/components/app-header';
import { HowItWorksCard } from '@/components/how-it-works-card';
import { SearchBar } from '@/components/search-bar';
import { EmptyState } from '@/components/empty-state';
import { ErrorNote, PropertyCardSkeleton } from '@/components/ui';
import { useFavoriteIds } from '@/hooks/use-favorites';
import { useHints } from '@/hooks/use-hints';
import { useOfferCountdownTick } from '@/hooks/use-offer-countdown-tick';
import { useSession } from '@/hooks/use-session';
import { useProperties } from '@/hooks/use-properties';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';
import { SavedSearches } from '@/components/saved-searches';
import { useTheme } from '@/hooks/use-theme';
import { useTranslation } from '@/i18n';
import type { CatalogSort } from '@/lib/property';
import { EMPTY_FILTER, isFilterEmpty, type CatalogFilter } from '@/lib/search';
import { encodeDemandPrefill, filterToDemandPrefill } from '@/lib/demand-prefill';
import { Spacing, Type, Weight } from '@/theme/tokens';

export default function NehnutelnostiScreen() {
  const palette = useTheme();
  const { t, language } = useTranslation();
  const router = useRouter();
  const [filter, setFilter] = useState<CatalogFilter>(EMPTY_FILTER);
  // Predvolene VŽDY od najnovšieho, nezávisle od filtrov.
  const [sort, setSort] = useState<CatalogSort>('NEWEST');
  const { items, error, reload } = useProperties(filter, sort);
  const [refreshing, setRefreshing] = useState(false);
  const { session } = useSession();
  const myId = session?.user.id;
  const { ids: favorites, toggle } = useFavoriteIds(session?.user.id);
  const { shouldShow, dismiss } = useHints(session?.user.id);
  const [view, setView] = useState<'LIST' | 'MAP'>('LIST');
  // Nahlásenie z podržania prstu na karte. Formulár je ten istý ako inde,
  // len sa otvára odtiaľto — preto stačí držať id, nie druhý formulár.
  const [reporting, setReporting] = useState<string | null>(null);
  useRefreshOnFocus(reload);
  // JEDEN spoločný tikajúci `now` pre celý zoznam kariet — nie jeden
  // interval na kartu (rovnaká zásada ako pri `OfferList`, Rastio,
  // 1.9.2026). Karty ho dostávajú ako prop.
  const now = useOfferCountdownTick((items ?? []).map((i) => i.top_offer_valid_until));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  // Hlavička je pre zoznam aj mapu tá istá — preto premenná, nie dva
  // rozkopírované bloky, ktoré by sa časom rozišli.
  const head = (
    <View style={styles.head}>
      <View style={styles.headRow}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('catalog.title')}</Text>
        <View style={[styles.toggle, { backgroundColor: palette.surfacePressed }]}>
          {(['LIST', 'MAP'] as const).map((v) => (
            <Pressable
              key={v}
              onPress={() => setView(v)}
              accessibilityRole="button"
              accessibilityState={{ selected: view === v }}
              style={[styles.toggleBtn, view === v ? { backgroundColor: palette.surface } : null]}>
              <Text
                style={[
                  styles.toggleText,
                  { color: view === v ? palette.primary : palette.textMuted },
                ]}>
                {v === 'LIST' ? t('catalog.viewList') : t('catalog.viewMap')}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {items ? (
        <Text style={[styles.count, { color: palette.textMuted }]}>
          {items.length === 0
            ? t('catalog.emptyCount')
            : language === 'sk'
              ? t(items.length === 1 ? 'catalog.countOne' : items.length < 5 ? 'catalog.countFew' : 'catalog.countMany', { count: items.length })
              : t(items.length === 1 ? 'catalog.countOne' : 'catalog.countMany', { count: items.length })}
        </Text>
      ) : null}
    </View>
  );

  // PRÁZDNY KATALÓG = VSTUPNÁ BRÁNA K DOPYTU (Rastio, 9.12.2026, A2/A3).
  // Na štarte bude v mnohých krajoch nula inzerátov; kto príde a uvidí
  // prázdno, nevráti sa. Preto každá vetva vedie k dopytu — ten nič
  // nevyžaduje vlastniť — a pri filtri sa doňho prenesie všetko, čo
  // človek už vybral (`demand-prefill.ts`), nič sa nepíše znova.
  // JEDEN prvok pre zoznam aj mapu, aby sa dve kópie časom nerozišli.
  const openDemand = (f: CatalogFilter | null) =>
    router.push(
      f
        ? { pathname: '/dopyt/novy', params: { prefill: encodeDemandPrefill(filterToDemandPrefill(f)) } }
        : '/dopyt/novy'
    );
  const emptyState =
    items?.length === 0 && !error ? (
      filter.onlyFavorites ? (
        <EmptyState
          icon="heart"
          title={t('catalog.favEmptyTitle')}
          body={t('catalog.favEmptyBody')}
          benefit={t('catalog.favEmptyBenefit')}
          actionTitle={t('catalog.favEmptyAction')}
          onAction={() => setFilter({ ...filter, onlyFavorites: null })}
        />
      ) : isFilterEmpty(filter) ? (
        <EmptyState
          icon="house"
          title={t('catalog.emptyTitle')}
          body={t('catalog.emptyBody')}
          benefit={t('catalog.emptyBenefit')}
          actionTitle={t('catalog.createDemand')}
          onAction={() => openDemand(null)}
          secondaryTitle={t('catalog.emptyAction')}
          onSecondary={() => router.push('/pridat')}
        />
      ) : (
        <EmptyState
          icon="magnifyingglass"
          title={t('catalog.emptyTitle')}
          body={
            filter.city
              ? t('catalog.noMatchInPlace', { place: filter.city })
              : t('catalog.noMatchInSelection')
          }
          benefit={t('catalog.noMatchBenefit')}
          actionTitle={t('catalog.createDemand')}
          onAction={() => openDemand(filter)}
          secondaryTitle={t('catalog.noMatchAction')}
          onSecondary={() => setFilter({ ...EMPTY_FILTER })}
        />
      )
    ) : null;

  // Mapa NESMIE byť v ScrollView — posúvanie mapy prstom by si so
  // scrollovaním stránky navzájom kradlo gesto. Preto je to samostatná
  // vetva, ktorá vyplní zvyšok obrazovky.
  if (view === 'MAP') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['left', 'right']}>
        <AppHeader />
        <View style={styles.mapHead}>
          {head}
          <SearchBar filter={filter} onChange={setFilter} sort={sort} onSortChange={setSort} canFavorite={Boolean(myId)} />
          <SavedSearches
            myId={myId}
            filter={filter}
            sort={sort}
            onApply={(f, s2) => {
              setFilter(f);
              setSort(s2);
            }}
          />
          <ErrorNote error={error} />
        </View>
        {/* Prázdna mapa bez slova bola presne ten stav „nestane sa nič" —
            pri nule výsledkov ide namiesto mapy rovnaká výzva ako v zozname. */}
        {emptyState ? (
          <ScrollView contentContainerStyle={styles.scroll}>{emptyState}</ScrollView>
        ) : (
          <PropertyMap
            items={items ?? []}
            onPress={(id) => router.push({ pathname: '/nehnutelnost/[id]', params: { id } })}
          />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['left', 'right']}>
      <AppHeader />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.primary} />}>
        {shouldShow('HOW_IT_WORKS') ? (
          <HowItWorksCard onDismiss={() => dismiss('HOW_IT_WORKS')} />
        ) : null}

        {head}

        <SearchBar filter={filter} onChange={setFilter} sort={sort} onSortChange={setSort} canFavorite={Boolean(myId)} />

        <ErrorNote error={error} />

        {/* Kostry namiesto krúžku — používateľ vidí, ČO sa načítava. */}
        {items === undefined ? (
          <>
            <PropertyCardSkeleton />
            <PropertyCardSkeleton />
          </>
        ) : null}

        {emptyState}

        {items?.map((item) => (
          <PropertyCard
            key={item.id}
            item={item}
            now={now}
            favorite={favorites.has(item.id)}
            // Porovnanie s VLASTNÝM id na klientovi. Cudzí nikdy neuvidí
            // odznak pri cudzom inzeráte — vidí len svoje vlastné.
            mine={Boolean(myId && item.owner_id === myId)}
            onToggleFavorite={session ? () => toggle(item.id) : undefined}
            // Vlastný inzerát sa nahlásiť nedá — ponuka akcie, ktorá by
            // aj tak neprešla, je horšia než jej absencia.
            onReport={
              session && item.owner_id !== session.user.id
                ? () => setReporting(item.id)
                : undefined
            }
          />
        ))}
      </ScrollView>

      {reporting ? (
        <ReportButton
          targetType="PROPERTY"
          targetId={reporting}
          label={t('catalog.reportListing')}
          hideTrigger
          openExternally
          onExternalClose={() => setReporting(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl },
  head: { gap: 2 },
  mapHead: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggle: { flexDirection: 'row', borderRadius: 999, padding: 3, gap: 2 },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 999 },
  toggleText: { ...Type.caption, fontWeight: Weight.semibold },
  title: { ...Type.hero, fontWeight: Weight.bold },
  count: { ...Type.bodyMd },
  spinner: { marginTop: Spacing.xxl },
  empty: { ...Type.body, textAlign: 'center', marginTop: Spacing.xxl },
});
