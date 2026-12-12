import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GameDetail } from '@/components/game/GameDetail';
import { GameRow } from '@/components/game/GameRow';
import { centeredColumn, pageWidths, usePageLayout } from '@/components/ui/layout';
import { AppIcon } from '@/components/ui/AppIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { countHistoryFilters, EMPTY_HISTORY_FILTERS, filterHistory, getHistoryPlayers, type HistoryFilters, type HistoryOutcome, type HistoryPeriod } from '@/domain/historyFilters';
import { getCommanderDisplayName, getCommanderIdentityKey } from '@/domain/commanders';
import { GAME_FORMATS, type CommanderRef } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

type Choice<T extends string> = { value: T | null; label: string };

export default function GamesScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { gutter, splitHistory } = usePageLayout();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_HISTORY_FILTERS);
  const [draft, setDraft] = useState<HistoryFilters>(EMPTY_HISTORY_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const games = useAppStore((state) => state.games);
  const friends = useAppStore((state) => state.friends);
  const user = useAppStore((state) => state.user);
  const filtered = useMemo(() => filterHistory(games, filters, user?.uid), [filters, games, user?.uid]);
  // Live games always open on the full table, outside the tab navigator.
  const detail = splitHistory
    ? filtered.find((item) => item.status === 'completed' && item.id === selectedId) ?? filtered.find((item) => item.status === 'completed')
    : undefined;
  const activeCount = countHistoryFilters(filters);
  // Counted only while the filter sheet is open: the list itself uses `filtered`.
  const draftCount = useMemo(() => filterOpen ? filterHistory(games, draft, user?.uid).length : 0, [draft, filterOpen, games, user?.uid]);
  const players = useMemo(() => filterOpen ? getHistoryPlayers(games, friends, user) : [], [filterOpen, games, friends, user]);
  const commanders = useMemo(() => {
    if (!filterOpen) return [];
    const byId = new Map<string, CommanderRef>();
    for (const commander of games.flatMap((game) => game.participants.flatMap((participant) => participant.commanders))) byId.set(getCommanderIdentityKey(commander), commander);
    return [...byId.values()].sort((a, b) => getCommanderDisplayName(a, i18n.language).localeCompare(getCommanderDisplayName(b, i18n.language), i18n.language));
  }, [filterOpen, games, i18n.language]);

  const openFilters = () => { setDraft(filters); setFilterOpen(true); };
  const apply = () => { setFilters(draft); setFilterOpen(false); };
  const reset = () => { setDraft(EMPTY_HISTORY_FILTERS); setFilters(EMPTY_HISTORY_FILTERS); setFilterOpen(false); };

  const renderChoices = <T extends string>(choices: Choice<T>[], value: T | null, onChange: (value: T | null) => void) => (
    <View accessibilityRole="radiogroup" style={styles.choices}>{choices.map((choice) => {
      const selected = choice.value === value;
      return <Pressable key={choice.value ?? 'any'} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => onChange(choice.value)} style={[styles.choice, { backgroundColor: selected ? theme.colors.atlas : theme.colors.surface, borderColor: selected ? theme.colors.teal : theme.colors.lineStrong }]}><Text maxFontSizeMultiplier={1.5} style={[styles.choiceText, { color: theme.colors.text }]}>{choice.label}</Text></Pressable>;
    })}</View>
  );

  return (
    <>
      <SafeAreaView edges={['left', 'right']} style={styles.history}>
        <FlatList
          style={[styles.list, detail && styles.splitList, { backgroundColor: theme.colors.background, borderColor: theme.colors.line }]}
          data={filtered}
          keyExtractor={(game) => game.id}
          renderItem={({ item }) => detail && item.status === 'completed'
            ? <GameRow game={item} selected={item.id === detail.id} onPress={() => setSelectedId(item.id)} />
            : <GameRow game={item} onPress={() => router.push(`/game/${item.id}`)} />}
          ListHeaderComponent={<Pressable testID="history-open-filters" accessibilityRole="button" accessibilityLabel={t('games.filtersActive', { count: activeCount })} onPress={openFilters} style={[styles.filterButton, { backgroundColor: activeCount ? theme.colors.atlas : theme.colors.surface, borderColor: activeCount ? theme.colors.teal : theme.colors.lineStrong }]}><AppIcon name="filter" size={21} color={theme.colors.teal} /><Text maxFontSizeMultiplier={1.5} style={[styles.filterLabel, { color: theme.colors.text }]}>{t('games.filters')}{activeCount ? ` · ${activeCount}` : ''}</Text><AppIcon name="chevron" size={18} color={theme.colors.textMuted} /></Pressable>}
          ListEmptyComponent={<EmptyState title={t('games.empty')} />}
          contentContainerStyle={[styles.listContent, { paddingHorizontal: detail ? 20 : gutter }, filtered.length === 0 && styles.emptyContent]}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        />
        {detail && <View style={styles.detail}><GameDetail key={detail.id} id={detail.id} embedded /></View>}
      </SafeAreaView>
      <Modal animationType="slide" presentationStyle="pageSheet" visible={filterOpen} onRequestClose={() => setFilterOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modal, { backgroundColor: theme.colors.background }]}>
          <View style={[styles.modalHeader, { borderColor: theme.colors.line }]}><Pressable testID="history-filter-cancel" accessibilityRole="button" onPress={() => setFilterOpen(false)} style={styles.headerAction}><Text maxFontSizeMultiplier={1.25} style={[styles.headerActionText, { color: theme.colors.coral }]}>{t('common.cancel')}</Text></Pressable><Text accessibilityRole="header" maxFontSizeMultiplier={1.25} numberOfLines={2} style={[styles.modalTitle, { color: theme.colors.text }]}>{t('games.filters')}</Text><Pressable accessibilityRole="button" onPress={reset} style={styles.headerAction}><Text maxFontSizeMultiplier={1.25} style={[styles.headerActionText, { color: theme.colors.coral }]}>{t('games.reset')}</Text></Pressable></View>
          <ScrollView contentContainerStyle={styles.modalContent} showsVerticalScrollIndicator={false}>
            <SectionHeader title={t('newGame.format')} />
            {renderChoices([{ value: null, label: t('games.any') }, ...GAME_FORMATS.map((format) => ({ value: format, label: t(`formats.${format}`) }))], draft.format, (format) => setDraft((current) => ({ ...current, format })))}
            <SectionHeader title={t('games.player')} />
            {renderChoices([{ value: null, label: t('games.any') }, ...players], draft.player, (player) => setDraft((current) => ({ ...current, player })))}
            {commanders.length ? <><SectionHeader title={t('games.commanderFilter')} />{renderChoices([{ value: null, label: t('games.any') }, ...commanders.map((commander) => ({ value: getCommanderIdentityKey(commander), label: getCommanderDisplayName(commander, i18n.language) }))], draft.commanderId, (commanderId) => setDraft((current) => ({ ...current, commanderId })))}</> : null}
            <SectionHeader title={t('games.outcome')} />
            {renderChoices<HistoryOutcome>(
              [{ value: 'all', label: t('games.any') }, { value: 'won', label: t('games.won') }],
              draft.outcome,
              (outcome) => setDraft((current) => ({ ...current, outcome: outcome ?? 'all' })),
            )}
            <SectionHeader title={t('games.period')} />
            {renderChoices<HistoryPeriod>(
              [{ value: 'all', label: t('games.any') }, { value: '30d', label: t('games.last30') }, { value: '90d', label: t('games.last90') }, { value: '365d', label: t('games.last365') }],
              draft.period,
              (period) => setDraft((current) => ({ ...current, period: period ?? 'all' })),
            )}
          </ScrollView>
          <View style={[styles.modalFooter, { borderColor: theme.colors.line }]}><PrimaryButton label={t('games.showResults', { count: draftCount })} icon="check" onPress={apply} /></View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  history: { flex: 1, flexDirection: 'row' },
  list: { flex: 1 },
  splitList: { flex: 0.9, borderRightWidth: StyleSheet.hairlineWidth },
  detail: { flex: 1.2, minWidth: 0 },
  listContent: { ...centeredColumn(pageWidths.reading), paddingBottom: 64 },
  emptyContent: { flexGrow: 1 },
  filterButton: { minHeight: 52, marginTop: 12, marginBottom: 14, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  filterLabel: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700' },
  modal: { flex: 1 },
  modalHeader: { minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center' },
  headerAction: { minWidth: 68, maxWidth: '34%', minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  headerActionText: { textAlign: 'center', fontSize: 16, fontWeight: '600' },
  modalTitle: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: '700', textAlign: 'center' },
  modalContent: { paddingHorizontal: 20, paddingBottom: 32 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, maxWidth: '100%', borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  choiceText: { fontSize: 13, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
  modalFooter: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
});
