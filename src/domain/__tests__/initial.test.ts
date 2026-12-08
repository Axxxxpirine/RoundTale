import { initialOf } from '../initial';

describe('initialOf', () => {
  test('keeps an emoji whole', () => {
    expect(initialOf('🐉 Dragon')).toBe('🐉');
  });

  test('uppercases the first letter and ignores surrounding spaces', () => {
    expect(initialOf('  élodie')).toBe('É');
  });

  test('falls back for an empty name', () => {
    expect(initialOf('   ')).toBe('?');
  });
});
