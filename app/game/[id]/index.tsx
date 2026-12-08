import { useEffect, useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { LiveGameTracker } from '@/components/game/LiveGameTracker';
import { CommanderThumbnail } from '@/components/game/CommanderThumbnail';
import { AppIcon } from '@/components/ui/AppIcon';
import { formatDuration } from '@/domain/gameMath';
import { getCommanderDisplayName } from '@/domain/commanders';
import { EmptyState } from '@/components/ui/EmptyState';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { initialOf } from '@/domain/initial';
import { firebaseEnabled, subscribeRemoteGameCorrections } from '@/services/firebase/client';
import { formatDate } from '@/domain/dateFormat';

export default function GameDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const largeText = fontScale >= 1.35;
  const stackInviteActions = width < 430 || largeText;
  const game = useAppStore((state) => state.games.find((item) => item.id === id));
  const user = useAppStore((state) => state.user);
  const pause = useAppStore((state) => state.pauseGame);
  const resume = useAppStore((state) => state.resumeGame);
  const respondGameInvite = useAppStore((state) => state.respondGameInvite);
  const rate = useAppStore((state) => state.rateGame);
  const detach = useAppStore((state) => state.detachGame);
  const replaceGameCorrections = useAppStore((state) => state.replaceGameCorrections);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState(false);

  useEffect(() => {
    if (!firebaseEnabled || !id || user?.uid === 'user-joey') return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    // Leaving the screen before the listener is ready must still close it.
    void subscribeRemoteGameCorrections(id, (corrections) => { if (active) replaceGameCorrections(id, corrections); })
      .then((listener) => { if (active) unsubscribe = listener; else listener(); })
      .catch(() => undefined);
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [id, replaceGameCorrections, user?.uid]);

  if (!game) {
    return <Screen topInset={false}><Stack.Screen options={{ title: t('games.title'), headerLeft: () => <NavigationBackButton fallback="/(tabs)/games" /> }} /><EmptyState title={t('games.empty')} /></Screen>;
  }

  const winner = game.result?.type === 'winner' ? game.participants.find((participant) => participant.id === game.result?.winnerParticipantId) : null;
  const ownParticipant = game.participants.find((participant) => participant.userId === user?.uid);
  const ownRating = user ? game.ratingsByUser[user.uid] : undefined;
  const resultLabel = winner ? t('games.winner', { name: winner.displayName }) : game.result?.type === 'draw' ? t('games.draw') : t('games.noContest');
  const isActive = game.status === 'live' || game.status === 'paused';
  const isOrganizer = game.organizerId === user?.uid;
  const pendingInvite = ownParticipant?.response === 'pending';

  const answerInvite = async (accept: boolean) => {
    setInviteBusy(true);
    setInviteError(false);
    const succeeded = await respondGameInvite(game.id, accept);
    setInviteBusy(false);
    if (!succeeded) {
      setInviteError(true);
      return;
    }
    if (!accept) router.dismissTo('/(tabs)/games');
  };

  const confirmDetach = () => Alert.alert(t('games.detachTitle'), t('games.detachBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('games.detachConfirm'),
      style: 'destructive',
      onPress: () => {
        void detach(game.id).then((succeeded) => {
          if (succeeded) router.dismissTo('/(tabs)/games');
        });
      },
    },
  ]);

  const submitOwnRating = async (score: number) => {
    setRatingBusy(true);
    setRatingError(false);
    const succeeded = await rate(game.id, score);
    setRatingBusy(false);
    if (!succeeded) setRatingError(true);
  };

  return (
    <Screen topInset={false}>
      <Stack.Screen options={{ title: t(`formats.${game.format}`), headerLeft: () => <NavigationBackButton fallback="/(tabs)/games" /> }} />
      {pendingInvite ? (
        <View style={[styles.invitePanel, { backgroundColor: theme.colors.atlas, borderColor: theme.colors.teal }]}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.inviteTitle, { color: theme.colors.text }]}>{t('live.inviteTitle')}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[styles.inviteBody, { color: theme.colors.textMuted }]}>{t('live.inviteBody')}</Text>
          <View style={[styles.inviteActions, stackInviteActions && styles.inviteActionsLarge]}>
            <PrimaryButton tone="secondary" label={t('live.declineInvite')} icon="close" disabled={inviteBusy} onPress={() => void answerInvite(false)} compact style={styles.control} />
            <PrimaryButton label={t('live.acceptInvite')} icon="check" loading={inviteBusy} onPress={() => void answerInvite(true)} compact style={styles.control} />
          </View>
          {inviteError ? <Text accessibilityRole="alert" style={[styles.inviteError, { color: theme.colors.error }]}>{t('live.inviteError')}</Text> : null}
        </View>
      ) : null}
      {isActive ? (
        <>
          <LiveGameTracker game={game} editable={isOrganizer} />
          {isOrganizer ? (
            <View style={[styles.controlRow, styles.activeControls, largeText && styles.controlRowLarge]}>
              <PrimaryButton
                tone="secondary"
                label={game.status === 'live' ? t('live.pause') : t('live.resume')}
                icon={game.status === 'live' ? 'pause' : 'play'}
                onPress={() => game.status === 'live' ? pause(game.id) : resume(game.id)}
                compact
                style={styles.control}
              />
              <PrimaryButton label={t('live.finish')} icon="flag" onPress={() => router.push(`/game/${game.id}/finish`)} compact style={styles.control} />
            </View>
          ) : null}
        </>
      ) : (
        <View style={[styles.resultHero, { backgroundColor: theme.colors.atlas, borderColor: theme.colors.line }]}>
          <AppIcon name={winner ? 'flag' : game.result?.type === 'draw' ? 'draw' : 'noContest'} size={31} color={winner ? theme.colors.sage : theme.colors.textMuted} />
          <Text maxFontSizeMultiplier={1.5} style={[styles.resultTitle, { color: theme.colors.text }]}>{resultLabel}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[styles.resultMeta, { color: theme.colors.textMuted }]}>{formatDate(i18n.language, { dateStyle: 'long' }, game.playedAt)} · {formatDuration(game.accumulatedDurationMs)}</Text>
          {game.organizerId === user?.uid ? <Pressable accessibilityRole="button" onPress={() => router.push(`/game/${game.id}/edit`)} style={styles.editResult}><Text maxFontSizeMultiplier={1.5} style={[styles.editResultText, { color: theme.colors.teal }]}>{t('editGame.action')}</Text></Pressable> : null}
        </View>
      )}

      {!isActive ? (
        <>
          <SectionHeader title={t('newGame.players')} />
          {game.participants.map((participant) => (
            <View accessible accessibilityLabel={`${participant.displayName}, ${participant.kind === 'guest' ? t('participants.guest') : t(`participants.${participant.response}`)}${participant.commanders.length ? `, ${t('newGame.commanders')}: ${participant.commanders.map((commander) => getCommanderDisplayName(commander, i18n.language)).join(', ')}` : ''}${game.result?.winnerParticipantId === participant.id ? `, ${resultLabel}` : ''}`} key={participant.id} style={[styles.participant, { borderColor: theme.colors.line }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: theme.colors.surface }]}><Text maxFontSizeMultiplier={1.15} style={[styles.initial, { color: theme.colors.teal }]}>{initialOf(participant.displayName)}</Text></View>
              <View style={styles.participantBody}>
                <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.participantName, { color: theme.colors.text }]}>{participant.displayName}</Text>
                <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.participantMeta, { color: theme.colors.textMuted }]}>{participant.kind === 'guest' ? t('participants.guest') : t(`participants.${participant.response}`)}</Text>
                {participant.commanders.length ? (
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.commanderList}>
                    {participant.commanders.map((commander) => (
                      <View key={commander.id} style={[styles.commanderItem, { backgroundColor: theme.colors.atlas }]}>
                        <CommanderThumbnail commander={commander} width={24} />
                        <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.commanderText, { color: theme.colors.text }]}>{getCommanderDisplayName(commander, i18n.language)}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
              {game.result?.winnerParticipantId === participant.id ? <AppIcon name="flag" size={21} color={theme.colors.sage} /> : null}
            </View>
          ))}
        </>
      ) : null}

      {!isActive && !pendingInvite && ownParticipant && ['organizer', 'accepted'].includes(ownParticipant.response) ? (
        <>
          <SectionHeader title={t('live.rate')} />
          <Text maxFontSizeMultiplier={1.5} style={[styles.rateHelp, { color: theme.colors.textMuted }]}>{t('live.rateHelp')}</Text>
          <View accessibilityRole="radiogroup" style={styles.stars}>
            {[1, 2, 3, 4, 5].map((score) => (
              <Pressable key={score} accessibilityRole="radio" accessibilityLabel={`${score}/5`} accessibilityState={{ checked: ownRating === score, disabled: ownRating !== undefined || ratingBusy, busy: ratingBusy }} disabled={ownRating !== undefined || ratingBusy} onPress={() => void submitOwnRating(score)} style={[styles.starButton, (ownRating !== undefined || ratingBusy) && styles.starButtonDisabled]}>
                <AppIcon name={ownRating !== undefined && score <= ownRating ? 'star' : 'starEmpty'} size={32} color={ownRating !== undefined ? theme.colors.textMuted : theme.colors.coral} />
              </Pressable>
            ))}
          </View>
          {ratingError ? <Text accessibilityRole="alert" style={[styles.ratingError, { color: theme.colors.error }]}>{t('live.ratingError')}</Text> : null}
          {ownRating !== undefined ? <Text accessibilityLiveRegion="polite" style={[styles.ratingSubmitted, { color: theme.colors.success }]}>{t('live.ratingSubmitted', { score: ownRating })}</Text> : null}
          <Text style={[styles.aggregate, { color: theme.colors.textMuted }]}>
            {game.rating.visible
              ? t('games.ratingVisible', { average: game.rating.average, count: game.rating.count })
              : t('games.ratingHidden', { count: game.rating.count })}
          </Text>
          {game.organizerId !== user?.uid ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('games.detach')} onPress={confirmDetach} style={styles.detach}>
              <Text style={[styles.detachText, { color: theme.colors.error }]}>{t('games.detach')}</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      {!isActive && (game.corrections?.length ?? 0) > 0 ? (
        <>
          <SectionHeader title={t('corrections.title')} />
          <Text maxFontSizeMultiplier={1.5} style={[styles.correctionHelp, { color: theme.colors.textMuted }]}>{t('corrections.help')}</Text>
          {(game.corrections ?? []).map((correction) => (
            <View accessible accessibilityLabel={`${formatDate(i18n.language, { dateStyle: 'long', timeStyle: 'short' }, correction.correctedAt)}. ${correction.fields.map((field) => t(`corrections.fields.${field}`)).join(', ')}`} key={correction.id} style={[styles.correctionRow, { borderColor: theme.colors.line }]}>
              <View style={styles.correctionBody}>
                <Text maxFontSizeMultiplier={1.5} style={[styles.correctionDate, { color: theme.colors.text }]}>{formatDate(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }, correction.correctedAt)}</Text>
                <Text maxFontSizeMultiplier={1.5} style={[styles.correctionFields, { color: theme.colors.textMuted }]}>{correction.fields.map((field) => t(`corrections.fields.${field}`)).join(' · ')}</Text>
              </View>
              <Text maxFontSizeMultiplier={1.3} style={[styles.revision, { color: theme.colors.textMuted }]}>v{correction.revision}</Text>
            </View>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  invitePanel: { marginTop: 16, borderWidth: 1, borderRadius: 16, padding: 16 },
  inviteTitle: { fontSize: 20, fontWeight: '800' },
  inviteBody: { marginTop: 6, fontSize: 14, lineHeight: 20 },
  inviteActions: { marginTop: 16, flexDirection: 'row', gap: 12 },
  inviteActionsLarge: { flexDirection: 'column' },
  inviteError: { marginTop: 10, fontSize: 13, fontWeight: '600' },
  controlRow: { flexDirection: 'row', gap: 12 },
  activeControls: { marginTop: 12 },
  controlRowLarge: { flexDirection: 'column' },
  control: { flex: 1 },
  resultHero: { minHeight: 190, marginTop: 16, borderTopWidth: 1, borderBottomWidth: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  resultTitle: { fontSize: 28, fontWeight: '800', textAlign: 'center', letterSpacing: -0.7 },
  resultMeta: { fontSize: 14, textAlign: 'center', fontVariant: ['tabular-nums'] },
  editResult: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
  editResultText: { fontSize: 14, fontWeight: '700' },
  participant: { minHeight: 72, flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  avatar: { width: 39, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 16, fontWeight: '800' },
  participantBody: { flex: 1, minWidth: 0 },
  participantName: { fontSize: 16, fontWeight: '700' },
  participantMeta: { fontSize: 12, marginTop: 4 },
  commanderList: { marginTop: 8, gap: 6 },
  commanderItem: { minHeight: 42, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 4 },
  commanderText: { flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  rateHelp: { fontSize: 14 },
  stars: { flexDirection: 'row', justifyContent: 'center', marginTop: 12 },
  starButton: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  starButtonDisabled: { opacity: 0.82 },
  ratingSubmitted: { marginTop: 6, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  ratingError: { marginTop: 6, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  aggregate: { fontSize: 13, textAlign: 'center', marginTop: 4 },
  detach: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 28 },
  detachText: { fontSize: 14, textDecorationLine: 'underline' },
  correctionHelp: { fontSize: 14, lineHeight: 20, marginBottom: 4 },
  correctionRow: { minHeight: 64, flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  correctionBody: { flex: 1, minWidth: 0 },
  correctionDate: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  correctionFields: { marginTop: 4, fontSize: 13, lineHeight: 18 },
  revision: { fontSize: 12, lineHeight: 20, fontVariant: ['tabular-nums'] },
});
