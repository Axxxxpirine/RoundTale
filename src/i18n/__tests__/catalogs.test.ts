import i18n from '..';
import { frFR } from '../catalogs/fr-FR';
import { enUS } from '../catalogs/en-US';
import { APP_LOCALES } from '../locales';
import { mergeCatalog } from '../merge';
import { CATALOGS, PLURAL_KEYS } from '../registry';

type Tree = { [key: string]: string | Tree };

function flattenEntries(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value] as [string, string]] : flattenEntries(value, `${prefix}${key}.`));
}
const flattenKeys = (tree: Tree) => flattenEntries(tree).map(([key]) => key);

test('every catalog has exactly the fr-FR key set', () => {
  const reference = flattenKeys(frFR).sort();
  for (const locale of APP_LOCALES) expect([locale, flattenKeys(CATALOGS[locale]).sort()]).toEqual([locale, reference]);
});

test('no catalog value is empty or still says (s)', () => {
  for (const locale of APP_LOCALES) {
    for (const [key, value] of flattenEntries(CATALOGS[locale])) {
      expect([locale, key, value.trim() === '']).toEqual([locale, key, false]);
      expect(value).not.toMatch(/\(s\)/);
    }
  }
});

test.each([...APP_LOCALES])('plurals resolve in %s', async (locale) => {
  await i18n.changeLanguage(locale);
  for (const key of PLURAL_KEYS) {
    for (const count of [0, 1, 2, 1000000]) {
      const text = i18n.t(key, { count, average: '4.5' });
      expect(text).not.toBe(key);
      expect(text).not.toContain('{{');
      expect(text).toMatch(/\d/);
    }
  }
});

test('French plural forms', async () => {
  await i18n.changeLanguage('fr-FR');
  expect(i18n.t('games.showResults', { count: 1 })).toBe('Afficher 1 partie');
  expect(i18n.t('games.showResults', { count: 3 })).toBe('Afficher 3 parties');
});

test('mergeCatalog overrides only the given leaves', () => {
  const merged = mergeCatalog(enUS, { nav: { home: 'Start' } });
  expect(merged.nav.home).toBe('Start');
  expect(merged.nav.games).toBe(enUS.nav.games);
  expect(enUS.nav.home).toBe('Home');
});

test('zero takes the plural in Brazilian Portuguese and keeps the singular in French', async () => {
  await i18n.changeLanguage('pt-BR');
  expect(i18n.t('games.showResults', { count: 0 })).toBe('Mostrar 0 partidas');
  expect(i18n.t('games.ratingHidden', { count: 0 })).toBe('0 avaliações · média oculta');
  expect(i18n.t('games.filtersActive', { count: 0 })).toBe('Filtrar partidas, 0 filtros ativos');
  expect(i18n.t('games.showResults', { count: 1 })).toBe('Mostrar 1 partida');
  await i18n.changeLanguage('es-419');
  expect(i18n.t('games.ratingHidden', { count: 0 })).toBe('0 calificaciones · promedio oculto');
  await i18n.changeLanguage('fr-FR');
  expect(i18n.t('games.showResults', { count: 0 })).toBe('Afficher 0 partie');
  expect(i18n.t('games.ratingHidden', { count: 0 })).toBe('0 note · moyenne masquée');
});

test('translations preserve all interpolation variables', () => {
  const tokens = (catalog: Tree) => Object.fromEntries(flattenEntries(catalog)
    .map(([key, value]) => [key, (value.match(/{{[^{}]+}}/g) ?? []).sort()]));
  const expected = tokens(frFR);
  for (const locale of APP_LOCALES) expect(tokens(CATALOGS[locale])).toEqual(expected);
});
