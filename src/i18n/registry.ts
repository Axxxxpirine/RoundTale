import { enGBDiff } from './catalogs/en-GB';
import { deDE } from './catalogs/de-DE';
import { enUS } from './catalogs/en-US';
import { frFR, type Catalog } from './catalogs/fr-FR';
import type { AppLocale } from './locales';
import { mergeCatalog } from './merge';
import { toSwissGerman } from './swiss';

export const CATALOGS: Record<AppLocale, Catalog> = {
  'fr-FR': frFR,
  'en-US': enUS,
  'en-GB': mergeCatalog(enUS, enGBDiff),
  'de-DE': deDE,
  'de-CH': toSwissGerman(deDE),
  // Not translated yet: shown in English until their catalogs are added.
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
