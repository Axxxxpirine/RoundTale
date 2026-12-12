import { useMemo, useState } from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CommanderPicker } from '@/components/game/CommanderPicker';
import { GameDateTimeFields } from '@/components/game/GameDateTimeFields';
import { AppIcon } from '@/components/ui/AppIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { isInvitableFriend, tableDisplayNames } from '@/domain/gameMath';
import { normalizeCommanders } from '@/domain/commanders';
import { editDurationMs, editedEndTime, isEditResultValid } from '@/domain/gameEditing';
import { validateCustomFormat, validateGuestName } from '@/domain/schemas';
import { GAME_FORMATS, type CommanderRef, type Game, type GameFormat, type GameParticipant, type GameResult, type ResultType } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

export default function EditGameScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const { t } = useTranslation();
  const game = useAppStore((state) => state.games.find((item) => item.id === id));
  const user = useAppStore((state) => state.user);
  if (!game || game.organizerId !== user?.uid || game.status !== 'completed') {
    return (
      <Screen topInset={false}>
        <Stack.Screen options={{ title: t('editGame.title'), headerLeft: () => <NavigationBackButton fallback="/(tabs)/games" /> }} />
        <EmptyState title={t('live.organizerOnly')} />
      </Screen>
    );
  }
  return <GameEditor key={game.id} game={game} fromHistory={from === 'history'} />;
}

