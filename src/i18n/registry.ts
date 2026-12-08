import { enUS } from './catalogs/en-US';
import { frFR, type Catalog } from './catalogs/fr-FR';
import type { AppLocale } from './locales';

export const CATALOGS: Record<AppLocale, Catalog> = {
  'fr-FR': frFR,
  'en-US': enUS,
  // Not translated yet: shown in English until their catalogs are added.
  'en-GB': enUS,
  'de-DE': enUS,
  'de-CH': enUS,
  'it-IT': enUS,
  'es-ES': enUS,
  'es-419': enUS,
  'pt-PT': enUS,
  'pt-BR': enUS,
};

/** Texts written in every catalog as _one, _many and _other (i18next plural forms). */
export const PLURAL_KEYS = [
  'home.notificationsUnread',
  'games.filtersActive',
  'games.showResults',
  'games.ratingHidden',
  'games.ratingVisible',
  'tracker.decreaseLifeBy',
  'tracker.increaseLifeBy',
] as const;
