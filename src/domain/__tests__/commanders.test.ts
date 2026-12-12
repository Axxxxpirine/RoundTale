import { canPairCommanders, commanderPairingRules, getCommanderLimit, needsBackgroundChooser, normalizeCommanders, safeCommanderImageUri } from '../commanders';
import type { CommanderRef } from '../types';

const first: CommanderRef = { id: 'one', name: 'One', imageUri: 'https://cards.example/one.jpg' };
const second: CommanderRef = { id: 'two', name: 'Two', imageUri: 'https://cards.example/two.jpg' };

describe('commander slots', () => {
  test('allows two snapshots in Commander and one in Brawl', () => {
    expect(getCommanderLimit('commander')).toBe(2);
    expect(getCommanderLimit('brawl')).toBe(1);
    expect(normalizeCommanders('commander', [first, second])).toEqual([first, second]);
    expect(normalizeCommanders('brawl', [first, second])).toEqual([first]);
  });

  test('clears command-zone cards for unrelated formats and removes duplicates', () => {
    expect(normalizeCommanders('modern', [first])).toEqual([]);
    expect(normalizeCommanders('commander', [first, first])).toEqual([first]);
  });
});

test('pairs compatible commanders without treating a named partner as an open partner', () => {
  const pair = (a: string, b: string) => canPairCommanders(first, second, commanderPairingRules('', a), commanderPairingRules('', b));
  expect(pair('Vigilance\nPartner (Reminder)', 'Partner')).toBe(true);
  expect(pair('Partner', 'Partner with One')).toBe(false);
  expect(pair('Partner with Two (Reminder)', 'Partner with One')).toBe(true);
  expect(pair('Partner with Joe', 'Partner with One')).toBe(false);
  expect(pair('Partner—Friends forever', 'Partner — Friends forever')).toBe(true);
  expect(pair('Partner—Friends forever', 'Partner—Survivors')).toBe(false);
  expect(pair('', 'Partner')).toBe(false);
});

test('special pairs require a Background or a Doctor respectively', () => {
  const background = commanderPairingRules('Legendary Enchantment — Background', '');
  const choose = commanderPairingRules('Legendary Creature — Human', 'Choose a Background (Reminder)');
  const faceless = commanderPairingRules('Legendary Enchantment Creature — Background', 'Choose a Background');
  expect(needsBackgroundChooser(background)).toBe(true);
  expect(needsBackgroundChooser(faceless)).toBe(false);
  expect(canPairCommanders(first, second, choose, faceless)).toBe(true);
  expect(canPairCommanders(first, second, faceless, background)).toBe(true);
  const doctor = commanderPairingRules('Legendary Creature — Time Lord Doctor', '');
  const companion = commanderPairingRules('', "Doctor's companion");
  expect(canPairCommanders(first, second, choose, background)).toBe(true);
  expect(canPairCommanders(first, second, doctor, companion)).toBe(true);
  expect(canPairCommanders(first, second, companion, background)).toBe(false);
  expect(canPairCommanders(first, second, doctor, doctor)).toBe(false);
});

test('shared and persisted thumbnails use the card CDN only', () => {
  const url = 'https://cards.scryfall.io/small/front/0/1/123.jpg?12345';
  expect(safeCommanderImageUri(url)).toBe(url);
  for (const bad of [null, 'https://other.example/cards.scryfall.io/a.jpg', 'https://cards.scryfall.io.example/a.jpg', 'http://cards.scryfall.io/x', 'https://cards.scryfall.io@example.org/a.jpg']) {
    expect(safeCommanderImageUri(bad)).toBeNull();
  }
});
