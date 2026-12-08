import { baseLanguage, isAppLocale, resolveDeviceLocale, resolveProfileLocale, toAppLocale } from '../locales';

const d = (languageCode: string | null, regionCode: string | null = null) => ({ languageCode, regionCode });

test('maps regions to variants', () => {
  expect(resolveDeviceLocale([d('en', 'US')])).toBe('en-US');
  for (const region of ['GB', 'IE', 'AU', 'NZ', 'ZA', 'IN', 'SG']) expect(resolveDeviceLocale([d('en', region)])).toBe('en-GB');
  expect(resolveDeviceLocale([d('en', 'CA')])).toBe('en-US');
  expect(resolveDeviceLocale([d('de', 'CH')])).toBe('de-CH');
  expect(resolveDeviceLocale([d('de', 'LI')])).toBe('de-CH');
  expect(resolveDeviceLocale([d('de', 'AT')])).toBe('de-DE');
  expect(resolveDeviceLocale([d('es', 'ES')])).toBe('es-ES');
  expect(resolveDeviceLocale([d('es', null)])).toBe('es-ES');
  expect(resolveDeviceLocale([d('es', 'MX')])).toBe('es-419');
  expect(resolveDeviceLocale([d('es', 'US')])).toBe('es-419');
  expect(resolveDeviceLocale([d('pt', 'BR')])).toBe('pt-BR');
  expect(resolveDeviceLocale([d('pt', 'PT')])).toBe('pt-PT');
  expect(resolveDeviceLocale([d('pt', 'AO')])).toBe('pt-PT');
  expect(resolveDeviceLocale([d('fr', 'CH')])).toBe('fr-FR');
  expect(resolveDeviceLocale([d('it', 'CH')])).toBe('it-IT');
});

test('walks preferred languages in order, then falls back to en-US', () => {
  expect(resolveDeviceLocale([d('ja', 'JP'), d('de', 'DE')])).toBe('de-DE');
  expect(resolveDeviceLocale([d('ja', 'JP')])).toBe('en-US');
  expect(resolveDeviceLocale([])).toBe('en-US');
});

test('an explicit variant in the profile wins over the phone', () => {
  expect(resolveProfileLocale('pt-BR', [d('de', 'DE')])).toBe('pt-BR');
  expect(resolveProfileLocale('fr-FR', [d('de', 'DE')])).toBe('fr-FR');
});

test('legacy fr/en values are kept only on a French or English phone', () => {
  expect(resolveProfileLocale('fr', [d('de', 'DE')])).toBe('de-DE');
  expect(resolveProfileLocale('fr', [d('pt', 'BR')])).toBe('pt-BR');
  expect(resolveProfileLocale('fr', [d('ja', 'JP')])).toBe('en-US');
  expect(resolveProfileLocale('en', [d('fr', 'FR')])).toBe('en-US');
  expect(resolveProfileLocale('en', [d('en', 'GB')])).toBe('en-GB');
  expect(resolveProfileLocale('fr', [d('en', 'GB')])).toBe('fr-FR');
});

test('missing or unknown values follow the phone', () => {
  expect(resolveProfileLocale(undefined, [d('it', 'IT')])).toBe('it-IT');
  expect(resolveProfileLocale('xx', [d('es', 'AR')])).toBe('es-419');
});

test('helpers', () => {
  expect(isAppLocale('en')).toBe(false);
  expect(isAppLocale('es-419')).toBe(true);
  expect(baseLanguage('es-419')).toBe('es');
  expect(baseLanguage('pt-BR')).toBe('pt');
  expect(toAppLocale('de-CH')).toBe('de-CH');
  expect(toAppLocale('en')).toBe('en-US');
  expect(toAppLocale('dev')).toBe('en-US');
});

// On iOS, regionCode is the phone's Region setting (the same for every language);
// languageRegionCode is the region of the language itself (Português (Brasil) → BR).
const dl = (languageCode: string, languageRegionCode: string | null, regionCode: string | null) => ({ languageCode, languageRegionCode, regionCode });

test('the region of the chosen language wins over the Region setting', () => {
  expect(resolveDeviceLocale([dl('pt', 'BR', 'JP')])).toBe('pt-BR');
  expect(resolveDeviceLocale([dl('pt', 'BR', 'PT')])).toBe('pt-BR');
  expect(resolveDeviceLocale([dl('ja', 'JP', 'JP'), dl('pt', 'BR', 'JP')])).toBe('pt-BR');
  expect(resolveDeviceLocale([dl('en', 'GB', 'CH')])).toBe('en-GB');
  expect(resolveDeviceLocale([dl('es', '419', 'ES')])).toBe('es-419');
  expect(resolveDeviceLocale([dl('de', 'CH', 'DE')])).toBe('de-CH');
  expect(resolveDeviceLocale([dl('pt', null, 'BR')])).toBe('pt-BR');
  expect(resolveProfileLocale('en', [dl('en', 'GB', 'DE')])).toBe('en-GB');
});

test('Spanish outside Latin America stays European Spanish', () => {
  expect(resolveDeviceLocale([dl('es', 'CH', 'CH')])).toBe('es-ES');
  expect(resolveDeviceLocale([dl('es', 'FR', 'FR')])).toBe('es-ES');
  expect(resolveDeviceLocale([dl('es', null, 'DE')])).toBe('es-ES');
  expect(resolveDeviceLocale([dl('es', 'GQ', 'GQ')])).toBe('es-ES');
  expect(resolveDeviceLocale([dl('es', 'MX', 'CH')])).toBe('es-419');
  expect(resolveDeviceLocale([dl('es', 'CO', 'CO')])).toBe('es-419');
  expect(resolveDeviceLocale([dl('es', '419', 'DE')])).toBe('es-419');
});
