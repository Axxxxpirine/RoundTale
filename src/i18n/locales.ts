// The ten language variants of the app, and how one is chosen from the phone and the profile.

export const APP_LOCALES = ['fr-FR', 'en-US', 'en-GB', 'de-DE', 'de-CH', 'it-IT', 'es-ES', 'es-419', 'pt-PT', 'pt-BR'] as const;
export type AppLocale = (typeof APP_LOCALES)[number];
export const FALLBACK_LOCALE: AppLocale = 'en-US';

/** Each language named in itself, as players look for it in the list. */
export const LOCALE_AUTONYMS: Record<AppLocale, string> = {
  'fr-FR': 'Français',
  'en-US': 'English (US)',
  'en-GB': 'English (UK)',
  'de-DE': 'Deutsch',
  'de-CH': 'Deutsch (Schweiz)',
  'it-IT': 'Italiano',
  'es-ES': 'Español (España)',
  'es-419': 'Español (Latinoamérica)',
  'pt-PT': 'Português (Portugal)',
  'pt-BR': 'Português (Brasil)',
};

/** The shape returned by expo-localization's getLocales(). */
export type DeviceLocale = { languageCode: string | null; regionCode: string | null };

const BRITISH_ENGLISH_REGIONS = new Set(['GB', 'IE', 'AU', 'NZ', 'ZA', 'IN', 'SG']);
const SWISS_GERMAN_REGIONS = new Set(['CH', 'LI']);

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (APP_LOCALES as readonly string[]).includes(value);
}

export function baseLanguage(locale: string): string {
  return locale.toLowerCase().split(/[-_]/)[0] ?? '';
}

function variantFor(languageCode: string | null, regionCode: string | null): AppLocale | null {
  const region = regionCode?.toUpperCase() ?? null;
  switch (languageCode?.toLowerCase()) {
    case 'fr': return 'fr-FR';
    case 'it': return 'it-IT';
    case 'en': return region && BRITISH_ENGLISH_REGIONS.has(region) ? 'en-GB' : 'en-US';
    case 'de': return region && SWISS_GERMAN_REGIONS.has(region) ? 'de-CH' : 'de-DE';
    case 'es': return region === null || region === 'ES' ? 'es-ES' : 'es-419';
    case 'pt': return region === 'BR' ? 'pt-BR' : 'pt-PT';
    default: return null;
  }
}

/** First supported language among the phone's preferred ones, in order; English (US) otherwise. */
export function resolveDeviceLocale(preferred: DeviceLocale[]): AppLocale {
  for (const { languageCode, regionCode } of preferred) {
    const variant = variantFor(languageCode, regionCode);
    if (variant) return variant;
  }
  return FALLBACK_LOCALE;
}

/**
 * A full variant in the profile was chosen in Settings and wins. The bare `fr` and `en` written
 * by version 1.0.2 were mostly defaults (French for every phone not in English): they are kept
 * only when the phone itself is in French or English, otherwise the phone's language wins.
 */
export function resolveProfileLocale(stored: unknown, preferred: DeviceLocale[]): AppLocale {
  if (isAppLocale(stored)) return stored;
  const device = resolveDeviceLocale(preferred);
  if ((stored === 'fr' || stored === 'en') && preferred.some((locale) => variantFor(locale.languageCode, locale.regionCode))) {
    const phoneLanguage = baseLanguage(device);
    if (phoneLanguage === 'fr' || phoneLanguage === 'en') {
      const region = preferred.find((locale) => variantFor(locale.languageCode, locale.regionCode))?.regionCode ?? null;
      return variantFor(stored, region) ?? device;
    }
  }
  return device;
}

/** i18next's current language as an AppLocale (it only ever holds one, but is typed as a string). */
export function toAppLocale(language: string): AppLocale {
  return isAppLocale(language) ? language : FALLBACK_LOCALE;
}
