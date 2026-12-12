import { applyGameEdit, editDurationMs, getCorrectionFields } from '../gameEditing';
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


test('saving a timed game preserves fractional minutes, wall time and revisions', () => {
  const original = { ...subject(), accumulatedDurationMs: 727_000, endedAt: 1_328_000 };
  const durationMs = editDurationMs(original.accumulatedDurationMs, 12);
  expect(durationMs).toBe(727_000);
  expect(applyGameEdit(original, edit({ durationMs }), 2_000_000)).toBe(original);
  const corrected = applyGameEdit(original, edit({ durationMs, format: 'modern' }), 2_000_000);
  expect(corrected?.endedAt).toBe(original.endedAt);
  expect(corrected?.corrections[0]?.fields).toEqual(['format']);
  const shifted = applyGameEdit(original, edit({ durationMs: editDurationMs(727_000, 13) }), 2_000_000);
  expect(shifted?.endedAt).toBe(1_381_000);
  expect(applyGameEdit(original, edit({ durationMs: 780_000 }), 1_340_000)).toBeNull();
});

test.each([0, 43_000, 91_000_000])('a live duration outside manual input bounds (%i ms) survives an unrelated edit', (durationMs) => {
  const original = { ...subject(), accumulatedDurationMs: durationMs, endedAt: 1_000 + durationMs };
  const value = editDurationMs(durationMs, Math.max(1, Math.round(durationMs / 60_000)));
  expect(applyGameEdit(original, edit({ durationMs: value, format: 'modern' }), 100_000_000)?.accumulatedDurationMs).toBe(durationMs);
});

test.each(['declined', 'detached'] as const)('preserves a recorded winner after the player has %s', (response) => {
  const result = { type: 'winner' as const, winnerParticipantId: member.id };
  const participants = [organizer, { ...member, response }];
  const original = { ...subject(), participants, result };
  const actual = applyGameEdit(original, edit({ participants, result, durationMs: 120_000 }), 200_000);
  expect(actual?.result).toEqual(result);
  expect(actual?.corrections[0]?.fields).toEqual(['duration']);
  expect(applyGameEdit(original, edit({ participants: [organizer, { ...member, id: 'new' }], result }))).toBeNull();
});

test('correcting the date after account deletion preserves the anonymous winning seat', () => {
  const result = { type: 'winner' as const, winnerParticipantId: member.id };
  const participants: GameParticipant[] = [
    organizer,
    { ...member, userId: null, kind: 'guest', displayName: 'Anonymous', response: 'detached' },
  ];
  const original = { ...subject(), participants, result };
  const updated = applyGameEdit(original, edit({ participants, result, playedAt: 2_000 }), 200_000);
  expect(updated?.result).toEqual(result);
  expect(updated?.corrections[0]?.fields).toEqual(['playedAt']);
});