function GameEditor({ game, fromHistory }: { game: Game; fromHistory: boolean }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.35;
  const { id } = game;
  const [initial] = useState(game);
  const allFriends = useAppStore((state) => state.friends);
  const updateGame = useAppStore((state) => state.updateGame);
  const [format, setFormat] = useState<GameFormat>(() => game.format);
  const [customFormatName, setCustomFormatName] = useState(() => game.customFormatName ?? '');
  const [playedAt, setPlayedAt] = useState(() => game.playedAt);
  const [durationMinutes, setDurationMinutes] = useState(() => Math.max(1, Math.round(game.accumulatedDurationMs / 60_000)));
  const [participants, setParticipants] = useState<GameParticipant[]>(() => game.participants);
  const [result, setResult] = useState<GameResult>(() => game.result ?? { type: 'noContest', winnerParticipantId: null });
  const [commanderParticipantId, setCommanderParticipantId] = useState(() => game.participants[0]?.id ?? '');
  const [commanderDrafts, setCommanderDrafts] = useState<Record<string, CommanderRef[]>>({});
  const [guestName, setGuestName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const friends = useMemo(() => allFriends.filter(isInvitableFriend), [allFriends]);

  const screenOptions = useMemo(() => ({
    title: t('editGame.title'),
    gestureEnabled: true,
    headerLeft: () => <NavigationBackButton fallback={id ? `/game/${id}` : '/(tabs)/games'} />,
  }), [id, t]);

  const tableNames = tableDisplayNames(participants);
  const existingUserIds = new Set(participants.flatMap((participant) => participant.userId ? [participant.userId] : []));
  // A player who declined or detached this game keeps their seat record until it is saved
  // without them; only then can they be invited again, as a new invitation.
  const closedSeatUserIds = new Set(game.participants.flatMap((participant) => participant.userId && ['declined', 'detached'].includes(participant.response) ? [participant.userId] : []));
  const availableFriends = friends.filter((friend) => !existingUserIds.has(friend.uid) && !closedSeatUserIds.has(friend.uid));
  const commanderParticipant = participants.find((participant) => participant.id === commanderParticipantId) ?? participants[0];
  const commanderMode = format === 'commander' || format === 'brawl';

  // Searching in one format should never reuse a card that was picked in another.
  const commandersFor = (participant: GameParticipant) =>
    commanderDrafts[`${format}:${participant.id}`] ?? (format === initial.format ? participant.commanders : []);

  const addFriend = (friendUid: string) => {
    if (participants.length >= 8) return;
    const friend = friends.find((candidate) => candidate.uid === friendUid);
    if (!friend) return;
    // Put back by mistake: the friend keeps their seat and their answer.
    const original = game.participants.find((participant) => participant.userId === friend.uid);
    if (original) {
      setParticipants((current) => [...current, { ...original, seat: current.length }]);
      return;
    }
    setParticipants((current) => [...current, {
      id: `${game.id}-${friend.uid}`,
      kind: 'account',
      displayName: friend.displayName,
      userId: friend.uid,
      response: 'pending',
      seat: current.length,
      commanders: [],
    }]);
  };

  const addGuestParticipant = () => {
    if (participants.length >= 8) return;
    const invalid = validateGuestName(guestName, participants.map((participant) => participant.displayName));
    if (invalid) return setError(t(invalid));
    const used = new Set([...game.participants, ...participants].map((participant) => participant.id));
    let suffix = 0;
    while (used.has(`${game.id}-guest-${suffix}`)) suffix++;
    setError(null);
    setParticipants((current) => [...current, {
      id: `${game.id}-guest-${suffix}`,
      kind: 'guest',
      displayName: guestName.trim().normalize('NFC'),
      userId: null,
      response: 'organizer',
      seat: current.length,
      commanders: [],
    }]);
    setGuestName('');
  };

  const removeParticipant = (participantId: string) => {
    const participant = participants.find((candidate) => candidate.id === participantId);
    if (!participant || participant.userId === game.organizerId) return;
    const next = participants.filter((candidate) => candidate.id !== participantId);
    setParticipants(next);
    if (participant.kind === 'guest') {
      setCommanderDrafts((current) => {
        const drafts = { ...current };
        delete drafts[`commander:${participant.id}`];
        delete drafts[`brawl:${participant.id}`];
        return drafts;
      });
    }
    if (result.winnerParticipantId === participantId) setResult({ type: 'winner', winnerParticipantId: null });
    if (commanderParticipantId === participantId) setCommanderParticipantId(next[0]?.id ?? '');
  };

  const selectResultType = (type: ResultType) => setResult({
    type,
    winnerParticipantId: type === 'winner' ? result.winnerParticipantId : null,
  });

  const save = async () => {
    if (saving) return;
    if (initial.revision !== game.revision || initial.participants.length !== game.participants.length
      || initial.participants.some((seat, index) => {
        const now = game.participants[index];
        return seat.id !== now?.id || seat.response !== now.response || seat.userId !== now.userId;
      })) return setError(t('editGame.changed'));
    if (guestName.trim() && participants.length < 8) return setError(t('newGame.addGuest'));
    if (participants.length < 2) return setError(t('newGame.minPlayers'));
    const invalidFormat = format === 'other' ? validateCustomFormat(customFormatName) : null;
    if (invalidFormat) return setError(t(invalidFormat));
    const durationMs = editDurationMs(initial.accumulatedDurationMs, durationMinutes);
    const durationChanged = durationMs !== initial.accumulatedDurationMs;
    if (durationChanged && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440)) {
      return setError(t('newGame.durationError'));
    }
    if ((durationChanged || playedAt !== initial.playedAt) && editedEndTime(initial, playedAt, durationMs) > Date.now()) {
      return setError(t('newGame.endsInFuture'));
    }
    if (!isEditResultValid(game, participants, result)) return setError(t('editGame.winnerRequired'));
    setSaving(true);
    setError(null);
    const succeeded = await updateGame(game.id, {
      format,
      customFormatName: format === 'other' ? customFormatName.trim() : null,
      participants: participants.map((participant) => ({ ...participant, commanders: normalizeCommanders(format, commandersFor(participant)) })),
      playedAt,
      durationMs,
      result,
    });
    setSaving(false);
    if (succeeded) router.dismissTo(fromHistory ? '/(tabs)/games' : `/game/${game.id}`);
    else setError(t('editGame.saveError'));
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
      <Screen topInset={false} footer={<View>{error ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.colors.error }]}>{error}</Text> : null}<PrimaryButton testID="edit-game-save" label={t('common.save')} icon="check" loading={saving} onPress={() => void save()} /></View>}>
        <Stack.Screen options={screenOptions} />
        <SectionHeader title={t('newGame.format')} />
        <View style={styles.chips}>{GAME_FORMATS.map((item) => <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: format === item }} onPress={() => setFormat(item)} style={[styles.chip, { backgroundColor: format === item ? theme.colors.atlas : 'transparent', borderColor: format === item ? theme.colors.teal : theme.colors.line }]}><Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.chipText, { color: format === item ? theme.colors.text : theme.colors.textMuted }]}>{t(`formats.${item}`)}</Text></Pressable>)}</View>
        {format === 'other' ? <TextInput accessibilityLabel={t('newGame.customFormat')} value={customFormatName} onChangeText={setCustomFormatName} placeholder={t('newGame.customFormat')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]} /> : null}

        <SectionHeader title={t('editGame.when')} />
        <GameDateTimeFields value={playedAt} onChange={setPlayedAt} locale={i18n.language} dateLabel={t('newGame.date')} timeLabel={t('newGame.time')} maximumDate={new Date()} />
        <Text maxFontSizeMultiplier={1.5} style={[styles.inputLabel, { color: theme.colors.text }]}>{t('newGame.duration')}</Text>
        <TextInput accessibilityLabel={t('newGame.duration')} keyboardType="number-pad" value={durationMinutes ? String(durationMinutes) : ''} maxLength={4} onChangeText={(text) => setDurationMinutes(/^\d*$/.test(text) ? Number(text) : 0)} placeholder={t('newGame.duration')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]} />

        <SectionHeader title={`${t('newGame.players')} · ${participants.length}/8`} />
        {participants.map((participant) => {
          const removable = participant.userId !== game.organizerId;
          return <View key={participant.id} style={[styles.personRow, { borderColor: theme.colors.line }]}><View style={styles.personText}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, { color: theme.colors.text }]}>{tableNames.get(participant.id)}</Text><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personMeta, { color: theme.colors.textMuted }]}>{participant.kind === 'guest' ? t('participants.guest') : t(`participants.${participant.response}`)}</Text></View>{removable ? <Pressable accessibilityRole="button" accessibilityLabel={t('editGame.removePlayer', { name: tableNames.get(participant.id) })} onPress={() => removeParticipant(participant.id)} style={styles.rowAction}><AppIcon name="closeCircle" size={23} color={theme.colors.error} /></Pressable> : null}</View>;
        })}
        {availableFriends.length > 0 && participants.length < 8 ? <View style={styles.additions}>{availableFriends.map((friend) => <Pressable key={friend.uid} accessibilityRole="button" accessibilityLabel={t('editGame.addPlayer', { name: friend.displayName })} onPress={() => addFriend(friend.uid)} style={[styles.addRow, { borderColor: theme.colors.line }]}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, { color: theme.colors.text }]}>{friend.displayName}{friend.handle && friend.handle !== friend.uid ? ` · @${friend.handle}` : ''}</Text><AppIcon name="addCircle" size={23} color={theme.colors.teal} /></Pressable>)}</View> : null}
        <View style={styles.guestRow}><TextInput accessibilityLabel={t('newGame.guestPlaceholder')} value={guestName} editable={participants.length < 8} onChangeText={(name) => { setGuestName(name); setError(null); }} onSubmitEditing={addGuestParticipant} placeholder={t('newGame.guestPlaceholder')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, styles.guestInput, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]} /><Pressable accessibilityRole="button" accessibilityLabel={t('newGame.addGuest')} disabled={!guestName.trim() || participants.length >= 8} onPress={addGuestParticipant} style={styles.rowAction}><AppIcon name="personAdd" size={23} color={participants.length < 8 ? theme.colors.coral : theme.colors.textMuted} /></Pressable></View>

        {commanderMode ? <><SectionHeader title={t('newGame.commanders')} /><View style={styles.participantChips}>{participants.map((participant) => <Pressable key={participant.id} accessibilityRole="radio" accessibilityState={{ checked: commanderParticipant?.id === participant.id }} onPress={() => setCommanderParticipantId(participant.id)} style={[styles.participantChip, { backgroundColor: commanderParticipant?.id === participant.id ? theme.colors.atlas : theme.colors.surface, borderColor: commanderParticipant?.id === participant.id ? theme.colors.teal : theme.colors.line }]}><Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.participantChipText, { color: theme.colors.text }]}>{tableNames.get(participant.id)}</Text></Pressable>)}</View>{commanderParticipant ? <CommanderPicker key={`${commanderParticipant.id}-${format}`} format={format} value={commandersFor(commanderParticipant)} onChange={(commanders) => setCommanderDrafts((current) => ({ ...current, [`${format}:${commanderParticipant.id}`]: commanders }))} /> : null}</> : null}

        <SectionHeader title={t('newGame.result')} />
        <View style={[styles.resultTypes, largeText && styles.resultTypesLarge]}>{(['winner', 'draw', 'noContest'] as const).map((type) => { const selected = result.type === type; return <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => selectResultType(type)} style={[styles.resultType, { backgroundColor: selected ? theme.colors.atlas : theme.colors.surface, borderColor: selected ? theme.colors.teal : theme.colors.line }]}><AppIcon name={type === 'winner' ? 'flag' : type === 'draw' ? 'draw' : 'noContest'} size={22} color={selected ? theme.colors.teal : theme.colors.textMuted} /><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.resultTypeText, { color: theme.colors.text }]}>{t(`live.${type}`)}</Text></Pressable>; })}</View>
        {result.type === 'winner' ? <View accessibilityRole="radiogroup" style={styles.winnerList}>{participants.filter((participant) => participant.id === game.result?.winnerParticipantId || !['declined', 'detached'].includes(participant.response)).map((participant) => <Pressable key={participant.id} accessibilityRole="radio" accessibilityState={{ checked: result.winnerParticipantId === participant.id }} onPress={() => setResult({ type: 'winner', winnerParticipantId: participant.id })} style={[styles.winnerRow, { borderColor: theme.colors.line }]}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, { color: theme.colors.text }]}>{tableNames.get(participant.id)}</Text><AppIcon name={result.winnerParticipantId === participant.id ? 'selected' : 'circle'} size={22} color={result.winnerParticipantId === participant.id ? theme.colors.sage : theme.colors.textMuted} /></Pressable>)}</View> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '700' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  inputLabel: { marginTop: 12, marginBottom: 6, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  personRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  personText: { flex: 1, minWidth: 0 },
  personName: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700' },
  personMeta: { marginTop: 3, fontSize: 12, lineHeight: 16 },
  rowAction: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  additions: { marginTop: 8 },
  addRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  guestRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  guestInput: { flex: 1 },
  participantChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  participantChip: { minHeight: 44, maxWidth: '100%', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  participantChipText: { fontSize: 13, fontWeight: '700' },
  resultTypes: { flexDirection: 'row', gap: 8 },
  resultTypesLarge: { flexDirection: 'column' },
  resultType: { flex: 1, minHeight: 72, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8 },
  resultTypeText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  winnerList: { marginTop: 12 },
  winnerRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  error: { marginBottom: 8, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
});
