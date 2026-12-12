import { memo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatDuration, tableDisplayNames } from '@/domain/gameMath';
import type { Game } from '@/domain/types';
import { AppIcon } from '@/components/ui/AppIcon';
import { useTheme } from '@/theme/useTheme';
import { formatDate } from '@/domain/dateFormat';
import { useElapsed } from './useElapsed';

function GameRowView({ game, onPress, selected }: { game: Game; onPress: () => void; selected?: boolean }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.35;
  const duration = formatDuration(useElapsed(game));
  const winner = game.result?.type === 'winner'
    ? tableDisplayNames(game.participants).get(game.result.winnerParticipantId ?? '')
    : null;
  const result = game.status === 'live'
    ? t('home.liveState')
    : game.status === 'paused'
      ? t('home.pausedState')
      : winner
        ? t('games.winner', { name: winner })
        : game.result?.type === 'draw'
          ? t('games.draw')
          : t('games.noContest');
  const date = new Date(game.playedAt);
  const day = formatDate(i18n.language, { day: '2-digit' }, date);
  const month = formatDate(i18n.language, { month: 'short' }, date).replace('.', '').toUpperCase();
  const fullDate = formatDate(i18n.language, { dateStyle: 'long' }, date);
  const formatLabel = game.format === 'other' && game.customFormatName ? game.customFormatName : t(`formats.${game.format}`);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={selected === undefined ? {} : { selected }}
      accessibilityLabel={`${fullDate}, ${formatLabel}, ${duration}, ${result}`}
      onPress={onPress}
      style={({ pressed }) => [styles.root, selected && [styles.selected, { backgroundColor: theme.colors.atlas }], largeText && styles.rootLarge, { borderColor: theme.colors.line, opacity: pressed ? 0.7 : 1 }]}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.dateMark, { backgroundColor: theme.colors.atlas }]}>
        <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.day, { color: theme.colors.text }]}>{day}</Text>
        <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.month, { color: theme.colors.textMuted }]}>{month}</Text>
      </View>
      <View style={styles.body}>
        <Text maxFontSizeMultiplier={1.5} numberOfLines={largeText ? 2 : 1} style={[styles.format, { color: theme.colors.text }]}>{formatLabel}</Text>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.meta, { color: theme.colors.textMuted }]}>
          {formatDate(i18n.language, { year: 'numeric' }, game.playedAt)} · {duration}
        </Text>
        <Text maxFontSizeMultiplier={1.4} numberOfLines={largeText ? 2 : 1} style={[styles.result, { color: winner ? theme.colors.sage : game.status === 'live' ? theme.colors.coral : theme.colors.textMuted }]}>{result}</Text>
      </View>
      {selected === undefined && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.chevron}>
        <AppIcon name="chevron" size={21} color={theme.colors.textMuted} />
      </View>}
    </Pressable>
  );
}

// A defined selection means taps target the detail pane. A resize can
// change that action even when the game object is unchanged.
export const GameRow = memo(GameRowView, (a, b) => a.game === b.game && a.selected === b.selected);

const styles = StyleSheet.create({
  root: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  selected: { borderRadius: 14, paddingHorizontal: 10 },
  rootLarge: { minHeight: 104, alignItems: 'flex-start' },
  dateMark: { width: 52, height: 52, flexShrink: 0, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  day: { fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  month: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  body: { minWidth: 0, flex: 1, gap: 4 },
  format: { fontSize: 17, fontWeight: '700' },
  meta: { fontSize: 13, fontVariant: ['tabular-nums'] },
  result: { fontSize: 13, fontWeight: '600' },
  chevron: { width: 24, minHeight: 44, flexShrink: 0, alignItems: 'flex-end', justifyContent: 'center' },
});
