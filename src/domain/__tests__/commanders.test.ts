import { getCommanderLimit, normalizeCommanders } from '../commanders';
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
