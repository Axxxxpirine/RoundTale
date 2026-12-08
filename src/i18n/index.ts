// Installs Intl.PluralRules only where the JavaScript engine lacks it (i18next plural forms need it).
import 'intl-pluralrules';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { APP_LOCALES, FALLBACK_LOCALE, resolveDeviceLocale } from './locales';
import { CATALOGS } from './registry';

const resources = Object.fromEntries(APP_LOCALES.map((locale) => [locale, { translation: CATALOGS[locale] }]));

void i18n.use(initReactI18next).init({
  resources,
  lng: resolveDeviceLocale(getLocales()),
  fallbackLng: FALLBACK_LOCALE,
  supportedLngs: [...APP_LOCALES],
  load: 'currentOnly',
  nonExplicitSupportedLngs: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
