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
  View,
} from 'react-native';
import { ScrollViewMarker } from 'react-native-screens/experimental';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { getCommanderDisplayName } from '@/domain/commanders';
import { tableDisplayNames } from '@/domain/gameMath';
import { getCommanderSources, getPlayerThresholds, parseLifeInput } from '@/domain/gameTracker';
import type { Game, GameParticipant, PlayerCounterKind } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { AppIcon } from '@/components/ui/AppIcon';

import { LiveTable } from './LiveTable';
import { TableSurface } from './TableSurface';
import { useLifeChanges } from './useLifeChanges';

interface LiveGameTrackerProps {
  game: Game;
  editable: boolean;
  preview?: boolean;
}

const COUNTERS: PlayerCounterKind[] = ['poison', 'energy', 'experience'];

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

function KeepTableAwake() {
  useKeepAwake('magic-scorebook-live-game', { suppressDeactivateWarnings: true });
  return null;
}

export function LiveGameTracker({ game, editable, preview = false }: LiveGameTrackerProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const lifeChanges = useLifeChanges(game.id);
  const [sideways, setSideways] = useState(false);
  const [sheetFlipped, setSheetFlipped] = useState(false);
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

  const setLife = useAppStore((state) => state.setLife);
  const adjustCounter = useAppStore((state) => state.adjustPlayerCounter);
  const adjustTax = useAppStore((state) => state.adjustCommanderTax);
  const adjustCommanderDamage = useAppStore((state) => state.adjustCommanderDamage);
  const setMarker = useAppStore((state) => state.setTableMarker);
  const toggleBlessing = useAppStore((state) => state.toggleCityBlessing);
  const setDayNight = useAppStore((state) => state.setDayNight);
  const reset = useAppStore((state) => state.resetTracker);

  const selectedParticipant = game.participants.find((participant) => participant.id === selectedPlayerId) ?? null;
  const selectedState = selectedParticipant ? game.tracker.players[selectedParticipant.id] : null;
  const sheetChange = selectedParticipant && selectedState ? lifeChanges.delta(selectedParticipant.id, selectedState.life) : 0;
  const selectedHasCityBlessing = selectedParticipant ? game.tracker.markers.cityBlessing.includes(selectedParticipant.id) : false;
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
    lifeChanges.clear(lifeEditorPlayerId);
    setLife(game.id, lifeEditorPlayerId, value);
    setLifeEditorPlayerId(null);
  };

  const confirmReset = () => Alert.alert(t('tracker.resetTitle'), t('tracker.resetBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('tracker.resetConfirm'), style: 'destructive', onPress: () => { lifeChanges.clear(); reset(game.id); } },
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
    <>
      {!preview && focused && <KeepTableAwake />}
      <LiveTable
        game={game}
        editable={editable}
        preview={preview}
        names={tableNames}
        lifeChanges={lifeChanges}
        onSidewaysChange={setSideways}
        onOpenCounters={(id, flipped) => {
          setSheetFlipped(flipped);
          setSelectedPlayerId(id);
        }}
        onEditLife={openLifeEditor}
        onReset={confirmReset}
      />
      {/* A sideways sheet opens across the full width of the table. */}
      <Modal
        animationType={sideways ? 'fade' : 'slide'}
        transparent={Platform.OS === 'android'}
        presentationStyle={Platform.OS === 'ios' && !sideways ? 'pageSheet' : 'overFullScreen'}
        visible={selectedParticipant !== null}
        onRequestClose={closeSheet}
      >
        <View style={[styles.sheetHost, Platform.OS === 'android' && { backgroundColor: theme.colors.scrim }]}>
          <SafeAreaView style={[Platform.OS === 'android' ? styles.androidSheet : styles.modalSafe, { backgroundColor: theme.colors.background }]}>
            <TableSurface sideways={sideways} flipped={sheetFlipped}>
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
                // iOS 26+ can blur the first controls in a rotated scroll view.
                <ScrollViewMarker style={styles.modalSafe} scrollEdgeEffects={{ top: 'hidden', bottom: 'hidden' }}>
                  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent}>
                    <View style={styles.modalLifeRow}>
                      <View>
                        <Text maxFontSizeMultiplier={1.4} style={[styles.sectionTitle, { color: theme.colors.text }]}>{t('tracker.life')}</Text>
                        <Text maxFontSizeMultiplier={1.2} style={[styles.modalLifeValue, { color: theme.colors.text }]}>
                          {selectedState.life}
                          {sheetChange !== 0 && (
                            <Text style={[styles.sheetChange, { color: sheetChange > 0 ? theme.colors.success : theme.colors.error }]}>
                              {sheetChange > 0 ? ' (+' + sheetChange + ')' : ' (−' + Math.abs(sheetChange) + ')'}
                            </Text>
                          )}
                        </Text>
                      </View>
                      {editable ? <Pressable accessibilityRole="button" onPress={() => openLifeEditor(selectedParticipant.id)} style={({ pressed }) => [styles.editLifeButton, { borderColor: theme.colors.line, backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface }]}><AppIcon name="edit" size={19} color={theme.colors.text} /><Text maxFontSizeMultiplier={1.3} style={[styles.editLifeText, { color: theme.colors.text }]}>{t('tracker.directEdit')}</Text></Pressable> : null}
                    </View>
                    <View style={styles.quickLifeActions}>
                      {[-10, -1, 1, 10].map((delta) => <Pressable key={delta} accessibilityRole="button" accessibilityLabel={`${playerName(selectedParticipant.id)}, ${t(delta < 0 ? 'tracker.decreaseLifeBy' : 'tracker.increaseLifeBy', { count: Math.abs(delta) })}`} accessibilityValue={{ text: String(selectedState.life) }} disabled={!editable} onPress={() => lifeChanges.adjust(selectedParticipant.id, delta)} style={({ pressed }) => [styles.quickLifeButton, { borderColor: theme.colors.line, backgroundColor: pressed ? theme.colors.atlas : theme.colors.surface }, !editable && styles.disabled]}><Text style={[styles.quickLifeText, { color: theme.colors.text }]}>{delta > 0 ? `+${delta}` : delta}</Text></Pressable>)}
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
                </ScrollViewMarker>
              ) : null}
            </TableSurface>
          </SafeAreaView>
        </View>
        {/* iOS presents one modal per view controller: over the counters sheet, the life
            editor is an overlay inside the sheet rather than a second, nested Modal. */}
        {selectedParticipant !== null && lifeEditorPlayerId !== null ? <View style={StyleSheet.absoluteFill}>{lifeEditorDialog}</View> : null}
      </Modal>

      <Modal animationType="fade" transparent visible={selectedPlayerId === null && lifeEditorPlayerId !== null} onRequestClose={() => setLifeEditorPlayerId(null)}>
        {lifeEditorDialog}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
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
  sheetChange: { fontSize: 18, fontWeight: '700' },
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
