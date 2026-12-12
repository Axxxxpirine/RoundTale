import { createGameSchema, validateCustomFormat, validateGuestName } from '../schemas';

const values = { format: 'commander', captureMode: 'live', manualMinutes: 0, guestName: '', customFormatName: '' };

test('a hidden past duration and custom format do not bar a live game', () => {
  expect(createGameSchema.safeParse({ ...values, customFormatName: 'x'.repeat(45) }).success).toBe(true);
  expect(createGameSchema.safeParse({ ...values, captureMode: 'past' }).success).toBe(false);
  expect(createGameSchema.safeParse({ ...values, captureMode: 'past', manualMinutes: 1440 }).success).toBe(true);
  expect(createGameSchema.safeParse({ ...values, format: 'other' }).success).toBe(false);
});

test('validates a name before adding a guest or saving a custom format', () => {
  for (const name of ['x', '  ', 'x'.repeat(41), 'x'.repeat(61), 'https://example.org']) {
    expect(validateGuestName(name, [])).not.toBeNull();
    expect(validateCustomFormat(name)).not.toBeNull();
  }
  expect(validateGuestName('X'.repeat(40), [])).toBeNull();
  expect(validateCustomFormat(' Pauper Commander ')).toBeNull();
  expect(validateGuestName(' Léa ', ['LÉA'])).toBe('newGame.duplicateGuest');
});
