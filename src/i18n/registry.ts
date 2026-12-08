import { enGBDiff } from './catalogs/en-GB';
import { deDE } from './catalogs/de-DE';
import { enUS } from './catalogs/en-US';
import { esLatamDiff } from './catalogs/es-419';
import { esES } from './catalogs/es-ES';
import { frFR, type Catalog } from './catalogs/fr-FR';
import { itIT } from './catalogs/it-IT';
import { ptBR } from './catalogs/pt-BR';
import { ptPT } from './catalogs/pt-PT';
import type { AppLocale } from './locales';
import { mergeCatalog } from './merge';
import { toSwissGerman } from './swiss';

export const CATALOGS: Record<AppLocale, Catalog> = {
  'fr-FR': frFR,
  'en-US': enUS,
  'en-GB': mergeCatalog(enUS, enGBDiff),
  'de-DE': deDE,
  'de-CH': toSwissGerman(deDE),
  'it-IT': itIT,
  'es-ES': esES,
  'es-419': mergeCatalog(esES, esLatamDiff),
  'pt-PT': ptPT,
  'pt-BR': ptBR,
};

/**
 * Texts written in every catalog as _one, _many and _other (i18next plural forms). The three counts
 * that can be 0 also have _zero, because CLDR puts 0 in "one" for French and Brazilian Portuguese only.
 */
export const PLURAL_KEYS = [
  'home.notificationsUnread',
  'games.filtersActive',
  'games.showResults',
  'games.ratingHidden',
  'games.ratingVisible',
  'tracker.decreaseLifeBy',
  'tracker.increaseLifeBy',
] as const;
