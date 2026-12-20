import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppIcon } from '@/components/ui/AppIcon';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { usePageLayout } from '@/components/ui/layout';
import { getPlayerThresholds } from '@/domain/gameTracker';
import type { Game, GameParticipant } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { LifeAdjustButton } from './LifeAdjustButton';
import { ElapsedText } from './useElapsed';

interface DuelProps {
  game: Game;
  names: ReadonlyMap<string, string>;
  editable: boolean;
  topRotated: boolean;
  onRotate: () => void;
  onOpenCounters: (id: string) => void;
  onEditLife: (id: string) => void;
  onReset: () => void;
}

export function DuelTable({ game, names, editable, topRotated, onRotate, onOpenCounters, onEditLife, onReset }: DuelProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { windowTop } = usePageLayout();
  const [menu, setMenu] = useState(false);
  const [{ height, width }, setSize] = useState({ height: 0, width: 0 });
  const adjustLife = useAppStore((state) => state.adjustLife);
  const undo = useAppStore((state) => state.undoTrackerAction);
  const pause = useAppStore((state) => state.pauseGame);
  const resume = useAppStore((state) => state.resumeGame);
  const paused = game.status === 'paused';
  // Short, wide windows put names and counters beside the life total.
  // Narrow windows keep the stacked controls and can scroll when necessary.
  const compact = width >= 500 && height < 410;
  const lifeSize = Math.max(46, Math.min(180, Math.floor((height - 240) * 0.35)));
  const [first, second] = game.participants;
  if (!first || !second) return null;
  const [top, bottom] = first.userId === game.organizerId ? [second, first] : [first, second];

  function card(seat: GameParticipant, upper: boolean) {
    const id = seat.id;
    const player = game.tracker.players[id];
    if (!player) return null;
    const name = names.get(id) ?? seat.displayName;
    const { life, counters, commanderDamage } = player;
    const thresholds = getPlayerThresholds(game.tracker, id);
    const maxDamage = Math.max(0, ...Object.values(commanderDamage));
    const markers = game.tracker.markers;
    const labels = [
      markers.monarch === id && t('tracker.monarch'),
      markers.initiative === id && t('tracker.initiative'),
      markers.cityBlessing.includes(id) && t('tracker.cityBlessing'),
      markers.dayNight && t(`tracker.${markers.dayNight}`),
    ].filter(Boolean).join(' · ');
    const warnings = [
      thresholds.life && t('tracker.thresholdLife'),
      thresholds.poison && t('tracker.thresholdPoison'),
      thresholds.commanderDamage && t('tracker.thresholdCommander'),
    ].filter(Boolean).join('. ');
    const summary = [
      t('tracker.poison') + ' ' + counters.poison,
      game.format === 'commander' && t('tracker.damageLabel') + ' ' + maxDamage,
      counters.energy > 0 && t('tracker.energyShort') + ' ' + counters.energy,
      counters.experience > 0 && t('tracker.experienceShort') + ' ' + counters.experience,
    ].filter(Boolean).join('   ·   ');
    const button = (delta: -1 | 1) => (
      <LifeAdjustButton name={name} life={life} large delta={delta} disabled={!editable}
        onAdjust={(amount) => adjustLife(game.id, id, amount)} />
    );
    return (
      <View testID={upper ? 'duel-top' : 'duel-bottom'} style={[
        styles.card, compact && styles.compact, upper && topRotated && styles.rotated,
        { backgroundColor: colors.surface, borderColor: thresholds.reached ? colors.error : colors.line },
      ]}>
        <View style={[styles.header, compact && styles.side]}>
          <View accessible accessibilityLabel={[name, labels, warnings].filter(Boolean).join(', ')} style={[styles.identity, compact && styles.compactIdentity]}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.45} style={[styles.name, { color: colors.text }]}>{name}</Text>
            {labels ? <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={[styles.labels, { color: colors.textMuted }]}>{labels}</Text> : null}
          </View>
          {thresholds.reached && <View style={styles.warning}><AppIcon name="warning" size={18} color={colors.error} /></View>}
          {upper && (
            <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.rotateCard', { name })}
              accessibilityState={{ selected: topRotated }} onPress={onRotate} style={[styles.icon, styles.rotateButton]}>
              <AppIcon name="rotate" size={19} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <View style={styles.lifeRow}>
          {button(-1)}
          <Pressable accessibilityRole="button" disabled={!editable} accessibilityState={{ disabled: !editable }}
            accessibilityLabel={editable ? t('tracker.editLife', { name, life }) : `${name}, ${t('tracker.life')}, ${life}`}
            onPress={() => onEditLife(id)} style={({ pressed }) => [styles.readout, pressed && { backgroundColor: colors.atlas }]}>
            <Text adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.1}
              style={[styles.life, { fontSize: lifeSize, color: thresholds.life ? colors.error : colors.text }]}>{life}</Text>
          </Pressable>
          {button(1)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.openCounters', { name })}
          accessibilityValue={{ text: summary }} onPress={() => onOpenCounters(id)}
          style={({ pressed }) => [styles.counters, compact && styles.side, { borderColor: colors.line }, pressed && { backgroundColor: colors.atlas }]}>
          <Text maxFontSizeMultiplier={1.35} style={[styles.summary, { color: thresholds.poison || thresholds.commanderDamage ? colors.error : colors.textMuted }]}>{summary}</Text>
          <AppIcon name="chevron" size={13} color={colors.textMuted} />
        </Pressable>
      </View>
    );
  }

  const action = (label: string, run?: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => { setMenu(false); run?.(); }}
      style={({ pressed }) => [styles.action, { borderColor: colors.line }, pressed && { backgroundColor: colors.atlas }]}>
      <Text maxFontSizeMultiplier={1.5} style={[styles.actionText, { color: disabled ? colors.textMuted : colors.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.root, { marginTop: windowTop }]} onLayout={(event) => setSize(event.nativeEvent.layout)}>
      <ScrollView contentContainerStyle={styles.table} alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
        {card(top, true)}
        <View style={styles.bar}>
          <View style={editable ? styles.tools : styles.icon}>
            <NavigationBackButton fallback="/(tabs)/games" />
            {editable && (
              <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.gameOptions')} style={styles.icon} onPress={() => setMenu(true)}>
                <AppIcon name="more" size={22} color={colors.text} />
              </Pressable>
            )}
          </View>
          <View style={styles.clock}>
            {paused ? <AppIcon name="pause" size={14} color={colors.coral} /> : <View style={[styles.dot, { backgroundColor: colors.success }]} />}
            <ElapsedText status={game.status} accumulatedDurationMs={game.accumulatedDurationMs}
              activeSegmentStartedAt={game.activeSegmentStartedAt} accessibilityHint={paused ? t('home.pausedState') : t('home.elapsed')}
              adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.time, { color: colors.textMuted }]} />
          </View>
          <View style={[styles.end, !editable && styles.spectator]}>
            {editable ? (
              <Pressable accessibilityRole="button" onPress={() => router.push(`/game/${game.id}/finish`)} style={styles.finish}>
                <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={[styles.finishText, { color: colors.coral }]}>{t('live.finish')}</Text>
              </Pressable>
            ) : <Text maxFontSizeMultiplier={1.25} style={[styles.labels, { color: colors.textMuted }]}>{t('tracker.readOnly')}</Text>}
          </View>
        </View>
        {card(bottom, false)}
      </ScrollView>
      {menu && editable && (
        <View accessibilityViewIsModal onAccessibilityEscape={() => setMenu(false)} style={[styles.overlay, { backgroundColor: colors.scrim }]}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setMenu(false)} />
          <ScrollView alwaysBounceVertical={false} style={[styles.menu, { backgroundColor: colors.surface }]}>
            {action(paused ? t('live.resume') : t('live.pause'), () => paused ? resume(game.id) : pause(game.id))}
            {action(t('tracker.undoLast'), () => undo(game.id), !game.tracker.history.length)}
            {action(t('tracker.reset'), onReset)}
            {action(t('common.close'))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  table: { flexGrow: 1, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  card: { flexGrow: 1, flexBasis: 0, minHeight: 154, borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  rotated: { transform: [{ rotate: '180deg' }] },
  compact: { flexDirection: 'row', minHeight: 88, alignItems: 'stretch' },
  header: { minHeight: 48, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1, paddingHorizontal: 44 },
  compactIdentity: { paddingHorizontal: 0, paddingRight: 28 },
  rotateButton: { position: 'absolute', right: 0 },
  warning: { position: 'absolute', left: 6, top: 4 },
  name: { textAlign: 'center', fontSize: 18, fontWeight: '700' },
  labels: { fontSize: 12, textAlign: 'center', fontWeight: '600' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  lifeRow: { flex: 1, flexDirection: 'row', minHeight: 52 },
  readout: { width: '52%', alignItems: 'center', justifyContent: 'center' },
  life: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -2 },
  counters: { minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 5, paddingHorizontal: 10, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  summary: { flexShrink: 1, fontSize: 14, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  side: { width: '26%', borderTopWidth: 0 },
  bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tools: { flex: 1, minWidth: 88, flexDirection: 'row' },
  clock: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, width: 7, borderRadius: 4 },
  time: { flexShrink: 1, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  end: { flex: 1, minWidth: 88, alignItems: 'flex-end' },
  spectator: { flex: 2, paddingHorizontal: 8 },
  finish: { minHeight: 44, paddingHorizontal: 6, justifyContent: 'center' },
  finishText: { fontSize: 15, fontWeight: '600' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', padding: 16 },
  menu: { width: '100%', maxWidth: 360, flexGrow: 0, borderRadius: 16 },
  action: { minHeight: 52, alignItems: 'center', justifyContent: 'center', padding: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  actionText: { textAlign: 'center', fontSize: 17, fontWeight: '600' },
});
