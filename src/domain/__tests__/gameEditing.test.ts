import { applyGameEdit, getCorrectionFields } from '../gameEditing';
import { normalizeGameTracker } from '../gameTracker';
import type { EditGameInput, Game, GameParticipant } from '../types';

const organizer: GameParticipant = { id: 'p1', kind: 'account', displayName: 'Joey', userId: 'joey', response: 'organizer', seat: 0, commanders: [] };
const member: GameParticipant = { id: 'p2', kind: 'account', displayName: 'Léa', userId: 'lea', response: 'accepted', seat: 1, commanders: [] };

function subject(): Game {
  const base: Omit<Game, 'tracker'> = {
    id: 'g1', organizerId: 'joey', format: 'standard', customFormatName: null, status: 'completed', participants: [organizer, member],
    playedAt: 1_000, startedAt: 1_000, activeSegmentStartedAt: null, endedAt: 61_000, accumulatedDurationMs: 60_000,
    result: { type: 'winner', winnerParticipantId: 'p1' }, rating: { count: 0, average: null, visible: false }, ratingsByUser: {},
    corrections: [], revision: 1, updatedAt: 61_000,
  };
  return { ...base, tracker: normalizeGameTracker(base) };
}

function edit(overrides: Partial<EditGameInput> = {}): EditGameInput {
  return {
    format: 'standard', customFormatName: null, participants: [organizer, member], playedAt: 1_000, durationMs: 60_000,
    result: { type: 'winner', winnerParticipantId: 'p1' }, ...overrides,
  };
}

test('records one revision with every corrected shared field', () => {
  const input = edit({
    format: 'commander',
    playedAt: 2_000,
    durationMs: 120_000,
    participants: [organizer, { ...member, commanders: [{ id: 'atraxa', name: 'Atraxa', imageUri: 'https://example.test/atraxa.jpg' }] }],
    result: { type: 'winner', winnerParticipantId: 'p2' },
  });
  expect(getCorrectionFields(subject(), input)).toEqual(['format', 'playedAt', 'duration', 'commanders', 'result']);
  const updated = applyGameEdit(subject(), input, 1_000_000);
  expect(updated).toEqual(expect.objectContaining({ revision: 2, startedAt: 2_000, endedAt: 122_000, accumulatedDurationMs: 120_000 }));
  expect(updated?.corrections[0]?.fields).toEqual(['format', 'playedAt', 'duration', 'commanders', 'result']);
});

test('rejects a future date, invalid duration, missing organizer or removed winner', () => {
  expect(applyGameEdit(subject(), edit({ playedAt: 2_000_000 }), 1_000_000)).toBeNull();
  expect(applyGameEdit(subject(), edit({ durationMs: 0 }), 1_000_000)).toBeNull();
  expect(applyGameEdit(subject(), edit({ participants: [member, { ...member, id: 'p3' }] }), 1_000_000)).toBeNull();
  expect(applyGameEdit(subject(), edit({ participants: [organizer, { ...member, response: 'detached' }], result: { type: 'winner', winnerParticipantId: 'p2' } }), 1_000_000)).toBeNull();
});

test('does not create a correction when facts are unchanged', () => {
  const original = subject();
  expect(applyGameEdit(original, edit(), 1_000_000)).toBe(original);
});
