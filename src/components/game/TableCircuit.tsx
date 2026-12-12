import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatDuration, getElapsedMs } from '@/domain/gameMath';
import { getCommanderDisplayName } from '@/domain/commanders';
import { initialOf } from '@/domain/initial';
import type { Game, GameParticipant } from '@/domain/types';
import { useTheme } from '@/theme/useTheme';

import { ElapsedText } from './useElapsed';

function initials(displayName: string) {
  return displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => initialOf(part, ''))
    .join('');
}

export function TableCircuit({ game, onPress }: { game: Game; onPress?: () => void }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale > 1.25;
  const formatLabel = game.format === 'other' && game.customFormatName
    ? game.customFormatName
    : t(`formats.${game.format}`);
  const stateLabel = game.status === 'paused' ? t('home.pausedState') : t('home.liveState');
  const stateColor = game.status === 'paused' ? theme.colors.textMuted : theme.colors.coral;
  // Read when the card renders: a label that changed every second would keep VoiceOver busy.
  const accessibilityLabel = `${formatLabel}, ${stateLabel}, ${formatDuration(getElapsedMs(game))}, ${game.participants.map((participant) => participant.displayName).join(', ')}`;

  const participantMeta = (participant: GameParticipant) => {
    if (participant.kind === 'guest') return t('participants.guest');
    return t(`participants.${participant.response}`);
  };

  const responseAccepted = (participant: GameParticipant) => (
    participant.kind === 'guest'
    || participant.response === 'accepted'
    || participant.response === 'organizer'
  );

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.panel,
        { backgroundColor: theme.colors.surface, opacity: pressed ? 0.82 : 1 },
      ]}
    >
      <View style={[styles.topRow, largeText && styles.topRowLarge]}>
        <Text
          maxFontSizeMultiplier={1.35}
          numberOfLines={largeText ? 2 : 1}
          style={[styles.format, { color: theme.colors.text }]}
        >
          {formatLabel}
        </Text>
        <View style={[styles.state, largeText && styles.stateLarge, { backgroundColor: theme.colors.atlas }]}>
          <View style={[styles.stateDot, { backgroundColor: stateColor }]} />
          <Text maxFontSizeMultiplier={1.15} style={[styles.stateText, { color: theme.colors.text }]}>
            {stateLabel}
          </Text>
        </View>
      </View>

      <View style={styles.timeBlock}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.timeLabel, { color: theme.colors.textMuted }]}>
          {t('home.elapsed')}
        </Text>
        <ElapsedText
          status={game.status}
          accumulatedDurationMs={game.accumulatedDurationMs}
          activeSegmentStartedAt={game.activeSegmentStartedAt}
          maxFontSizeMultiplier={1.15}
          numberOfLines={1}
          style={[styles.timer, { color: theme.colors.text }]}
        />
      </View>

      <View style={[styles.divider, { backgroundColor: theme.colors.line }]} />

      <View style={styles.playersHeader}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.playersTitle, { color: theme.colors.text }]}>
          {t('newGame.players')}
        </Text>
        <Text maxFontSizeMultiplier={1.2} style={[styles.playerCount, { color: theme.colors.textMuted }]}>
          {game.participants.length}
        </Text>
      </View>

      <View>
        {game.participants.map((participant, index) => {
          const meta = participantMeta(participant);
          const accepted = responseAccepted(participant);
          const commanderLabel = participant.commanders.map((commander) => getCommanderDisplayName(commander, i18n.language)).join(' · ');

          return (
            <View
              accessibilityLabel={`${participant.displayName}, ${meta}${commanderLabel ? `, ${t('newGame.commanders')}: ${commanderLabel}` : ''}`}
              key={participant.id}
              style={[
                styles.playerRow,
                largeText && styles.playerRowLarge,
                index > 0 && { borderTopColor: theme.colors.line, borderTopWidth: StyleSheet.hairlineWidth },
              ]}
            >
              <View style={[styles.avatar, { backgroundColor: theme.colors.atlas }]}>
                <Text maxFontSizeMultiplier={1} style={[styles.initials, { color: theme.colors.text }]}>
                  {initials(participant.displayName)}
                </Text>
              </View>
              <View style={styles.playerCopy}>
                <Text
                  maxFontSizeMultiplier={1.7}
                  numberOfLines={largeText ? 2 : 1}
                  style={[styles.playerName, { color: theme.colors.text }]}
                >
                  {participant.displayName}
                </Text>
                <Text
                  maxFontSizeMultiplier={1.6}
                  numberOfLines={largeText ? 2 : 1}
                  style={[styles.playerMeta, { color: theme.colors.textMuted }]}
                >
                  {meta}
                </Text>
                {commanderLabel ? (
                  <Text
                    maxFontSizeMultiplier={1.5}
                    numberOfLines={largeText ? 3 : 2}
                    style={[styles.commanderNames, { color: theme.colors.text }]}
                  >
                    {commanderLabel}
                  </Text>
                ) : null}
              </View>
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.responseDot,
                  {
                    backgroundColor: accepted ? theme.colors.success : 'transparent',
                    borderColor: accepted ? theme.colors.success : theme.colors.textMuted,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: '100%',
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  topRow: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  format: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  state: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topRowLarge: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 12,
  },
  stateLarge: {
    alignSelf: 'flex-start',
    minWidth: 140,
  },
  stateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stateText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 0,
  },
  timeBlock: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  timeLabel: {
    width: '100%',
    marginBottom: 4,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  timer: {
    width: '100%',
    fontSize: 48,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.5,
    textAlign: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  playersHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playersTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
  },
  playerCount: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  playerRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  playerRowLarge: {
    minHeight: 72,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  playerCopy: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
  },
  playerName: {
    fontSize: 16,
    fontWeight: '600',
  },
  playerMeta: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '500',
  },
  commanderNames: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  responseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
});
