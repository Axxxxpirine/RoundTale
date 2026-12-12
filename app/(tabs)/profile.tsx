import { useMemo } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatDuration, calculateStats } from '@/domain/gameMath';
import { getCommanderDisplayName } from '@/domain/commanders';
import { usePageLayout } from '@/components/ui/layout';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { CommanderThumbnail } from '@/components/game/CommanderThumbnail';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { initialOf } from '@/domain/initial';

export default function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { twoColumns } = usePageLayout();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.35;
  const user = useAppStore((state) => state.user);
  const games = useAppStore((state) => state.games);
  const uid = user?.uid ?? '';
  const stats = useMemo(() => calculateStats(games, uid), [games, uid]);
  const formatEntries = useMemo(() => Object.entries(stats.formats).sort((a, b) => b[1] - a[1]), [stats]);

  return (
    <Screen size={twoColumns ? 'dashboard' : 'reading'}>
      <View style={[styles.profileHeader, largeText && styles.profileHeaderLarge]}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: theme.colors.atlas, borderColor: theme.colors.line }]}><Text maxFontSizeMultiplier={1.15} style={[styles.avatarText, { color: theme.colors.teal }]}>{initialOf(user?.displayName ?? '')}</Text></View>
        <View accessible accessibilityLabel={`${user?.displayName ?? ''}, @${user?.handle ?? ''}`} style={styles.identity}><Text accessibilityRole="header" maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.name, { color: theme.colors.text, fontFamily: theme.typography.display }]}>{user?.displayName}</Text><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.handle, { color: theme.colors.textMuted }]}>@{user?.handle}</Text></View>
        <Pressable testID="profile-settings" accessibilityRole="button" accessibilityLabel={t('profile.settings')} onPress={() => router.push('/settings')} style={styles.settingsButton}><AppIcon name="settings" size={24} color={theme.colors.text} /></Pressable>
      </View>

      <View style={twoColumns && styles.columns}>
        <View style={twoColumns && styles.column}>
          <View style={[styles.metrics, largeText && styles.metricsLarge, { borderColor: theme.colors.line }]}>
            <Metric value={String(stats.gamesPlayed)} label={t('profile.games')} largeText={largeText} />
            <Metric value={String(stats.wins)} label={t('profile.wins')} largeText={largeText} />
            <Metric value={`${Math.round(stats.winRate * 100)}%`} label={t('profile.winRate')} largeText={largeText} />
          </View>
          <View accessible accessibilityLabel={`${t('profile.playTime')}: ${formatDuration(stats.totalDurationMs)}`} style={[styles.playTime, largeText && styles.playTimeLarge, { backgroundColor: theme.colors.atlas }]}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.playTimeIcon}><AppIcon name="time" size={24} color={theme.colors.teal} /></View>
            <View style={styles.playTimeCopy}><Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.playTimeValue, { color: theme.colors.text }]}>{formatDuration(stats.totalDurationMs)}</Text><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.playTimeLabel, { color: theme.colors.textMuted }]}>{t('profile.playTime')}</Text></View>
          </View>

          <SectionHeader title={t('profile.favoriteCommander')} />
          <View style={[styles.favoriteCard, { backgroundColor: theme.colors.surface }]}>
            {stats.favoriteCommander ? <CommanderThumbnail commander={stats.favoriteCommander} width={44} /> : <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.favoritePlaceholder, { backgroundColor: theme.colors.atlas }]}><AppIcon name="archive" size={22} color={theme.colors.textMuted} /></View>}
            <View style={styles.favoriteCopy}>
              <Text maxFontSizeMultiplier={1.5} numberOfLines={3} style={[styles.favorite, { color: theme.colors.text }]}>{stats.favoriteCommander ? getCommanderDisplayName(stats.favoriteCommander, i18n.language) : t('profile.noCommander')}</Text>
              <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.favoriteMeta, { color: theme.colors.textMuted }]}>{stats.favoriteFormat ? t(`formats.${stats.favoriteFormat}`) : '—'} · {t('profile.favoriteFormat')}</Text>
            </View>
          </View>
        </View>
        <View style={twoColumns && styles.column}>
          <SectionHeader title={t('profile.formats')} />
          {formatEntries.map(([format, count]) => {
            const ratio = stats.gamesPlayed === 0 ? 0 : count / stats.gamesPlayed;
            return (
              <View accessible accessibilityLabel={`${t(`formats.${format}`)}: ${count}`} key={format} style={styles.formatRow}>
                <View style={styles.formatLabelRow}><Text maxFontSizeMultiplier={1.5} style={[styles.formatName, { color: theme.colors.text }]}>{t(`formats.${format}`)}</Text><Text maxFontSizeMultiplier={1.3} style={[styles.formatCount, { color: theme.colors.textMuted }]}>{count}</Text></View>
                <View style={[styles.track, { backgroundColor: theme.colors.surface }]}><View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: theme.colors.teal }]} /></View>
              </View>
            );
          })}
        </View>
      </View>
    </Screen>
  );
}

function Metric({ value, label, largeText }: { value: string; label: string; largeText: boolean }) {
  const theme = useTheme();
  return <View accessible accessibilityLabel={`${label}: ${value}`} style={[styles.metric, largeText && styles.metricLarge]}><Text maxFontSizeMultiplier={1.3} style={[styles.metricValue, { color: theme.colors.text }]}>{value}</Text><Text maxFontSizeMultiplier={1.5} style={[styles.metricLabel, { color: theme.colors.textMuted }]}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  columns: { width: '100%', flexDirection: 'row', justifyContent: 'space-between' },
  column: { width: '48%' },
  profileHeader: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 16 },
  profileHeaderLarge: { minHeight: 136, alignItems: 'flex-start', paddingVertical: 16 },
  avatar: { width: 60, height: 60, borderRadius: 30, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 24, fontWeight: '800' },
  identity: { flex: 1, minWidth: 0, justifyContent: 'center' },
  name: { fontSize: 27, fontWeight: '800', letterSpacing: -0.7 },
  handle: { fontSize: 14, marginTop: 4 },
  settingsButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  metrics: { minHeight: 110, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  metricsLarge: { flexDirection: 'column', paddingVertical: 8 },
  metric: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  metricLarge: { width: '100%', minHeight: 84, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 12 },
  metricValue: { fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  metricLabel: { fontSize: 12, textAlign: 'center' },
  playTime: { marginTop: 24, minHeight: 88, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 16 },
  playTimeLarge: { alignItems: 'flex-start' },
  playTimeIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  playTimeCopy: { flex: 1, minWidth: 0, justifyContent: 'center' },
  playTimeValue: { fontSize: 21, fontWeight: '800', fontVariant: ['tabular-nums'] },
  playTimeLabel: { fontSize: 12, marginTop: 4 },
  favoriteCard: { minHeight: 86, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  favoritePlaceholder: { width: 44, height: 61, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  favoriteCopy: { flex: 1, minWidth: 0 },
  favorite: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  favoriteMeta: { fontSize: 13, marginTop: 5 },
  formatRow: { marginBottom: 16 },
  formatLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 8 },
  formatName: { fontSize: 15, fontWeight: '600' },
  formatCount: { fontSize: 14, fontVariant: ['tabular-nums'] },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3 },
});
