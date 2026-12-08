import type { Catalog } from '../catalogs/fr-FR';
import { frFR } from '../catalogs/fr-FR';
import { toSwissGerman } from '../swiss';

test('replaces ß with ss and ẞ with SS everywhere, without touching the input', () => {
  const german = { ...frFR, nav: { ...frFR.nav, home: 'Größe · Straße · GROẞ' }, corrections: { ...frFR.corrections, fields: { ...frFR.corrections.fields, format: 'Maß' } } } as Catalog;
  const swiss = toSwissGerman(german);
  expect(swiss.nav.home).toBe('Grösse · Strasse · GROSS');
  expect(swiss.corrections.fields.format).toBe('Mass');
  expect(german.nav.home).toBe('Größe · Straße · GROẞ');
});
