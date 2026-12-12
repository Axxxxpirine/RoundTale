import { useEffect, useMemo, useRef, useState } from 'react';
import { useKeepAwake } from 'expo-keep-awake';
import { useIsFocused } from 'expo-router';
import {
  AccessibilityInfo,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { getCommanderDisplayName } from '@/domain/commanders';
import { tableDisplayNames } from '@/domain/gameMath';
import { getCommanderSources, getPlayerThresholds, parseLifeInput } from '@/domain/gameTracker';
import type { Game, GameParticipant, PlayerCounterKind } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { AppIcon } from '@/components/ui/AppIcon';

import { cardGap, trackerLayout } from './trackerLayout';
import { ElapsedText } from './useElapsed';

interface LiveGameTrackerProps {
  game: Game;
  editable: boolean;
}

const COUNTERS: PlayerCounterKind[] = ['poison', 'energy', 'experience'];

function LifeAdjustButton({
  name,
  life,
  delta,
  large,
  disabled,
  onAdjust,
}: {
  name: string;
  life: number;
  delta: -1 | 1;
  large: boolean;
  disabled: boolean;
  onAdjust: (delta: number) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const held = useRef(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${delta < 0 ? t('tracker.decreaseLife') : t('tracker.increaseLife')}`}
      accessibilityValue={{ text: `${life} · ${t('tracker.life')}` }}
      accessibilityHint={t('tracker.holdForTen')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      delayLongPress={420}
      onPressIn={() => { held.current = false; }}
      onLongPress={() => { held.current = true; onAdjust(delta * 10); }}
      onPress={() => { if (!held.current) onAdjust(delta); }}
      style={({ pressed }) => [
        styles.lifeAdjust,
        { backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface },
        disabled && styles.disabled,
      ]}
    >
      <AppIcon name={delta < 0 ? 'subtract' : 'add'} size={large ? 32 : 26} color={theme.colors.text} />
    </Pressable>
  );
}

function CounterStepper({
  player,
  label,
  value,
  step = 1,
  disabled,
  emphasized = false,
  onChange,
}: {
  player: string;
  label: string;
  value: number;
  step?: number;
  disabled: boolean;
  emphasized?: boolean;
  onChange: (delta: number) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[styles.stepper, { borderColor: theme.colors.line }]}>
      <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.stepperCopy}>
        <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.stepperLabel, { color: theme.colors.text }]}>{label}</Text>
        <Text maxFontSizeMultiplier={1.2} style={[styles.stepperValue, { color: emphasized ? theme.colors.error : theme.colors.text }]}>{value}</Text>
      </View>
      <View accessibilityElementsHidden={false} style={styles.stepperActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${player}, ${t('tracker.decreaseCounter', { label })}`} accessibilityValue={{ text: String(value) }} accessibilityState={{ disabled: disabled || value <= 0 }} disabled={disabled || value <= 0} onPress={() => onChange(-step)} style={({ pressed }) => [styles.stepperButton, { backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface }, (disabled || value <= 0) && styles.disabled]}>
          <AppIcon name="subtract" size={21} color={theme.colors.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${player}, ${t('tracker.increaseCounter', { label })}`} accessibilityValue={{ text: String(value) }} accessibilityState={{ disabled }} disabled={disabled} onPress={() => onChange(step)} style={({ pressed }) => [styles.stepperButton, { backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface }, disabled && styles.disabled]}>
          <AppIcon name="add" size={21} color={theme.colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

export function LiveGameTracker({ game, editable }: LiveGameTrackerProps) {
  useKeepAwake('magic-scorebook-live-game', { suppressDeactivateWarnings: true });
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState(0);
  const { cardWidth, roomy, dense, actionHeight, readoutHeight, lifeSize } =
    trackerLayout(gridWidth, height, game.participants.length, fontScale);
  const wideSummary = roomy && fontScale < 1.3;
  const [flipped, setFlipped] = useState<string[]>([]);
  const toggleCard = (id: string) => setFlipped((current) => current.includes(id)
    ? current.filter((item) => item !== id)
    : [...current, id]);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [lifeEditorPlayerId, setLifeEditorPlayerId] = useState<string | null>(null);
  const [lifeDraft, setLifeDraft] = useState('');
  const [lifeInputError, setLifeInputError] = useState(false);
  const [damageOnly, setDamageOnly] = useState(false);
  const focused = useIsFocused();
  const tableNames = useMemo(() => tableDisplayNames(game.participants), [game.participants]);
  const playerName = (participantId: string | null) => tableNames.get(participantId ?? '') ?? '';
  const previousWarnings = useRef(new Set<string>());
  const thresholdLabels = {
    life: t('tracker.thresholdLife'),
    poison: t('tracker.thresholdPoison'),
    commanderDamage: t('tracker.thresholdCommander'),
  };
  const thresholdKinds = ['life', 'poison', 'commanderDamage'] as const;

  // Announce a crossing once. Subsequent taps beyond the same threshold must
  // not keep interrupting VoiceOver, even when another player updates a counter.
  useEffect(() => {
    const next = new Set<string>();
    const alerts: string[] = [];
    for (const participant of game.participants) {
      const flags = getPlayerThresholds(game.tracker, participant.id);
      for (const kind of thresholdKinds) {
        if (!flags[kind]) continue;
        const key = `${game.id}/${participant.id}/${kind}`;
        next.add(key);
        if (!previousWarnings.current.has(key)) alerts.push(`${playerName(participant.id)}, ${thresholdLabels[kind]}`);
      }
    }
    previousWarnings.current = next;
    if (focused && alerts.length) AccessibilityInfo.announceForAccessibility(alerts.join('. '));
  }, [focused, game.id, game.participants, game.tracker, t]);

  const adjustLife = useAppStore((state) => state.adjustLife);
  const setLife = useAppStore((state) => state.setLife);
  const adjustCounter = useAppStore((state) => state.adjustPlayerCounter);
  const adjustTax = useAppStore((state) => state.adjustCommanderTax);
  const adjustCommanderDamage = useAppStore((state) => state.adjustCommanderDamage);
  const setMarker = useAppStore((state) => state.setTableMarker);
  const toggleBlessing = useAppStore((state) => state.toggleCityBlessing);
  const setDayNight = useAppStore((state) => state.setDayNight);
  const undo = useAppStore((state) => state.undoTrackerAction);
  const reset = useAppStore((state) => state.resetTracker);

  const selectedParticipant = game.participants.find((participant) => participant.id === selectedPlayerId) ?? null;
  const selectedState = selectedParticipant ? game.tracker.players[selectedParticipant.id] : null;
  const selectedHasCityBlessing = selectedParticipant ? game.tracker.markers.cityBlessing.includes(selectedParticipant.id) : false;
  const formatLabel = game.format === 'other' && game.customFormatName ? game.customFormatName : t(`formats.${game.format}`);
  const activeMarkers = [
    game.tracker.markers.monarch ? { icon: 'crown' as const, label: t('tracker.monarch'), owner: game.tracker.markers.monarch } : null,
    game.tracker.markers.initiative ? { icon: 'initiative' as const, label: t('tracker.initiative'), owner: game.tracker.markers.initiative } : null,
  ].filter((value): value is NonNullable<typeof value> => value !== null);
  const sourceEntries = game.participants.flatMap((participant) => getCommanderSources(participant).map((source) => ({ participant, source })));

  const sourceName = (participant: GameParticipant, source: ReturnType<typeof getCommanderSources>[number]) => (
    source.commander
      ? `${playerName(participant.id)} · ${getCommanderDisplayName(source.commander, i18n.language)}`
      : t('tracker.commanderOf', { name: playerName(participant.id) })
  );

  const openLifeEditor = (participantId: string) => {
    if (!editable) return;
    const life = game.tracker.players[participantId]?.life;
    if (life === undefined) return;
    setLifeInputError(false);
    setLifeDraft(String(life));
    setLifeEditorPlayerId(participantId);
  };

  const saveLife = () => {
    if (!lifeEditorPlayerId) return;
    const value = parseLifeInput(lifeDraft);
    if (value === null) return setLifeInputError(true);
    setLife(game.id, lifeEditorPlayerId, value);
    setLifeEditorPlayerId(null);
  };

  const confirmReset = () => Alert.alert(t('tracker.resetTitle'), t('tracker.resetBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('tracker.resetConfirm'), style: 'destructive', onPress: () => reset(game.id) },
  ]);

  // Closing the counters sheet also drops a life editor opened from it, so the editor never
  // reappears on the main screen once the sheet is gone.
  const closeSheet = () => {
    setSelectedPlayerId(null);
    setDamageOnly(false);
    setLifeEditorPlayerId(null);
  };

  const lifeEditorDialog = (
    // On a small screen the keyboard would otherwise cover the Cancel and Save buttons.
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.dialogScrim, { backgroundColor: theme.colors.scrim }]}>
      <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: theme.colors.surface }]}>
        <Text maxFontSizeMultiplier={1.5} style={[styles.dialogTitle, { color: theme.colors.text }]}>{t('tracker.setLifeTitle', { name: playerName(lifeEditorPlayerId) })}</Text>
        <TextInput autoFocus accessibilityLabel={t('tracker.life')} keyboardType="numbers-and-punctuation" returnKeyType="done" selectTextOnFocus value={lifeDraft} onChangeText={(value) => { setLifeDraft(value); setLifeInputError(false); }} onSubmitEditing={saveLife} style={[styles.lifeInput, { color: theme.colors.text, backgroundColor: theme.colors.background, borderColor: theme.colors.lineStrong }]} />
        {lifeInputError ? <Text accessibilityRole="alert" style={[styles.sectionHelp, { color: theme.colors.error }]}>{t('tracker.lifeInputError')}</Text> : null}
        <View style={styles.dialogActions}>
          <Pressable accessibilityRole="button" onPress={() => setLifeEditorPlayerId(null)} style={styles.dialogButton}><Text maxFontSizeMultiplier={1.4} style={[styles.dialogButtonText, { color: theme.colors.text }]}>{t('common.cancel')}</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={saveLife} style={[styles.dialogButton, { backgroundColor: theme.colors.coral }]}><Text maxFontSizeMultiplier={1.4} style={[styles.dialogButtonText, { color: theme.colors.actionText }]}>{t('common.save')}</Text></Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.summary, wideSummary && styles.summaryWide, { backgroundColor: theme.colors.surface }]}>
        <View style={[styles.summaryTop, wideSummary && styles.summaryTopWide]}>
          <View style={styles.summaryCopy}>
            <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.format, { color: theme.colors.text }]}>{formatLabel}</Text>
            <View style={styles.statusLine}>
              <View style={[styles.statusDot, { backgroundColor: game.status === 'paused' ? theme.colors.textMuted : theme.colors.coral }]} />
              <Text maxFontSizeMultiplier={1.3} style={[styles.statusText, { color: theme.colors.textMuted }]}>{game.status === 'paused' ? t('home.pausedState') : t('home.liveState')}</Text>
            </View>
          </View>
          <View style={styles.timerBlock}>
            <Text maxFontSizeMultiplier={1.1} style={[styles.timerLabel, { color: theme.colors.textMuted }]}>{t('home.elapsed')}</Text>
            <ElapsedText status={game.status} accumulatedDurationMs={game.accumulatedDurationMs} activeSegmentStartedAt={game.activeSegmentStartedAt} maxFontSizeMultiplier={1.15} style={[styles.timer, { color: theme.colors.text }]} />
          </View>
        </View>

        <View style={[styles.summaryActions, wideSummary && styles.summaryActionsWide, { borderLeftColor: theme.colors.line, borderTopColor: theme.colors.line }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.undo')} accessibilityState={{ disabled: !editable || game.tracker.history.length === 0 }} disabled={!editable || game.tracker.history.length === 0} onPress={() => undo(game.id)} style={({ pressed }) => [styles.summaryButton, pressed && { backgroundColor: theme.colors.atlas }, (!editable || game.tracker.history.length === 0) && styles.disabled]}>
            <AppIcon name="undo" size={20} color={theme.colors.text} />
            <Text maxFontSizeMultiplier={1.35} style={[styles.summaryButtonText, { color: theme.colors.text }]}>{t('tracker.undo')}</Text>
          </Pressable>
          <View style={[styles.summaryActionDivider, { backgroundColor: theme.colors.line }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.reset')} accessibilityState={{ disabled: !editable }} disabled={!editable} onPress={confirmReset} style={({ pressed }) => [styles.summaryButton, pressed && { backgroundColor: theme.colors.atlas }, !editable && styles.disabled]}>
            <AppIcon name="reset" size={20} color={theme.colors.text} />
            <Text maxFontSizeMultiplier={1.35} style={[styles.summaryButtonText, { color: theme.colors.text }]}>{t('tracker.reset')}</Text>
          </Pressable>
        </View>
      </View>

      {(activeMarkers.length > 0 || game.tracker.markers.dayNight) ? (
        <View accessibilityRole="summary" style={styles.markerStrip}>
          {activeMarkers.map((marker) => (
            <View key={marker.label} style={[styles.markerChip, { backgroundColor: theme.colors.atlas }]}>
              <AppIcon name={marker.icon} size={16} color={theme.colors.text} />
              <Text maxFontSizeMultiplier={1.3} style={[styles.markerChipText, { color: theme.colors.text }]}>{marker.label} · {playerName(marker.owner)}</Text>
            </View>
          ))}
          {game.tracker.markers.dayNight ? (
            <View style={[styles.markerChip, { backgroundColor: theme.colors.atlas }]}>
              <AppIcon name={game.tracker.markers.dayNight} size={16} color={theme.colors.text} />
              <Text maxFontSizeMultiplier={1.3} style={[styles.markerChipText, { color: theme.colors.text }]}>{t(`tracker.${game.tracker.markers.dayNight}`)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Text maxFontSizeMultiplier={1.5} style={[styles.hint, { color: theme.colors.textMuted }]}>{editable ? t('tracker.lifeHint') : t('tracker.readOnly')}</Text>

      <View testID="tracker-grid" style={styles.grid} onLayout={({ nativeEvent }) => setGridWidth(nativeEvent.layout.width)}>
        {game.participants.map((participant) => {
          const player = game.tracker.players[participant.id];
          if (!player) return null;
          const rotated = roomy && flipped.includes(participant.id);
          const thresholds = getPlayerThresholds(game.tracker, participant.id);
          const warningText = thresholdKinds.filter((kind) => thresholds[kind]).map((kind) => thresholdLabels[kind]).join('. ');
          const commanderMax = Object.values(player.commanderDamage).reduce((max, damage) => Math.max(max, damage), 0);
          const hasBlessing = game.tracker.markers.cityBlessing.includes(participant.id);
          const markerLabels = [
            game.tracker.markers.monarch === participant.id ? t('tracker.monarch') : null,
            game.tracker.markers.initiative === participant.id ? t('tracker.initiative') : null,
            hasBlessing ? t('tracker.cityBlessing') : null,
          ].filter((label): label is string => label !== null);
          return (
            <View key={participant.id} style={[styles.playerCard, rotated && styles.rotated, { width: gridWidth ? cardWidth : '100%', backgroundColor: theme.colors.surface, borderColor: thresholds.reached ? theme.colors.error : theme.colors.line }]}>
              <View style={[styles.playerHeader, dense && styles.denseHeader]}>
                <View accessible accessibilityLabel={[playerName(participant.id), ...markerLabels, warningText].filter(Boolean).join(', ')} style={styles.playerIdentity}>
                  <Text maxFontSizeMultiplier={1.45} numberOfLines={1} style={[styles.playerName, roomy && styles.playerNameWide, { color: theme.colors.text }]}>{playerName(participant.id)}</Text>
                  {markerLabels.length ? <Text maxFontSizeMultiplier={1.25} numberOfLines={1} style={[styles.playerMarkers, { color: theme.colors.textMuted }]}>{markerLabels.join(' · ')}</Text> : null}
                </View>
                {thresholds.reached ? <AppIcon name="warning" size={20} color={theme.colors.error} /> : null}
                {roomy ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('tracker.rotateCard', { name: playerName(participant.id) })}
                    accessibilityState={{ selected: rotated }}
                    onPress={() => toggleCard(participant.id)}
                    style={styles.rotateButton}
                  >
                    <AppIcon name="rotate" size={21} color={rotated ? theme.colors.coral : theme.colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>

              <Pressable accessibilityRole="button" accessibilityLabel={editable ? t('tracker.editLife', { name: playerName(participant.id), life: player.life }) : `${playerName(participant.id)}, ${t('tracker.life')}, ${player.life}`} accessibilityState={{ disabled: !editable }} disabled={!editable} onPress={() => openLifeEditor(participant.id)} style={({ pressed }) => [styles.lifeReadout, { minHeight: readoutHeight }, dense && styles.denseReadout, pressed && { backgroundColor: theme.colors.atlas }]}>
                <Text maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit style={[styles.life, { fontSize: lifeSize, lineHeight: lifeSize + 6, color: thresholds.life ? theme.colors.error : theme.colors.text }]}>{player.life}</Text>
                {!dense && <View style={styles.lifeCaption}>
                  <AppIcon name="heart" size={14} color={theme.colors.textMuted} />
                  <Text maxFontSizeMultiplier={1.25} style={[styles.lifeLabel, { color: theme.colors.textMuted }]}>{t('tracker.life')}</Text>
                </View>}
              </Pressable>

              <View style={[styles.lifeActions, { height: actionHeight, borderTopColor: theme.colors.line, borderBottomColor: theme.colors.line }]}>
                <LifeAdjustButton name={playerName(participant.id)} life={player.life} large={roomy} delta={-1} disabled={!editable} onAdjust={(delta) => adjustLife(game.id, participant.id, delta)} />
                <View style={[styles.lifeActionDivider, { backgroundColor: theme.colors.line }]} />
                <LifeAdjustButton name={playerName(participant.id)} life={player.life} large={roomy} delta={1} disabled={!editable} onAdjust={(delta) => adjustLife(game.id, participant.id, delta)} />
              </View>

              <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.openCounters', { name: playerName(participant.id) })} accessibilityValue={{ text: [`${t('tracker.poison')} ${player.counters.poison}`, `${t('tracker.energy')} ${player.counters.energy}`, `${t('tracker.experience')} ${player.counters.experience}`, commanderMax ? `${t('tracker.commanderDamage')} ${commanderMax}` : null].filter(Boolean).join(', ') }} onPress={() => setSelectedPlayerId(participant.id)} style={({ pressed }) => [styles.counterSummary, dense && styles.denseCounters, pressed && { backgroundColor: theme.colors.atlas }]}>
                <View style={styles.counterSummaryCopy}>
                  <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.counterSummaryText, { color: thresholds.poison ? theme.colors.error : theme.colors.textMuted }]}>{t('tracker.poisonShort')} {player.counters.poison} · {t('tracker.energyShort')} {player.counters.energy}</Text>
                  {(player.counters.experience > 0 || commanderMax > 0) ? <Text maxFontSizeMultiplier={1.25} numberOfLines={1} style={[styles.counterSummaryMeta, { color: thresholds.commanderDamage ? theme.colors.error : theme.colors.textMuted }]}>{t('tracker.experienceShort')} {player.counters.experience} · {t('tracker.commanderDamageShort')} {commanderMax}</Text> : null}
                </View>
                <AppIcon name="counters" size={20} color={theme.colors.text} />
              </Pressable>
            </View>
          );
        })}
      </View>

      <Modal animationType="slide" transparent={Platform.OS === 'android'} presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'overFullScreen'} visible={selectedParticipant !== null} onRequestClose={closeSheet}>
        <View style={[styles.sheetHost, Platform.OS === 'android' && { backgroundColor: theme.colors.scrim }]}>
        <SafeAreaView style={[Platform.OS === 'android' ? styles.androidSheet : styles.modalSafe, { backgroundColor: theme.colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.colors.line }]}>
            <View style={styles.modalTitleBlock}>
              <Text maxFontSizeMultiplier={1.45} numberOfLines={1} style={[styles.modalTitle, { color: theme.colors.text }]}>{playerName(selectedPlayerId)}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[styles.modalSubtitle, { color: theme.colors.textMuted }]}>{t('tracker.countersAndMarkers')}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={closeSheet} style={({ pressed }) => [styles.closeButton, pressed && { backgroundColor: theme.colors.atlas }]}>
              <AppIcon name="close" size={22} color={theme.colors.text} />
            </Pressable>
          </View>
          {selectedParticipant && selectedState ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent}>
              <View style={styles.modalLifeRow}>
                <View>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, { color: theme.colors.text }]}>{t('tracker.life')}</Text>
                  <Text maxFontSizeMultiplier={1.2} style={[styles.modalLifeValue, { color: theme.colors.text }]}>{selectedState.life}</Text>
                </View>
                {editable ? <Pressable accessibilityRole="button" onPress={() => openLifeEditor(selectedParticipant.id)} style={({ pressed }) => [styles.editLifeButton, { borderColor: theme.colors.line, backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface }]}><AppIcon name="edit" size={19} color={theme.colors.text} /><Text maxFontSizeMultiplier={1.3} style={[styles.editLifeText, { color: theme.colors.text }]}>{t('tracker.directEdit')}</Text></Pressable> : null}
              </View>
              <View style={styles.quickLifeActions}>
                {[-10, -1, 1, 10].map((delta) => <Pressable key={delta} accessibilityRole="button" accessibilityLabel={`${playerName(selectedParticipant.id)}, ${t(delta < 0 ? 'tracker.decreaseLifeBy' : 'tracker.increaseLifeBy', { count: Math.abs(delta) })}`} accessibilityValue={{ text: String(selectedState.life) }} disabled={!editable} onPress={() => adjustLife(game.id, selectedParticipant.id, delta)} style={({ pressed }) => [styles.quickLifeButton, { borderColor: theme.colors.line, backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface }, !editable && styles.disabled]}><Text style={[styles.quickLifeText, { color: theme.colors.text }]}>{delta > 0 ? `+${delta}` : delta}</Text></Pressable>)}
              </View>

              <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, styles.sectionSpacing, { color: theme.colors.text }]}>{t('tracker.playerCounters')}</Text>
              {COUNTERS.map((counter) => <CounterStepper player={playerName(selectedParticipant.id)} key={counter} label={t(`tracker.${counter}`)} value={selectedState.counters[counter]} disabled={!editable} emphasized={counter === 'poison' && selectedState.counters.poison >= 10} onChange={(delta) => adjustCounter(game.id, selectedParticipant.id, counter, delta)} />)}

              {(game.format === 'commander' || game.format === 'brawl') ? (
                <>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, styles.sectionSpacing, { color: theme.colors.text }]}>{t('tracker.commanderTax')}</Text>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.sectionHelp, { color: theme.colors.textMuted }]}>{t('tracker.commanderTaxHelp')}</Text>
                  {getCommanderSources(selectedParticipant).map((source) => <CounterStepper player={playerName(selectedParticipant.id)} key={source.id} label={sourceName(selectedParticipant, source)} value={selectedState.commanderTax[source.id] ?? 0} step={2} disabled={!editable} onChange={(delta) => adjustTax(game.id, selectedParticipant.id, source.id, delta)} />)}
                </>
              ) : null}

              {game.format === 'commander' ? (
                <>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, styles.sectionSpacing, { color: theme.colors.text }]}>{t('tracker.commanderDamage')}</Text>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.sectionHelp, { color: theme.colors.textMuted }]}>{t('tracker.commanderDamageHelp')}</Text>
                  {editable ? (
                    <View style={styles.damageMode}>
                      <Text maxFontSizeMultiplier={1.5} style={[styles.damageLabel, { color: theme.colors.text }]}>{t('tracker.commanderDamageOnly')}</Text>
                      <Switch accessibilityLabel={t('tracker.commanderDamageOnly')} value={damageOnly} onValueChange={setDamageOnly} />
                    </View>
                  ) : null}
                  {sourceEntries.map(({ participant, source }) => {
                    const value = selectedState.commanderDamage[source.id] ?? 0;
                    return <CounterStepper player={playerName(selectedParticipant.id)} key={source.id} label={sourceName(participant, source)} value={value} disabled={!editable} emphasized={value >= 21} onChange={(delta) => adjustCommanderDamage(game.id, selectedParticipant.id, source.id, delta, !damageOnly)} />;
                  })}
                </>
              ) : null}

              <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, styles.sectionSpacing, { color: theme.colors.text }]}>{t('tracker.tableMarkers')}</Text>
              <View style={styles.markerButtons}>
                {([
                  ['monarch', 'crown'],
                  ['initiative', 'initiative'],
                ] as const).map(([marker, icon]) => {
                  const active = game.tracker.markers[marker] === selectedParticipant.id;
                  return <Pressable key={marker} accessibilityRole="button" accessibilityState={{ selected: active, disabled: !editable }} disabled={!editable} onPress={() => setMarker(game.id, marker, selectedParticipant.id)} style={({ pressed }) => [styles.markerButton, { borderColor: active ? theme.colors.lineStrong : theme.colors.line, backgroundColor: active || pressed ? theme.colors.atlas : theme.colors.surface }, !editable && styles.disabled]}><AppIcon name={icon} size={20} color={theme.colors.text} /><Text maxFontSizeMultiplier={1.35} style={[styles.markerButtonText, { color: theme.colors.text }]}>{t(`tracker.${marker}`)}</Text></Pressable>;
                })}
                <Pressable accessibilityRole="button" accessibilityState={{ selected: selectedHasCityBlessing, disabled: !editable || selectedHasCityBlessing }} disabled={!editable || selectedHasCityBlessing} onPress={() => toggleBlessing(game.id, selectedParticipant.id)} style={({ pressed }) => [styles.markerButton, { borderColor: selectedHasCityBlessing ? theme.colors.lineStrong : theme.colors.line, backgroundColor: selectedHasCityBlessing || pressed ? theme.colors.atlas : theme.colors.surface }, (!editable || selectedHasCityBlessing) && styles.disabled]}><AppIcon name="selected" size={20} color={theme.colors.text} /><Text maxFontSizeMultiplier={1.35} style={[styles.markerButtonText, { color: theme.colors.text }]}>{t('tracker.cityBlessing')}</Text></Pressable>
              </View>

              <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, styles.sectionSpacing, { color: theme.colors.text }]}>{t('tracker.dayNight')}</Text>
              <View style={styles.markerButtons}>
                {(['day', 'night'] as const).map((state) => <Pressable key={state} accessibilityRole="radio" accessibilityState={{ checked: game.tracker.markers.dayNight === state, disabled: !editable }} disabled={!editable} onPress={() => setDayNight(game.id, state)} style={({ pressed }) => [styles.markerButton, { borderColor: game.tracker.markers.dayNight === state ? theme.colors.lineStrong : theme.colors.line, backgroundColor: game.tracker.markers.dayNight === state || pressed ? theme.colors.atlas : theme.colors.surface }, !editable && styles.disabled]}><AppIcon name={state} size={20} color={theme.colors.text} /><Text maxFontSizeMultiplier={1.35} style={[styles.markerButtonText, { color: theme.colors.text }]}>{t(`tracker.${state}`)}</Text></Pressable>)}
              </View>
            </ScrollView>
          ) : null}
        </SafeAreaView>
        </View>
        {/* iOS presents one modal per view controller: over the counters sheet, the life
            editor is an overlay inside the sheet rather than a second, nested Modal. */}
        {selectedParticipant !== null && lifeEditorPlayerId !== null ? <View style={StyleSheet.absoluteFill}>{lifeEditorDialog}</View> : null}
      </Modal>

      <Modal animationType="fade" transparent visible={selectedPlayerId === null && lifeEditorPlayerId !== null} onRequestClose={() => setLifeEditorPlayerId(null)}>
        {lifeEditorDialog}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginTop: 16, gap: 12 },
  summary: { borderRadius: 16, overflow: 'hidden' },
  summaryWide: { flexDirection: 'row', alignItems: 'center' },
  summaryTopWide: { flex: 1, minHeight: 76, paddingVertical: 10 },
  summaryActionsWide: { flex: 1, borderTopWidth: 0, borderLeftWidth: StyleSheet.hairlineWidth },
  summaryTop: { minHeight: 104, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: 16 },
  summaryCopy: { flex: 1, minWidth: 0 },
  format: { fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3 },
  statusLine: { marginTop: 7, flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 13, fontWeight: '600' },
  timerBlock: { alignItems: 'flex-end' },
  timerLabel: { fontSize: 11, fontWeight: '600' },
  timer: { marginTop: 2, fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.8 },
  summaryActions: { height: 52, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  summaryButton: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  summaryButtonText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: '700' },
  summaryActionDivider: { width: StyleSheet.hairlineWidth, marginVertical: 10 },
  markerStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  markerChip: { maxWidth: '100%', minHeight: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11 },
  markerChipText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: cardGap, justifyContent: 'center' },
  rotated: { transform: [{ rotate: '180deg' }] },
  rotateButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  playerNameWide: { fontSize: 19, lineHeight: 25 },
  denseHeader: { minHeight: 44, paddingTop: 0 },
  denseReadout: { paddingBottom: 0 },
  denseCounters: { minHeight: 44, paddingVertical: 4 },
  playerCard: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  playerHeader: { minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  playerIdentity: { flex: 1, minWidth: 0 },
  playerName: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  playerMarkers: { marginTop: 1, fontSize: 10, lineHeight: 14, fontWeight: '600' },
  lifeReadout: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingBottom: 8 },
  life: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1.5 },
  lifeCaption: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  lifeLabel: { fontSize: 11, fontWeight: '600' },
  lifeActions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  lifeAdjust: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  lifeActionDivider: { width: StyleSheet.hairlineWidth, marginVertical: 9 },
  counterSummary: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  counterSummaryCopy: { flex: 1, minWidth: 0 },
  counterSummaryText: { fontSize: 11, lineHeight: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  counterSummaryMeta: { marginTop: 1, fontSize: 10, lineHeight: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.38 },
  sheetHost: { flex: 1, justifyContent: 'flex-end' },
  modalSafe: { flex: 1 },
  androidSheet: { height: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  modalHeader: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20 },
  modalTitleBlock: { flex: 1, minWidth: 0 },
  modalTitle: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  modalSubtitle: { marginTop: 2, fontSize: 12, lineHeight: 16 },
  closeButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  modalContent: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 48 },
  modalLifeRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  sectionTitle: { fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.2 },
  sectionSpacing: { marginTop: 28, marginBottom: 8 },
  sectionHelp: { marginBottom: 8, fontSize: 13, lineHeight: 18 },
  modalLifeValue: { marginTop: 2, fontSize: 38, lineHeight: 44, fontWeight: '700', fontVariant: ['tabular-nums'] },
  editLifeButton: { flexShrink: 1, minHeight: 48, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  editLifeText: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  quickLifeActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  quickLifeButton: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickLifeText: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  damageMode: { flexDirection: 'row', gap: 12, minHeight: 48, alignItems: 'center', marginBottom: 8 },
  damageLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  stepper: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  stepperCopy: { flex: 1, minWidth: 0 },
  stepperLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  stepperValue: { marginTop: 2, fontSize: 18, lineHeight: 23, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stepperActions: { flexDirection: 'row', gap: 8 },
  stepperButton: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  markerButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  markerButton: { maxWidth: '100%', minHeight: 48, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  markerButtonText: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  dialogScrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 380, borderRadius: 16, padding: 20 },
  dialogTitle: { fontSize: 19, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
  lifeInput: { height: 64, marginTop: 18, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 30, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  dialogActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  dialogButton: { flex: 1, minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  dialogButtonText: { fontSize: 15, fontWeight: '700' },
});
