import { greetingKey, greetingPeriod } from '../greeting';

const at = (hours: number, minutes = 0) => new Date(2026, 10, 20, hours, minutes);

describe('greetingPeriod', () => {
  it('follows the local hour, with the boundaries on the hour', () => {
    expect(greetingPeriod(at(4, 59))).toBe('evening');
    expect(greetingPeriod(at(5))).toBe('morning');
    expect(greetingPeriod(at(11, 39))).toBe('morning');
    expect(greetingPeriod(at(12))).toBe('afternoon');
    expect(greetingPeriod(at(17, 59))).toBe('afternoon');
    expect(greetingPeriod(at(18))).toBe('evening');
    expect(greetingPeriod(at(23, 30))).toBe('evening');
    expect(greetingPeriod(at(0))).toBe('evening');
  });

  it('maps each period to its translation key', () => {
    expect(greetingKey(at(9))).toBe('home.greetingMorning');
    expect(greetingKey(at(15))).toBe('home.greetingAfternoon');
    expect(greetingKey(at(21))).toBe('home.greetingEvening');
  });
});
