import { countHistoryFilters, EMPTY_HISTORY_FILTERS, filterHistory, getHistoryPlayers } from '../historyFilters';
import { normalizeGameTracker } from '../gameTracker';
import type { Game } from '../types';

function game(id: string, overrides: Partial<Game> = {}): Game {
  const base: Omit<Game, 'tracker'> = {
    id, organizerId: 'me', format: 'standard', customFormatName: null, status: 'completed',
    participants: [
      { id: `${id}-me`, kind: 'account', displayName: 'Joey', userId: 'me', response: 'organizer', seat: 0, commanders: [] },
      { id: `${id}-lea`, kind: 'account', displayName: 'Léa', userId: 'lea', response: 'accepted', seat: 1, commanders: [] },
    ],
    playedAt: 900_000, startedAt: 900_000, activeSegmentStartedAt: null, endedAt: 960_000, accumulatedDurationMs: 60_000,
    result: { type: 'winner', winnerParticipantId: `${id}-me` }, rating: { count: 0, average: null, visible: false }, ratingsByUser: {}, corrections: [], revision: 1, updatedAt: 960_000,
  };
  const merged = { ...base, ...overrides } as Omit<Game, 'tracker'>;
  return { ...merged, tracker: overrides.tracker ?? normalizeGameTracker(merged) };
}

test('combines format, player, commander, victory and period filters', () => {
  const recent = game('recent', {
    format: 'commander',
    participants: [
      { id: 'recent-me', kind: 'account', displayName: 'Joey', userId: 'me', response: 'organizer', seat: 0, commanders: [{ id: 'atraxa', name: 'Atraxa', imageUri: null }] },
      { id: 'recent-lea', kind: 'account', displayName: 'Léa', userId: 'lea', response: 'accepted', seat: 1, commanders: [] },
    ],
    playedAt: 900_000,
  });
  const lost = game('lost', { playedAt: 950_000, result: { type: 'winner', winnerParticipantId: 'lost-lea' } });
  const filtered = filterHistory([recent, lost], { format: 'commander', player: 'Léa', commanderId: 'atraxa', outcome: 'won', period: '30d' }, 'me', 1_000_000);
  expect(filtered.map((item) => item.id)).toEqual(['recent']);
});

test('matches legacy print ids and new Oracle ids through the canonical name', () => {
  const legacy = game('legacy', {
    participants: [{ id: 'legacy-me', kind: 'account', displayName: 'Joey', userId: 'me', response: 'organizer', seat: 0, commanders: [{ id: 'old-print-id', name: "Atraxa, Praetors' Voice", imageUri: null }] }],
  });
  const oracleIdentity = "atraxa, praetors' voice";
  expect(filterHistory([legacy], { ...EMPTY_HISTORY_FILTERS, commanderId: oracleIdentity }, 'me')).toEqual([legacy]);
});

test('counts only non-default filters', () => {
  expect(countHistoryFilters(EMPTY_HISTORY_FILTERS)).toBe(0);
  expect(countHistoryFilters({ ...EMPTY_HISTORY_FILTERS, player: 'Léa', period: '90d' })).toBe(2);
});

test('won games require the same confirmation as personal statistics', () => {
  const votes = { ...EMPTY_HISTORY_FILTERS, outcome: 'won' as const };
  const pending = game('pending');
  pending.participants[0]!.response = 'pending';
  const live = game('live', { status: 'live' });
  const won = game('completed');
  expect(filterHistory([pending, live, won], votes, 'me')).toEqual([won]);
  expect(filterHistory([won], votes, undefined)).toEqual([]);
});

test('the player filter separates accounts and guests with the same display name', () => {
  const account = game('first');
  const guest = game('second');
  Object.assign(guest.participants[1]!, { userId: null, kind: 'guest' });
  const choices = getHistoryPlayers([account, guest], [{ uid: 'lea', status: 'accepted', handle: 'lea77', photoUrl: null, displayName: 'Léa' }]);
  expect(choices).toContainEqual({ value: 'account:lea', label: 'Léa · @lea77' });
  expect(choices).toContainEqual({ value: 'guest:léa', label: 'Léa' });
  for (const [player, result] of [['account:lea', account], ['guest:léa', guest]] as const) {
    expect(filterHistory([account, guest], { ...EMPTY_HISTORY_FILTERS, player }, 'me')).toEqual([result]);
  }
});
