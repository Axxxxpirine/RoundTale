import { buildRatingAggregate, calculateStats, formatDuration, getElapsedMs, isGameResultValid, tableDisplayNames } from '../gameMath';
import { normalizeGameTracker } from '../gameTracker';
import type { CommanderRef, Game, GameParticipant } from '../types';

const atraxa: CommanderRef = { id: 'atraxa', name: 'Atraxa', imageUri: null };
const background: CommanderRef = { id: 'background', name: 'Raised by Giants', imageUri: null };

function participant(overrides: Partial<GameParticipant> = {}): GameParticipant {
  return {
    id: 'p-me', kind: 'account', displayName: 'Joey', userId: 'me', response: 'accepted', seat: 0, commanders: [], ...overrides,
  };
}

function game(overrides: Partial<Game> = {}): Game {
  const base: Omit<Game, 'tracker'> = {
    id: 'g-1', organizerId: 'me', format: 'commander', customFormatName: null, status: 'completed',
    participants: [participant({ response: 'organizer' }), participant({ id: 'p-them', userId: 'them', displayName: 'Léa', seat: 1 })],
    playedAt: 1_000, startedAt: 1_000, activeSegmentStartedAt: null, endedAt: 61_000,
    accumulatedDurationMs: 60_000, result: { type: 'winner', winnerParticipantId: 'p-me' },
    rating: { count: 0, average: null, visible: false }, ratingsByUser: {}, corrections: [], revision: 1, updatedAt: 61_000,
  };
  return { ...base, tracker: normalizeGameTracker(base), ...overrides };
}

describe('game timer', () => {
  test('rebuilds elapsed time from a persisted live segment after restart', () => {
    expect(getElapsedMs(game({ status: 'live', accumulatedDurationMs: 15_000, activeSegmentStartedAt: 20_000 }), 50_000)).toBe(45_000);
  });

  test('does not add wall time while paused', () => {
    expect(getElapsedMs(game({ status: 'paused', accumulatedDurationMs: 83_000, activeSegmentStartedAt: null }), 500_000)).toBe(83_000);
  });

  test('formats long sessions with stable fields', () => {
    expect(formatDuration(3_661_900)).toBe('01:01:01');
  });
});

describe('private ratings', () => {
  test('hides an average until two accounts have rated', () => {
    expect(buildRatingAggregate({ me: 5 })).toEqual({ count: 1, average: 5, visible: false });
    expect(buildRatingAggregate({ me: 5, them: 4 })).toEqual({ count: 2, average: 4.5, visible: true });
  });
});

describe('results and statistics', () => {
  test('accepts a seated winner and rejects an unknown winner', () => {
    const subject = game();
    expect(isGameResultValid(subject, { type: 'winner', winnerParticipantId: 'p-them' })).toBe(true);
    expect(isGameResultValid(subject, { type: 'winner', winnerParticipantId: 'missing' })).toBe(false);
    expect(isGameResultValid(subject, { type: 'draw', winnerParticipantId: null })).toBe(true);
  });

  test('counts only completed accepted games and both Commander slots', () => {
    const eligible = game({ participants: [participant({ response: 'organizer', commanders: [atraxa, background] })] });
    const pending = game({ id: 'g-pending', participants: [participant({ response: 'pending' })] });
    const live = game({ id: 'g-live', status: 'live' });
    const stats = calculateStats([eligible, pending, live], 'me');
    expect(stats.gamesPlayed).toBe(1);
    expect(stats.wins).toBe(1);
    expect(stats.favoriteFormat).toBe('commander');
    expect(stats.favoriteCommander).toEqual(atraxa);
  });

  test('uses corrected facts instead of accumulating an earlier result', () => {
    const before = game();
    const corrected = game({ revision: 2, result: { type: 'winner', winnerParticipantId: 'p-them' }, accumulatedDurationMs: 90_000 });
    expect(calculateStats([before], 'me').wins).toBe(1);
    const stats = calculateStats([corrected], 'me');
    expect(stats.wins).toBe(0);
    expect(stats.totalDurationMs).toBe(90_000);
  });
});

test('players sharing a visible name have distinct seats even with different Unicode spellings', () => {
  const names = tableDisplayNames([
    { id: 'a', displayName: 'Joey' },
    { id: 'b', displayName: 'Léa' },
    { id: 'c', displayName: 'Léa' },
  ]);
  expect([...names.values()]).toEqual(['Joey', '2 · Léa', '3 · Léa']);
});
