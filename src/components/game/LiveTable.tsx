import { useLayoutEffect, useState } from 'react';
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
import { TableSurface } from './TableSurface';
import { swapSeats, trackerLayout } from './trackerLayout';
import { useSeatDrag } from './useSeatDrag';
import type { useLifeChanges } from './useLifeChanges';
import { LifeAdjustButton } from './LifeAdjustButton';
import { ElapsedText } from './useElapsed';

interface TableProps {
  game: Game;
  names: ReadonlyMap<string, string>;
  editable: boolean;
  preview: boolean;
  lifeChanges: ReturnType<typeof useLifeChanges>;
  onSidewaysChange: (sideways: boolean) => void;
  onOpenCounters: (id: string, flipped: boolean) => void;
  onEditLife: (id: string) => void;
  onReset: () => void;
}

export function LiveTable({ game, names, editable, preview, lifeChanges, onSidewaysChange, onOpenCounters, onEditLife, onReset }: TableProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { windowTop } = usePageLayout();
  const [menu, setMenu] = useState(false);
  const [{ height, width }, setSize] = useState({ height: 0, width: 0 });
  const undo = useAppStore((state) => state.undoTrackerAction);
  const pause = useAppStore((state) => state.pauseGame);
  const resume = useAppStore((state) => state.resumeGame);
  const paused = game.status === 'paused';
  const count = game.participants.length;
  const duel = count === 2;
  const { sideways, bottom, dense, inset, gap, edge, cardWidth, lifeSize } = trackerLayout(width, height, count);
  useLayoutEffect(() => onSidewaysChange(sideways), [onSidewaysChange, sideways]);
  const compact = duel && dense && width >= 500;
  const narrow = cardWidth < 235;
  const [order, setOrder] = useState<string[]>([]);
  const [turned, setTurned] = useState<number[]>([]);
  const [aligned, setAligned] = useState(false);
  const byId = new Map(game.participants.map((seat) => [seat.id, seat]));
  // Only the local display order changes. Stored seat numbers and the result
  // stay attached to the original participants, including after a sync.
  const ids = order.filter((id) => byId.has(id));
  for (const seat of game.participants) {
    if (!ids.includes(seat.id)) {
      if (seat.userId === game.organizerId) ids.unshift(seat.id);
      else ids.push(seat.id);
    }
  }
  const { cards, handlers, drag } = useSeatDrag((from, to) => setOrder(swapSeats(ids, from, to)));
  const rotated = (index: number) => (!aligned && index >= bottom) !== turned.includes(index);
  const allUpright = ids.every((_, index) => !rotated(index));
  const rotate = (index: number) => setTurned((current) => current.includes(index)
    ? current.filter((item) => item !== index) : [...current, index]);

  function card(seat: GameParticipant, index: number) {
    const upper = index >= bottom;
    const flipped = rotated(index);
    const canRotate = !duel || upper;
    const id = seat.id;
    const player = game.tracker.players[id];
    if (!player) return null;
    const name = names.get(id) ?? seat.displayName;
    const { life, counters, commanderDamage } = player;
    const delta = lifeChanges.delta(id, life);
    const highlighted = drag?.target === id || drag?.source === id;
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
      t(narrow && (counters.energy || counters.experience) ? 'tracker.poisonShort' : 'tracker.poison') + ' ' + counters.poison,
      game.format === 'commander' && t(narrow ? 'tracker.commanderDamageShort' : 'tracker.damageLabel') + ' ' + maxDamage,
      counters.energy > 0 && t('tracker.energyShort') + ' ' + counters.energy,
      counters.experience > 0 && t('tracker.experienceShort') + ' ' + counters.experience,
    ].filter(Boolean).join(narrow ? ' · ' : '   ·   ');
    const button = (delta: -1 | 1) => (
      <LifeAdjustButton name={name} life={life} large={!narrow} delta={delta} disabled={!editable}
        onAdjust={(amount) => lifeChanges.adjust(id, amount)} />
    );
    return (
      <View key={id} collapsable={false} ref={(node) => { if (node) cards.set(id, node); else cards.delete(id); }}
        testID={duel ? (upper ? 'duel-top' : 'duel-bottom') : 'seat-' + index}
        style={[
          styles.card, compact && styles.compact, flipped && styles.rotated,
          { backgroundColor: colors.surface, borderColor: thresholds.reached ? colors.error : colors.line },
          highlighted && { borderColor: colors.coral, borderWidth: 2 },
          drag?.source === id && { opacity: 0.65 },
        ]}>
        <View {...(!duel && !preview ? handlers(id) : {})} style={compact ? styles.side : { height: edge }}>
          <Pressable accessibilityRole={canRotate ? 'button' : 'text'}
            accessibilityLabel={[canRotate ? t('tracker.rotateCard', { name }) : name, labels, warnings].filter(Boolean).join(', ')}
            accessibilityHint={!duel && !preview ? t('tracker.seatHint') : undefined}
            accessibilityState={{ selected: flipped }} disabled={!canRotate} onPress={() => rotate(index)}
            style={({ pressed }) => [styles.header, pressed && { backgroundColor: colors.atlas }]}>
            {thresholds.reached ? <AppIcon name="warning" size={16} color={colors.error} /> :
              canRotate && <AppIcon name="rotate" size={narrow ? 14 : 18} color={colors.textMuted} />}
            <View style={styles.identity}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.35} style={[styles.name, narrow && styles.smallName, { color: colors.text }]}>{name}</Text>
              {labels ? <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.labels, { color: colors.textMuted }]}>{labels}</Text> : null}
            </View>
            {delta !== 0 ? (
              <Text testID={'life-change-' + id} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit
                maxFontSizeMultiplier={1.2} style={[styles.delta, narrow && styles.smallDelta, { color: delta > 0 ? colors.success : colors.error }]}>
                {delta > 0 ? '(+' + delta + ')' : '(−' + Math.abs(delta) + ')'}
              </Text>
            ) : canRotate && <View style={{ width: narrow ? 14 : 18 }} />}
          </Pressable>
        </View>
        <View style={styles.lifeRow}>
          {button(-1)}
          <Pressable accessibilityRole="button" disabled={!editable} accessibilityState={{ disabled: !editable }}
            accessibilityLabel={editable ? t('tracker.editLife', { name, life }) : `${name}, ${t('tracker.life')}, ${life}`}
            onPress={() => onEditLife(id)} style={({ pressed }) => [styles.readout, narrow && styles.smallReadout, pressed && { backgroundColor: colors.atlas }]}>
            <Text adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.1}
              style={[styles.life, { fontSize: lifeSize, color: thresholds.life ? colors.error : colors.text }]}>{life}</Text>
          </Pressable>
          {button(1)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('tracker.openCounters', { name })}
          accessibilityValue={{ text: summary }} onPress={() => onOpenCounters(id, flipped)}
          style={({ pressed }) => [styles.counters, compact ? styles.side : { height: edge }, narrow && styles.smallCounters, { borderColor: colors.line }, pressed && { backgroundColor: colors.atlas }]}>
          <Text adjustsFontSizeToFit numberOfLines={2} maxFontSizeMultiplier={1.3} style={[styles.summary, narrow && styles.smallSummary, { color: thresholds.poison || thresholds.commanderDamage ? colors.error : colors.textMuted }]}>{summary}</Text>
          <AppIcon name="chevron" size={13} color={colors.textMuted} />
        </Pressable>
      </View>
    );
  }

  const row = (start: number, end: number) => (
    <View testID={start ? 'row-top' : 'row-bottom'} style={[styles.row, { gap }]}>
      {ids.slice(start, end).map((id, i) => card(byId.get(id)!, start + i))}
    </View>
  );

  const action = (label: string, run?: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => { setMenu(false); run?.(); }}
      style={({ pressed }) => [styles.action, { borderColor: colors.line }, pressed && { backgroundColor: colors.atlas }]}>
      <Text maxFontSizeMultiplier={1.5} style={[styles.actionText, { color: disabled ? colors.textMuted : colors.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="tracker-grid" style={[styles.root, !preview && { marginTop: windowTop }]} onLayout={(event) => setSize(event.nativeEvent.layout)}>
      <TableSurface sideways={sideways} flipped={false}>
        <View style={[styles.table, { gap, padding: inset }]}>
          {row(bottom, count)}
          <View style={styles.bar}>
            <View style={editable ? styles.tools : styles.viewerTools}>
              {!preview && <NavigationBackButton fallback="/(tabs)/games" />}
              {(editable || !duel) && (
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
              ) : <Text numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={1.25} style={[styles.labels, { color: colors.textMuted }]}>{t('tracker.readOnly')}</Text>}
            </View>
          </View>
          {row(0, bottom)}
        </View>
        {menu && (
          <View accessibilityViewIsModal onAccessibilityEscape={() => setMenu(false)} style={[styles.overlay, { backgroundColor: colors.scrim }]}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setMenu(false)} />
            <ScrollView alwaysBounceVertical={false} style={[styles.menu, { backgroundColor: colors.surface }]}>
              {editable && action(paused ? t('live.resume') : t('live.pause'), () => paused ? resume(game.id) : pause(game.id))}
              {editable && action(t('tracker.undoLast'), () => { lifeChanges.clear(); undo(game.id); }, !game.tracker.history.length)}
              {!duel && (
                <>
                  {action(allUpright ? t('tracker.faceToFace') : t('tracker.alignCards'), () => {
                    setAligned(!allUpright);
                    setTurned([]);
                  })}
                  <Text style={[styles.hint, { color: colors.textMuted }]}>{t('tracker.seatHint')}</Text>
                </>
              )}
              {editable && action(t('tracker.reset'), onReset)}
              {action(t('common.close'))}
            </ScrollView>
          </View>
        )}
      </TableSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  table: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  card: { flex: 1, borderWidth: 1, borderRadius: 15, overflow: 'hidden' },
  rotated: { transform: [{ rotate: '180deg' }] },
  compact: { flexDirection: 'row' },
  header: { flex: 1, paddingHorizontal: 8, gap: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1 },
  delta: { maxWidth: '38%', fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  smallDelta: { fontSize: 15 },
  smallName: { fontSize: 15 },
  smallCounters: { gap: 2, paddingHorizontal: 4, paddingVertical: 0 },
  smallSummary: { fontSize: 12 },
  smallReadout: { width: '42%' },
  hint: { textAlign: 'center', fontSize: 13, paddingHorizontal: 16, paddingVertical: 8 },
  name: { textAlign: 'center', fontSize: 18, fontWeight: '700' },
  labels: { fontSize: 12, textAlign: 'center', fontWeight: '600' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  lifeRow: { flex: 1, flexDirection: 'row' },
  readout: { width: '52%', alignItems: 'center', justifyContent: 'center' },
  life: { fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -2 },
  counters: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 5, paddingHorizontal: 10, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  summary: { flexShrink: 1, fontSize: 14, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  side: { width: '26%', borderTopWidth: 0 },
  bar: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  viewerTools: { flexDirection: 'row', alignItems: 'center' },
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
