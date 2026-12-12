const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
  setItem: jest.fn((key: string, value: string) => { mockStorage.set(key, value); return Promise.resolve(); }),
}));

import { cachedPairingRules, resetScryfallMemoryCacheForTests, searchCommanders } from '../scryfall';

const oracleName = "Atraxa, Praetors' Voice";
const frenchCard = {
  id: 'print-atraxa-fr',
  oracle_id: 'oracle-atraxa',
  lang: 'fr',
  name: oracleName,
  printed_name: 'Atraxa, voix des praetors',
  image_uris: { small: 'https://cards.scryfall.io/small/atraxa-fr.jpg' },
};
const englishCard = {
  id: 'print-atraxa-en',
  oracle_id: 'oracle-atraxa',
  lang: 'en',
  name: oracleName,
  image_uris: { small: 'https://cards.scryfall.io/small/atraxa-en.jpg' },
};
const englishOnlyCard = {
  id: 'print-english-only',
  oracle_id: 'oracle-english-only',
  lang: 'en',
  name: 'English Only Commander',
  image_uris: { small: 'https://cards.scryfall.io/small/english-only.jpg' },
};

function response(data: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ data }) };
}

describe('Scryfall commander search', () => {
  beforeEach(() => {
    mockStorage.clear();
    resetScryfallMemoryCacheForTests();
    globalThis.fetch = jest.fn();
  });

  test('prefers the official French printing, uses the Oracle id, and supplements English-only cards', async () => {
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([frenchCard]))
      .mockResolvedValueOnce(response([englishCard, englishOnlyCard]));

    const result = await searchCommanders('Atraxa', 'commander');

    expect(result).toEqual({
      commanders: [
        {
          id: frenchCard.oracle_id,
          name: frenchCard.printed_name,
          oracleName,
          frenchName: frenchCard.printed_name,
          imageUri: frenchCard.image_uris.small,
        },
        {
          id: englishOnlyCard.oracle_id,
          name: englishOnlyCard.name,
          oracleName: englishOnlyCard.name,
          imageUri: englishOnlyCard.image_uris.small,
        },
      ],
      source: 'network',
      stale: false,
    });
    expect(String((globalThis.fetch as jest.Mock).mock.calls[0][0])).toContain('lang%3Afr');
    expect(String((globalThis.fetch as jest.Mock).mock.calls[1][0])).toContain('lang%3Aen');
  });

  test('reuses the bilingual persistent cache without another network request', async () => {
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([frenchCard]))
      .mockResolvedValueOnce(response([englishCard]));
    const first = await searchCommanders('Atraxa', 'commander');

    resetScryfallMemoryCacheForTests();
    (globalThis.fetch as jest.Mock).mockClear();
    (globalThis.fetch as jest.Mock).mockRejectedValue(new Error('offline'));
    const cached = await searchCommanders('Atraxa', 'commander');

    expect(cached).toEqual({ ...first, source: 'cache' });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('an English-only search sends a single lang:en request', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(response([englishCard]));

    const result = await searchCommanders('Atraxa', 'commander', undefined, false);

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(String((globalThis.fetch as jest.Mock).mock.calls[0][0])).toContain('lang%3Aen');
    expect(result.commanders).toEqual([
      { id: englishCard.oracle_id, name: oracleName, oracleName, imageUri: englishCard.image_uris.small },
    ]);
  });

  test('French and English-only searches do not share the cache', async () => {
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([englishCard]))
      .mockResolvedValueOnce(response([frenchCard]))
      .mockResolvedValueOnce(response([englishCard]));

    await searchCommanders('Atraxa', 'commander', undefined, false);
    const bilingual = await searchCommanders('Atraxa', 'commander');

    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    expect(bilingual.source).toBe('network');
    expect(bilingual.commanders[0]?.frenchName).toBe(frenchCard.printed_name);
  });

  test('builds the official French name from localized faces', async () => {
    const frenchFaces = {
      id: 'print-esika-fr',
      oracle_id: 'oracle-esika',
      lang: 'fr',
      name: 'Esika, God of the Tree // The Prismatic Bridge',
      card_faces: [
        { name: 'Esika, God of the Tree', printed_name: "Esika, déesse de l'Arbre", image_uris: { small: 'https://cards.scryfall.io/small/esika-fr.jpg' } },
        { name: 'The Prismatic Bridge', printed_name: 'Le pont prismatique' },
      ],
    };
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([frenchFaces]))
      .mockResolvedValueOnce(response([]));

    const result = await searchCommanders('Esika', 'commander');

    expect(result.commanders[0]).toMatchObject({
      id: 'oracle-esika',
      name: "Esika, déesse de l'Arbre // Le pont prismatique",
      frenchName: "Esika, déesse de l'Arbre // Le pont prismatique",
      oracleName: frenchFaces.name,
      imageUri: 'https://cards.scryfall.io/small/esika-fr.jpg',
    });
  });

  test('constrains both language requests to Brawl legality and a quoted name', async () => {
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([]));
    await searchCommanders('Kellan "the Kid"', 'brawl');

    for (const [url] of (globalThis.fetch as jest.Mock).mock.calls) {
      expect(String(url)).toContain('legal%3Abrawl');
      expect(String(url)).toContain('is%3Abrawler');
      expect(String(url)).not.toContain('is%3Acommander');
      expect(new URL(String(url)).searchParams.get('q')).toContain('name:"kellan \\"the kid\\""');
    }
  });

  test('keeps the name of a Universes Beyond card but drops its partner artwork', async () => {
    const spiderMan = {
      id: 'print-spider-man',
      oracle_id: 'oracle-spider-man',
      lang: 'en',
      name: 'Spider-Man, Brooklyn Visionary',
      promo_types: ['universesbeyond'],
      image_uris: { small: 'https://cards.scryfall.io/small/spider-man.jpg' },
    };
    const legacyTriangle = { ...englishOnlyCard, id: 'print-triangle', oracle_id: 'oracle-triangle', security_stamp: 'triangle' };
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([spiderMan, legacyTriangle]));

    const result = await searchCommanders('Spider', 'commander');

    expect(result.commanders.map((commander) => [commander.name, commander.imageUri])).toEqual([
      ['Spider-Man, Brooklyn Visionary', null],
      ['English Only Commander', null],
    ]);
  });

  test('ignores a cache written before Universes Beyond artwork was dropped', async () => {
    mockStorage.set('@magic-scorebook/scryfall-commanders-v2', JSON.stringify({
      version: 2,
      entries: { 'commander:atraxa': { cachedAt: Date.now(), commanders: [{ id: 'x', name: 'Old', imageUri: 'https://cards.scryfall.io/small/old.jpg' }] } },
    }));
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(response([frenchCard]))
      .mockResolvedValueOnce(response([]));

    const result = await searchCommanders('Atraxa', 'commander');

    expect(result.source).toBe('network');
  });

  test('returns an expired bilingual cache when the network is unavailable', async () => {
    const cachedCommander = {
      id: frenchCard.oracle_id,
      name: frenchCard.printed_name,
      oracleName,
      frenchName: frenchCard.printed_name,
      imageUri: frenchCard.image_uris.small,
    };
    mockStorage.set('@magic-scorebook/scryfall-commanders-v3', JSON.stringify({
      version: 3,
      entries: { 'commander:atraxa': { cachedAt: 1, commanders: [cachedCommander] } },
    }));
    (globalThis.fetch as jest.Mock).mockRejectedValue(new Error('offline'));

    const result = await searchCommanders('Atraxa', 'commander');

    expect(result).toMatchObject({ source: 'cache', stale: true });
    expect(result.commanders).toEqual([cachedCommander]);
  });

  test('recognizes Commander pairing metadata without adding it to the shared game', async () => {
    const card = { ...englishCard, type_line: 'Legendary Creature — Human', oracle_text: 'Partner (Reminder)' };
    (globalThis.fetch as jest.Mock).mockResolvedValue(response([card]));
    const result = await searchCommanders('Two', 'commander', undefined, false);
    expect(cachedPairingRules(card.oracle_id)).toEqual(['partner']);
    expect(result.commanders[0]).not.toHaveProperty('pairing');
    resetScryfallMemoryCacheForTests();
    await searchCommanders('Two', 'commander', undefined, false);
    expect(cachedPairingRules(card.oracle_id)).toEqual(['partner']);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  test('does not return a late response after a search has been cancelled', async () => {
    const controller = new AbortController();
    (globalThis.fetch as jest.Mock).mockImplementation(async () => {
      controller.abort();
      return response([englishCard]);
    });
    await expect(searchCommanders('Two', 'commander', controller.signal, false)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
