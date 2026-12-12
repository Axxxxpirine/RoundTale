import { useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Stack, router } from 'expo-router';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { AppIcon } from '@/components/ui/AppIcon';
import { CommanderPicker } from '@/components/game/CommanderPicker';
import { GameDateTimeFields } from '@/components/game/GameDateTimeFields';
import { Screen } from '@/components/ui/Screen';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { isInvitableFriend } from '@/domain/gameMath';
import { normalizeCommanders } from '@/domain/commanders';
import { createGameSchema, validateGuestName } from '@/domain/schemas';
import { GAME_FORMATS, type CommanderRef, type ResultType } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

type FormValues = z.infer<typeof createGameSchema>;

export default function NewGameScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.35;
  const allFriends = useAppStore((state) => state.friends);
  const savedGuests = useAppStore((state) => state.guests);
  const createGame = useAppStore((state) => state.createGame);
  const user = useAppStore((state) => state.user);
  const creating = useRef(false);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [guestNames, setGuestNames] = useState<string[]>([]);
  const [commanderPlayerKey, setCommanderPlayerKey] = useState('me');
  const [commanders, setCommanders] = useState<Record<string, CommanderRef[]>>({});
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [manualPlayedAt, setManualPlayedAt] = useState(() => Date.now() - 60 * 60_000);
  const [pastResultType, setPastResultType] = useState<ResultType>('noContest');
  // The past-game winner is remembered by player, not by seat: seats move when players are added or removed.
  const [winnerKey, setWinnerKey] = useState<string | null>(null);

  const { control, handleSubmit, watch, setValue, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(createGameSchema),
    defaultValues: { format: 'commander', customFormatName: '', guestName: '', captureMode: 'live', manualMinutes: 60 },
  });
  const format = watch('format');
  const captureMode = watch('captureMode');
  const guestName = watch('guestName');
  const commanderMode = format === 'commander' || format === 'brawl';
  const screenOptions = useMemo(() => ({
    title: t('newGame.title'),
    gestureEnabled: true,
    headerLeft: () => <NavigationBackButton fallback="/(tabs)" mode="cancel" />,
  }), [t]);
  const friends = useMemo(() => allFriends.filter(isInvitableFriend), [allFriends]);

  // Keep draft selections attached to the same player, even when the friend list
  // changes order. Build numeric seats only at the time of submission.
  const friendLabel = (friend: (typeof friends)[number]) => friend.handle && friend.handle !== friend.uid
    ? `${friend.displayName} · @${friend.handle}`
    : friend.displayName;
  const seatedFriends = friends.filter((friend) => selectedFriends.includes(friend.uid));
  const participants = [
    { key: 'me', name: t('newGame.you') },
    ...seatedFriends.map((friend) => ({ key: `friend:${friend.uid}`, name: friendLabel(friend) })),
    ...guestNames.map((name) => ({ key: `guest:${name}`, name })),
  ];
  const canAddPlayer = participants.length < 8;
  const currentPlayer = participants.find((player) => player.key === commanderPlayerKey) ?? participants[0]!;
  const winnerSeat = participants.findIndex((player) => player.key === winnerKey);
  const commanderKey = (key: string) => `${format}:${key}`;

  const forgetPlayer = (key: string) => {
    if (key === winnerKey) setWinnerKey(null);
    if (key === commanderPlayerKey) setCommanderPlayerKey('me');
    setCommanders((current) => {
      const next = { ...current };
      delete next[`commander:${key}`];
      delete next[`brawl:${key}`];
      return next;
    });
    setPlayerError(null);
  };

  const toggleFriend = (uid: string) => {
    const selected = selectedFriends.includes(uid);
    if (selected) forgetPlayer(`friend:${uid}`);
    setSelectedFriends((current) => selected ? current.filter((id) => id !== uid) : [...current, uid]);
    setPlayerError(null);
  };

  const removeGuestName = (name: string) => {
    forgetPlayer(`guest:${name}`);
    setGuestNames((current) => current.filter((item) => item !== name));
  };

  const guestError = (draft: string) => validateGuestName(draft, [
    user?.displayName ?? '',
    ...seatedFriends.map((friend) => friend.displayName),
    ...guestNames,
  ]);

  const suggestions = canAddPlayer && guestName.trim()
    ? savedGuests.filter(({ displayName }) => displayName.toLowerCase().startsWith(guestName.trim().toLowerCase())
      && !guestError(displayName)).slice(0, 4)
    : [];

  const addGuestName = (name: string) => {
    if (!canAddPlayer) return;
    const error = guestError(name);
    if (error) return setPlayerError(t(error));
    setGuestNames((current) => [...current, name.trim().normalize('NFC')]);
    setValue('guestName', '');
    Keyboard.dismiss();
    setPlayerError(null);
  };

  const submit = (values: FormValues) => {
    if (creating.current) return;
    if (seatedFriends.length !== selectedFriends.length) {
      setSelectedFriends(seatedFriends.map(({ uid }) => uid));
      return setPlayerError(t('newGame.playersChanged'));
    }
    if (canAddPlayer && values.guestName) {
      return setPlayerError(t(guestError(values.guestName) ?? 'newGame.addGuest'));
    }
    if (participants.length < 2) return setPlayerError(t('newGame.minPlayers'));
    const past = values.captureMode === 'past';
    const manualDurationMs = past ? values.manualMinutes * 60_000 : 0;
    if (past && manualPlayedAt + manualDurationMs > Date.now()) return setPlayerError(t('newGame.endsInFuture'));
    if (past && pastResultType === 'winner' && winnerSeat < 0) return setPlayerError(t('editGame.winnerRequired'));
    const commandersBySeat = Object.fromEntries(participants.map(({ key }, seat) => [
      seat, normalizeCommanders(values.format, commanders[commanderKey(key)] ?? []),
    ]));
    creating.current = true;
    let id: string;
    try {
      id = createGame({
        format: values.format,
        customFormatName: values.format === 'other' ? values.customFormatName : null,
        friendIds: seatedFriends.map(({ uid }) => uid),
        guestNames,
        commanders: commandersBySeat[0] ?? [],
        commandersBySeat,
        captureMode: values.captureMode,
        manualDurationMs,
        manualPlayedAt,
        pastResult: past ? { type: pastResultType, winnerSeat: pastResultType === 'winner' ? winnerSeat : null } : null,
      });
    } catch {
      creating.current = false;
      return setPlayerError(t('newGame.playersChanged'));
    }
    router.dismissTo(`/game/${id}`);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
      <Screen
        topInset={false}
        footer={
          <View>
            {playerError ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.colors.error }]}>{playerError}</Text> : null}
            <PrimaryButton
              testID="new-game-submit"
              label={captureMode === 'live' ? t('newGame.start') : t('newGame.addPast')}
              icon={captureMode === 'live' ? 'play' : 'archive'}
              onPress={handleSubmit(submit, () => setPlayerError(null))}
            />
          </View>
        }
      >
      <Stack.Screen options={screenOptions} />
      <SectionHeader title={t('newGame.format')} />
      <Controller control={control} name="format" render={({ field: { value, onChange } }) => (
        <View style={styles.chips}>
          {GAME_FORMATS.map((item) => (
            <Pressable testID={`format-${item}`} key={item} accessibilityRole="radio" accessibilityState={{ checked: value === item }} onPress={() => onChange(item)} style={[styles.chip, { backgroundColor: value === item ? theme.colors.atlas : 'transparent', borderColor: value === item ? theme.colors.teal : theme.colors.line }]}>
              <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.chipText, { color: value === item ? theme.colors.text : theme.colors.textMuted }]}>{t(`formats.${item}`)}</Text>
            </Pressable>
          ))}
        </View>
      )} />
      {format === 'other' ? <Controller control={control} name="customFormatName" render={({ field: { value, onChange, onBlur, ref } }) => (
        <View>
          <TextInput ref={ref} accessibilityHint={errors.customFormatName?.message ? t(errors.customFormatName.message) : undefined} accessibilityLabel={t('newGame.customFormat')} value={value} onChangeText={onChange} onBlur={onBlur} placeholder={t('newGame.customFormat')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.customFormatName ? theme.colors.error : theme.colors.line }]} />
          {errors.customFormatName ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: theme.colors.error }]}>{t(errors.customFormatName.message ?? 'newGame.customFormatError')}</Text> : null}
        </View>
      )} /> : null}

      <SectionHeader title={t('newGame.capture')} />
      <Controller control={control} name="captureMode" render={({ field: { value, onChange } }) => (
        <View style={[styles.modeRow, largeText && styles.modeRowLarge]}>
          {(['live', 'past'] as const).map((mode) => (
            <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: value === mode }} onPress={() => { onChange(mode); setPlayerError(null); }} style={[styles.mode, { backgroundColor: value === mode ? theme.colors.atlas : theme.colors.surface, borderColor: value === mode ? theme.colors.teal : theme.colors.line }]}>
              <AppIcon name={mode === 'live' ? 'timer' : 'archive'} size={23} color={value === mode ? theme.colors.teal : theme.colors.textMuted} />
              <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.modeText, { color: theme.colors.text }]}>{t(`newGame.${mode}`)}</Text>
            </Pressable>
          ))}
        </View>
      )} />
      {captureMode === 'past' ? <Controller control={control} name="manualMinutes" render={({ field: { value, onChange, ref } }) => (
        <View>
          <GameDateTimeFields value={manualPlayedAt} onChange={(value) => { setManualPlayedAt(value); setPlayerError(null); }} locale={i18n.language} dateLabel={t('newGame.date')} timeLabel={t('newGame.time')} maximumDate={new Date()} />
          <Text maxFontSizeMultiplier={1.5} style={[styles.inputLabel, { color: theme.colors.text }]}>{t('newGame.duration')}</Text>
          <TextInput ref={ref} accessibilityHint={errors.manualMinutes ? t('newGame.durationError') : undefined} accessibilityLabel={t('newGame.duration')} keyboardType="number-pad" value={value ? String(value) : ''} maxLength={4} onChangeText={(text) => { onChange(/^\d*$/.test(text) ? Number(text) : 0); setPlayerError(null); }} placeholder={t('newGame.duration')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.manualMinutes ? theme.colors.error : theme.colors.line }]} />
          {errors.manualMinutes ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: theme.colors.error }]}>{t('newGame.durationError')}</Text> : null}
        </View>
      )} /> : null}

      <SectionHeader title={`${t('newGame.players')} · ${participants.length}/8`} />
      <View style={styles.selectedPlayers}>
        {participants.slice(0, 1 + seatedFriends.length).map(({ name, key }) => <View key={key} style={[styles.playerChip, { backgroundColor: theme.colors.atlas }]}><Text maxFontSizeMultiplier={1.35} numberOfLines={2} style={[styles.playerChipText, { color: theme.colors.text }]}>{name}</Text></View>)}
        {guestNames.map((name, index) => (
          <Pressable testID={`new-game-remove-guest-${index}`} key={`guest-${name}`} accessibilityRole="button" accessibilityLabel={t('newGame.removeGuest', { name })} onPress={() => removeGuestName(name)} hitSlop={6} style={[styles.playerChip, styles.removableChip, { backgroundColor: theme.colors.atlas }]}>
            <Text maxFontSizeMultiplier={1.35} numberOfLines={2} style={[styles.playerChipText, { color: theme.colors.text }]}>{name}</Text>
            <AppIcon name="closeCircle" size={17} color={theme.colors.textMuted} />
          </Pressable>
        ))}
      </View>
      <View style={styles.friendsList}>
        {friends.map((friend) => {
          const selected = selectedFriends.includes(friend.uid);
          return (
            <Pressable testID={`new-game-friend-${friend.uid}`} key={friend.uid} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} disabled={!selected && !canAddPlayer} onPress={() => toggleFriend(friend.uid)} style={[styles.friendRow, { borderColor: theme.colors.line }]}>
              <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.friendName, { color: theme.colors.text }]}>{friendLabel(friend)}</Text>
              <AppIcon name={selected ? 'selected' : 'addCircle'} size={24} color={selected ? theme.colors.sage : theme.colors.textMuted} />
            </Pressable>
          );
        })}
      </View>
      <Controller control={control} name="guestName" render={({ field: { value, onChange } }) => (
        <View style={styles.guestRow}>
          <TextInput testID="new-game-guest" accessibilityLabel={t('newGame.guestPlaceholder')} value={value} editable={canAddPlayer} onChangeText={(text) => { onChange(text); setPlayerError(null); }} onSubmitEditing={() => addGuestName(value)} returnKeyType="done" placeholder={t('newGame.guestPlaceholder')} placeholderTextColor={theme.colors.textMuted} style={[styles.input, styles.guestInput, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]} />
          <Pressable testID="new-game-add-guest" accessibilityRole="button" accessibilityLabel={t('newGame.addGuest')} disabled={!canAddPlayer || !value.trim()} onPress={() => addGuestName(value)} style={styles.guestAdd}><AppIcon name="personAdd" size={23} color={canAddPlayer && value.trim() ? theme.colors.coral : theme.colors.textMuted} /></Pressable>
        </View>
      )} />
      {suggestions.map(({ id, displayName }) => (
        <Pressable key={id} accessibilityRole="button" accessibilityLabel={t('editGame.addPlayer', { name: displayName })} onPress={() => addGuestName(displayName)} style={[styles.friendRow, { borderColor: theme.colors.line }]}>
          <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.friendName, { color: theme.colors.text }]}>{displayName}</Text>
          <AppIcon name="addCircle" size={24} color={theme.colors.teal} />
        </Pressable>
      ))}

      {captureMode === 'past' ? (
        <>
          <SectionHeader title={t('newGame.result')} />
          <View style={[styles.resultTypes, largeText && styles.resultTypesLarge]}>
            {(['winner', 'draw', 'noContest'] as const).map((type) => {
              const selected = pastResultType === type;
              return <Pressable testID={`past-result-${type}`} key={type} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => { setPastResultType(type); setPlayerError(null); }} style={[styles.resultType, { backgroundColor: selected ? theme.colors.atlas : theme.colors.surface, borderColor: selected ? theme.colors.teal : theme.colors.line }]}><AppIcon name={type === 'winner' ? 'flag' : type === 'draw' ? 'draw' : 'noContest'} size={22} color={selected ? theme.colors.teal : theme.colors.textMuted} /><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.resultTypeText, { color: theme.colors.text }]}>{t(`live.${type}`)}</Text></Pressable>;
            })}
          </View>
          {pastResultType === 'winner' ? <View accessibilityRole="radiogroup" style={styles.winnerList}>{participants.map((participant, seat) => <Pressable testID={`past-winner-${seat}`} key={participant.key} accessibilityRole="radio" accessibilityState={{ checked: winnerSeat === seat }} onPress={() => { setWinnerKey(participant.key); setPlayerError(null); }} style={[styles.winnerRow, { borderColor: theme.colors.line }]}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.winnerName, { color: theme.colors.text }]}>{participant.name}</Text><AppIcon name={winnerSeat === seat ? 'selected' : 'circle'} size={22} color={winnerSeat === seat ? theme.colors.sage : theme.colors.textMuted} /></Pressable>)}</View> : null}
        </>
      ) : null}

      {commanderMode ? (
        <>
          <SectionHeader title={t('newGame.commanders')} />
          <Text maxFontSizeMultiplier={1.5} style={[styles.help, { color: theme.colors.textMuted }]}>{t(format === 'commander' ? 'newGame.commanderHelp' : 'newGame.brawlCommanderHelp')}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t('newGame.players')} style={styles.participantChips}>
            {participants.map(({ key, name }) => {
              const active = currentPlayer.key === key;
              const count = commanders[commanderKey(key)]?.length ?? 0;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => setCommanderPlayerKey(key)}
                  style={[styles.chip, { backgroundColor: active ? theme.colors.atlas : theme.colors.surface, borderColor: active ? theme.colors.teal : theme.colors.line }]}
                >
                  <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.chipText, { color: theme.colors.text }]}>{name}{count ? ` · ${count}` : ''}</Text>
                </Pressable>
              );
            })}
          </View>
          <CommanderPicker
            key={commanderKey(currentPlayer.key)}
            format={format}
            value={commanders[commanderKey(currentPlayer.key)] ?? []}
            onChange={(cards) => setCommanders((current) => ({ ...current, [commanderKey(currentPlayer.key)]: cards }))}
          />
        </>
      ) : null}

      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  participantChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { maxWidth: '100%', minHeight: 48, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '700' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  inputLabel: { marginTop: 12, marginBottom: 6, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  modeRow: { flexDirection: 'row', gap: 12 },
  modeRowLarge: { flexDirection: 'column' },
  mode: { flex: 1, minHeight: 96, borderWidth: 1, borderRadius: 16, padding: 16, justifyContent: 'center', gap: 8 },
  modeText: { fontSize: 15, fontWeight: '700' },
  selectedPlayers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  playerChip: { maxWidth: '100%', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  removableChip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 },
  playerChipText: { fontSize: 13, fontWeight: '700' },
  friendsList: { marginBottom: 12 },
  friendRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  friendName: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '600' },
  guestRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  guestInput: { flex: 1 },
  guestAdd: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  help: { fontSize: 14, marginBottom: 12 },
  error: { fontSize: 14, marginBottom: 8 },
  fieldError: { marginTop: 6, fontSize: 13, lineHeight: 18 },
  resultTypes: { flexDirection: 'row', gap: 8 },
  resultTypesLarge: { flexDirection: 'column' },
  resultType: { flex: 1, minHeight: 72, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8 },
  resultTypeText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  winnerList: { marginTop: 12 },
  winnerRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  winnerName: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '600' },
});
