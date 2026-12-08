export type GreetingPeriod = 'morning' | 'afternoon' | 'evening';

/**
 * Part of the day for the home greeting, from the device's local time:
 * morning 5:00–11:59, afternoon 12:00–17:59, evening 18:00–4:59.
 * French has no "good afternoon": morning and afternoon both read "Bonjour".
 */
export function greetingPeriod(date: Date = new Date()): GreetingPeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}

/** Translation key of the home greeting for that moment. */
export function greetingKey(date: Date = new Date()) {
  const period = greetingPeriod(date);
  return period === 'morning' ? 'home.greetingMorning' : period === 'afternoon' ? 'home.greetingAfternoon' : 'home.greetingEvening';
}
