import {
  adjustCommanderDamage,
  adjustCommanderTax,
  adjustLife,
  adjustPlayerCounter,
  getCommanderSourceId,
  getPlayerThresholds,
  getStartingLife,
  normalizeGameTracker,
  setTableMarker,
  toggleCityBlessing,
  undoTrackerAction,
} from '../gameTracker';
import type { Game } from '../types';

function game(overrides: Partial<Game> = {}): Game {
  const base = {
    id: 'g-1', organizerId: 'me', format: 'commander' as const, customFormatName: null, status: 'live' as const,
    participants: [
      { id: 'me', kind: 'account' as const, displayName: 'Joey', userId: 'me', response: 'organizer' as const, seat: 0, commanders: [{ id: 'atraxa', name: 'Atraxa', imageUri: null }] },
      { id: 'them', kind: 'account' as const, displayName: 'Léa', userId: 'them', response: 'accepted' as const, seat: 1, commanders: [] },
    ],
    playedAt: 1_000, startedAt: 1_000, activeSegmentStartedAt: 1_000, endedAt: null,
    accumulatedDurationMs: 0, result: null, rating: { count: 0, average: null, visible: false },
    ratingsByUser: {}, corrections: [], revision: 1, updatedAt: 1_000,
  };
  const tracker = normalizeGameTracker(base);
  return { ...base, tracker, ...overrides };
}

describe('game tracker rules', () => {
  test('uses official starting totals for supported formats', () => {
    expect(getStartingLife('commander')).toBe(40);
    expect(getStartingLife('brawl')).toBe(25);
    expect(getStartingLife('modern')).toBe(20);
  });

  test('applies commander damage to the same life change and can undo it atomically', () => {
    const subject = game();
    const sourceId = getCommanderSourceId('me', 'atraxa');
    const changed = adjustCommanderDamage(subject.tracker, 'them', sourceId, 7);
    expect(changed.players.them?.life).toBe(33);
    expect(changed.players.them?.commanderDamage[sourceId]).toBe(7);
    expect(undoTrackerAction(changed).players.them).toEqual(subject.tracker.players.them);
  });

  test('tracks poison and commander damage loss thresholds independently', () => {
    const subject = game();
    const poisoned = adjustPlayerCounter(subject.tracker, 'them', 'poison', 10);
    expect(getPlayerThresholds(poisoned, 'them')).toEqual({ life: false, poison: true, commanderDamage: false, reached: true });
    const commanderLoss = adjustCommanderDamage(subject.tracker, 'them', getCommanderSourceId('me', 'atraxa'), 21);
    expect(getPlayerThresholds(commanderLoss, 'them').commanderDamage).toBe(true);
  });

  test('never lets non-life counters or commander tax become negative', () => {
    const subject = game();
    expect(adjustPlayerCounter(subject.tracker, 'them', 'energy', -3)).toBe(subject.tracker);
    expect(adjustCommanderTax(subject.tracker, 'me', getCommanderSourceId('me', 'atraxa'), -2)).toBe(subject.tracker);
  });

  test('supports exclusive and persistent multiplayer markers with undo', () => {
    const subject = game();
    const crowned = setTableMarker(subject.tracker, 'monarch', 'me');
    const transferred = setTableMarker(crowned, 'monarch', 'them');
    expect(transferred.markers.monarch).toBe('them');
    expect(undoTrackerAction(transferred).markers.monarch).toBe('me');
    const blessed = toggleCityBlessing(subject.tracker, 'me');
    expect(blessed.markers.cityBlessing).toEqual(['me']);
    expect(toggleCityBlessing(blessed, 'me')).toBe(blessed);
    expect(undoTrackerAction(blessed).markers.cityBlessing).toEqual([]);
  });

  test('keeps an editable negative life total for effects that prevent losing', () => {
    const changed = adjustLife(game().tracker, 'me', -45);
    expect(changed.players.me?.life).toBe(-5);
    expect(getPlayerThresholds(changed, 'me').life).toBe(true);
  });
});
