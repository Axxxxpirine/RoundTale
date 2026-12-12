import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { canPairCommanders, getCommanderDisplayName, getCommanderLimit, needsBackgroundChooser, normalizeCommanders } from '@/domain/commanders';
import type { CommanderRef, GameFormat } from '@/domain/types';
import { baseLanguage } from '@/i18n/locales';
import { cachedPairingRules, searchCommanders } from '@/services/scryfall';
import { useTheme } from '@/theme/useTheme';
import { AppIcon } from '@/components/ui/AppIcon';
import { CommanderThumbnail } from './CommanderThumbnail';

interface CommanderPickerProps {
  format: GameFormat;
  value: CommanderRef[];
  onChange: (commanders: CommanderRef[]) => void;
}

export function CommanderPicker({ format, value, onChange }: CommanderPickerProps) {
  const { t, i18n } = useTranslation();
  const includeFrench = baseLanguage(i18n.language) === 'fr';
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const [resultsWidth, setResultsWidth] = useState(0);
  const grid = resultsWidth >= 480 && fontScale < 1.3;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CommanderRef[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [secondSlotEnabled, setSecondSlotEnabled] = useState(format === 'commander' && value.length > 1);
  const formatLimit = getCommanderLimit(format);
  const visibleLimit = format === 'commander' && !secondSlotEnabled ? 1 : formatLimit;
  const commanderFormat = format === 'brawl' ? 'brawl' : 'commander';

  useEffect(() => {
    setResults([]);
    setFailed(false);
    setCompleted(false);
    setStale(false);
    setSearching(false);
    if (visibleLimit === 0 || query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      void searchCommanders(query, commanderFormat, controller.signal, includeFrench)
        .then((response) => {
          if (controller.signal.aborted) return;
          setResults(response.commanders);
          setStale(response.stale);
          setCompleted(true);
        })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); })
        // An aborted search must not hide the spinner of the one that replaced it.
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [attempt, commanderFormat, includeFrench, query, visibleLimit]);

  useEffect(() => {
    const normalized = normalizeCommanders(format, value);
    if (normalized.length !== value.length) onChange(normalized);
    setSecondSlotEnabled(format === 'commander' && normalized.length > 1);
    setQuery('');
    setResults([]);
  }, [format]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (value.length === 0 && secondSlotEnabled) setSecondSlotEnabled(false);
  }, [secondSlotEnabled, value.length]);

  if (formatLimit === 0) return null;

  const primary = value[0];
  const rules = primary ? cachedPairingRules(primary.id) : undefined;
  const options = results.filter((card) => {
    if (value.some(({ id }) => card.id === id)) return false;
    if (format !== 'commander') return true;
    const candidate = cachedPairingRules(card.id);
    if (!primary) return !needsBackgroundChooser(candidate);
    return !rules || !candidate || canPairCommanders(primary, card, rules, candidate);
  });
  const remove = (id: string) => {
    const remaining = value.filter((item) => item.id !== id);
    const [only] = remaining;
    if (only && needsBackgroundChooser(cachedPairingRules(only.id))) onChange([]);
    else onChange(remaining);
    setSecondSlotEnabled(false);
    setQuery('');
  };

  return (
    <View>
      <Text maxFontSizeMultiplier={1.5} style={[styles.slotCount, { color: theme.colors.textMuted }]}>{t('newGame.commanderSlots', { count: value.length, limit: visibleLimit })}</Text>
      {value.map((commander) => {
        const displayName = getCommanderDisplayName(commander, i18n.language);
        return (
          <Pressable key={commander.id} accessibilityRole="button" accessibilityLabel={t('newGame.removeCommander', { name: displayName })} onPress={() => remove(commander.id)} style={[styles.selected, { backgroundColor: theme.colors.atlas }]}>
            <CommanderThumbnail commander={commander} width={32} />
            <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.name, { color: theme.colors.text }]}>{displayName}</Text>
            <AppIcon name="closeCircle" size={22} color={theme.colors.textMuted} />
          </Pressable>
        );
      })}
      {format === 'commander' && value.length === 1 && !secondSlotEnabled && rules?.length !== 0 ? (
        <Pressable testID="add-second-commander" accessibilityRole="button" accessibilityHint={t('newGame.secondCommanderHelp')} onPress={() => setSecondSlotEnabled(true)} style={[styles.secondSlotButton, { borderColor: theme.colors.line }]}>
          <AppIcon name="add" size={21} color={theme.colors.teal} />
          <Text maxFontSizeMultiplier={1.5} style={[styles.secondSlotText, { color: theme.colors.text }]}>{t('newGame.addSecondCommander')}</Text>
        </Pressable>
      ) : null}
      {format === 'commander' && secondSlotEnabled && value.length < 2 ? <Text maxFontSizeMultiplier={1.5} style={[styles.secondSlotHelp, { color: theme.colors.textMuted }]}>{t('newGame.secondCommanderHelp')}</Text> : null}
      {value.length < visibleLimit ? (
        <View>
          <TextInput accessibilityLabel={t('newGame.commanderSearch')} value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={Keyboard.dismiss} placeholder={t('newGame.commanderSearch')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: failed ? theme.colors.error : theme.colors.line }]} />
          {searching ? <ActivityIndicator style={styles.spinner} color={theme.colors.teal} /> : null}
          {failed ? <View style={styles.feedback}><Text accessibilityRole="alert" style={[styles.feedbackText, { color: theme.colors.error }]}>{t('newGame.commanderSearchError')}</Text><Pressable accessibilityRole="button" onPress={() => setAttempt((current) => current + 1)} style={styles.retry}><Text style={[styles.retryText, { color: theme.colors.teal }]}>{t('common.retry')}</Text></Pressable></View> : null}
          {stale ? <Text accessibilityLiveRegion="polite" style={[styles.feedbackText, { color: theme.colors.textMuted }]}>{t('newGame.commanderOfflineCache')}</Text> : null}
          {completed && !searching && !failed && options.length === 0 ? <Text accessibilityLiveRegion="polite" style={[styles.feedbackText, { color: theme.colors.textMuted }]}>{t('newGame.commanderNoResults')}</Text> : null}
          <View onLayout={({ nativeEvent }) => setResultsWidth(nativeEvent.layout.width)} style={grid && styles.grid}>
            {options.map((item) => {
              const displayName = getCommanderDisplayName(item, i18n.language);
              return (
                <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={t('newGame.selectCommander', { name: displayName })} onPress={() => { Keyboard.dismiss(); onChange(normalizeCommanders(format, [...value, item])); setQuery(''); setResults([]); }} style={[styles.result, grid && styles.gridResult, { borderColor: theme.colors.line }]}>
                  <CommanderThumbnail commander={item} width={grid ? 44 : 36} />
                  <Text maxFontSizeMultiplier={1.5} numberOfLines={grid ? 3 : 2} style={[styles.name, { color: theme.colors.text }]}>{displayName}</Text>
                  <AppIcon name="add" size={22} color={theme.colors.teal} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slotCount: { marginBottom: 10, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  selected: { minHeight: 56, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 },
  name: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingRight: 48, fontSize: 16 },
  spinner: { position: 'absolute', right: 16, top: 16 },
  feedback: { marginTop: 8 },
  feedbackText: { marginTop: 8, fontSize: 13, lineHeight: 18 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  retryText: { fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridResult: { width: '48%' },
  result: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  secondSlotButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, marginTop: 4 },
  secondSlotText: { flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  secondSlotHelp: { marginBottom: 10, fontSize: 13, lineHeight: 18 },
});
