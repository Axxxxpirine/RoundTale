import { useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';
import { AppIcon } from '@/components/ui/AppIcon';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { Screen } from '@/components/ui/Screen';
import { tableDisplayNames } from '@/domain/gameMath';
import type { GameResult } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { initialOf } from '@/domain/initial';

export default function FinishGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.35;
  const game = useAppStore((state) => state.games.find((item) => item.id === id));
  const user = useAppStore((state) => state.user);
  const finishGame = useAppStore((state) => state.finishGame);
  // A player who declined or detached the game cannot win it (isGameResultValid refuses it).
  const candidates = (game?.participants ?? []).filter((participant) => !['declined', 'detached'].includes(participant.response));
  const [result, setResult] = useState<GameResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const screenOptions = {
    title: t('live.chooseResult'),
    gestureEnabled: true,
    headerLeft: () => <NavigationBackButton fallback={id ? `/game/${id}` : '/(tabs)/games'} mode="close" />,
  } as const;

  if (!game || game.organizerId !== user?.uid || (!saving && !['live', 'paused'].includes(game.status))) return <Screen topInset={false}><Stack.Screen options={screenOptions} /><EmptyState title={t('live.organizerOnly')} /></Screen>;

  const tableNames = tableDisplayNames(game.participants);
  const validSelection = result !== null && (result.type !== 'winner'
    || candidates.some(({ id }) => id === result.winnerParticipantId));
  const confirm = async () => {
    if (!result || !validSelection || saving) return;
    setSaving(true);
    setSaveError(false);
    const succeeded = await finishGame(game.id, result);
    setSaving(false);
    if (succeeded) router.dismissTo(`/game/${game.id}`);
    else setSaveError(true);
  };

  return (
    <Screen topInset={false}>
      <Stack.Screen options={screenOptions} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.title, { color: theme.colors.text, fontFamily: theme.typography.display }]}>{t('live.chooseWinner')}</Text>
      <View style={styles.players}>
        {candidates.map((participant) => {
          const selected = result?.type === 'winner' && result.winnerParticipantId === participant.id;
          return (
            <Pressable key={participant.id} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setResult({ type: 'winner', winnerParticipantId: participant.id })} style={[styles.player, { backgroundColor: selected ? theme.colors.atlas : theme.colors.surface, borderColor: selected ? theme.colors.teal : theme.colors.line }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: theme.colors.background }]}><Text maxFontSizeMultiplier={1.15} style={[styles.initial, { color: theme.colors.teal }]}>{initialOf(participant.displayName)}</Text></View>
              <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.playerName, { color: theme.colors.text }]}>{tableNames.get(participant.id)}</Text>
              <AppIcon name={selected ? 'flag' : 'circle'} size={23} color={selected ? theme.colors.sage : theme.colors.textMuted} />
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.altResults, largeText && styles.altResultsLarge]}>
        {(['draw', 'noContest'] as const).map((type) => {
          const selected = result?.type === type;
          return (
            <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setResult({ type, winnerParticipantId: null })} style={[styles.alt, { backgroundColor: selected ? theme.colors.atlas : 'transparent', borderColor: selected ? theme.colors.teal : theme.colors.line }]}>
              <AppIcon name={type === 'draw' ? 'draw' : 'noContest'} size={22} color={selected ? theme.colors.teal : theme.colors.textMuted} />
              <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.altText, { color: theme.colors.text }]}>{t(`live.${type}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.confirm}><PrimaryButton label={t('live.confirm')} icon="check" loading={saving} disabled={!validSelection} onPress={() => void confirm()} /></View>
      {saveError ? <Text accessibilityRole="alert" style={[styles.saveError, { color: theme.colors.error }]}>{t('live.resultSaveError')}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 24, marginBottom: 16, fontSize: 28, fontWeight: '800', letterSpacing: -0.7 },
  players: { gap: 8 },
  player: { minHeight: 72, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 16, fontWeight: '800' },
  playerName: { flex: 1, fontSize: 17, fontWeight: '700' },
  altResults: { flexDirection: 'row', gap: 12, marginTop: 24 },
  altResultsLarge: { flexDirection: 'column' },
  alt: { flex: 1, minHeight: 80, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 },
  altText: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  confirm: { marginTop: 32 },
  saveError: { marginTop: 10, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
});
