const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Creating an Intl.DateTimeFormat is costly on Hermes, and list rows used to build several
 * per render. Formatters are kept per locale and options.
 */
export function formatDate(locale: string, options: Intl.DateTimeFormatOptions, value: number | Date): string {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter.format(value);
}
