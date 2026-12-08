import { getCommanderDisplayName } from '../commanders';
import type { CommanderRef } from '../types';

const bilingual: CommanderRef = {
  id: 'oracle-atraxa',
  name: 'Atraxa, voix des praetors',
  oracleName: "Atraxa, Praetors' Voice",
  frenchName: 'Atraxa, voix des praetors',
  imageUri: null,
};

describe('localized commander names', () => {
  test('uses the official French printed name in a French interface', () => {
    expect(getCommanderDisplayName(bilingual, 'fr-CH')).toBe('Atraxa, voix des praetors');
  });

  test('uses the Oracle name in an English interface', () => {
    expect(getCommanderDisplayName(bilingual, 'en-US')).toBe("Atraxa, Praetors' Voice");
  });

  test('uses the Oracle name in every language other than French', () => {
    for (const locale of ['de-DE', 'de-CH', 'it-IT', 'es-ES', 'es-419', 'pt-PT', 'pt-BR', 'en-GB']) {
      expect(getCommanderDisplayName(bilingual, locale)).toBe("Atraxa, Praetors' Voice");
    }
  });

  test('keeps legacy snapshots readable', () => {
    const legacy: CommanderRef = { id: 'legacy', name: 'Atraxa', imageUri: null };
    expect(getCommanderDisplayName(legacy, 'fr')).toBe('Atraxa');
  });
});
