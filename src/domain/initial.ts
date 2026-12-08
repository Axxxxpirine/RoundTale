/**
 * First visible character of a name, for avatars. Indexing a string with `[0]` cuts an
 * emoji or an accented letter written with two UTF-16 units in half.
 */
export function initialOf(name: string, fallback = '?'): string {
  const trimmed = name.trim();
  if (!trimmed) return fallback;
  const Segmenter = (Intl as { Segmenter?: new (locale?: string, options?: { granularity: 'grapheme' }) => { segment: (input: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (Segmenter) {
    for (const { segment } of new Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed)) return segment.toLocaleUpperCase();
  }
  return (Array.from(trimmed)[0] ?? fallback).toLocaleUpperCase();
}
