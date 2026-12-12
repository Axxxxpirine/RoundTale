import {
  adjustCommanderDamage,
  adjustCommanderTax,
  adjustLife,
  adjustPlayerCounter,
  getCommanderSourceId,
  getPlayerThresholds,
  getStartingLife,
  parseLifeInput,
  setDayNight,
  setLife,
  resetGameTracker,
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

test('Brawl uses 25 life in a duel and 30 in multiplayer, including reset', () => {
  const source = game();
  const table = { ...source, format: 'brawl' as const, participants: [...source.participants, { ...source.participants[1]!, id: 'third' }] };
  expect(getStartingLife('brawl', 2)).toBe(25);
  expect(getStartingLife('brawl', 8)).toBe(30);
  const tracker = resetGameTracker(table);
  expect(tracker.startingLife).toBe(30);
  expect(tracker.players.third?.life).toBe(30);
  expect(normalizeGameTracker({ ...table, tracker: { ...tracker, startingLife: 25 } }).startingLife).toBe(25);
});

test('different partner sources never add up to the 21 combat damage threshold', () => {
  const a = getCommanderSourceId('them', 'first');
  const b = getCommanderSourceId('them', 'second');
  const one = adjustCommanderDamage(game().tracker, 'me', a, 11);
  const two = adjustCommanderDamage(one, 'me', b, 10);
  expect(getPlayerThresholds(two, 'me').commanderDamage).toBe(false);
  expect(getPlayerThresholds(adjustCommanderDamage(two, 'me', a, 10), 'me').commanderDamage).toBe(true);
});

test('commander combat damage can be recorded without changing life, including undo', () => {
  const tracker = game().tracker;
  const changed = adjustCommanderDamage(tracker, 'me', 'them', 7, false);
  expect(changed.players.me?.commanderDamage.them).toBe(7);
  expect(changed.players.me?.life).toBe(40);
  expect(undoTrackerAction(changed)).toEqual(tracker);
  const capped = setLife(tracker, 'me', -999);
  expect(undoTrackerAction(adjustCommanderDamage(capped, 'me', 'them', 2))).toEqual(capped);
});

test('undo understands damage history written before lifeDelta was introduced', () => {
  const original = game().tracker;
  const changed = adjustCommanderDamage(original, 'me', 'them', 12);
  const entry = changed.history[0]!;
  if (entry.kind === 'commanderDamage') delete entry.lifeDelta;
  expect(undoTrackerAction(changed)).toEqual(original);
});

test('re-selecting a table designation does not clear it, undo can restore the initial state', () => {
  const original = game().tracker;
  const day = setDayNight(original, 'day');
  expect(setDayNight(day, 'day')).toBe(day);
  expect(undoTrackerAction(day)).toEqual(original);
  const held = setTableMarker(original, 'initiative', 'them');
  expect(setTableMarker(held, 'initiative', 'them')).toBe(held);
});

test('life input rejects invalid numbers instead of silently clamping or rounding them', () => {
  for (const invalid of ['', '  ', '3.5', '2,5', '1e3', '0x10', '10000', '-1000']) expect(parseLifeInput(invalid)).toBeNull();
  expect(parseLifeInput(' −999 ')).toBe(-999);
  expect(parseLifeInput('0')).toBe(0);
  expect(parseLifeInput('9999')).toBe(9999);
});
