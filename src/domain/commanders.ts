import type { CommanderRef, GameFormat } from './types';

export function getCommanderDisplayName(commander: CommanderRef, locale: string): string {
  const language = locale.toLocaleLowerCase('en-US').split('-')[0];
  if (language === 'fr') return commander.frenchName ?? commander.name;
  if (language === 'en') return commander.oracleName ?? commander.name;
  return commander.name;
}

export function getCommanderIdentityKey(commander: CommanderRef): string {
  return (commander.oracleName ?? commander.name).normalize('NFKC').trim().toLocaleLowerCase('en-US');
}

export function getCommanderLimit(format: GameFormat): number {
  if (format === 'commander') return 2;
  if (format === 'brawl') return 1;
  return 0;
}

export function normalizeCommanders(format: GameFormat, commanders: CommanderRef[]): CommanderRef[] {
  const limit = getCommanderLimit(format);
  if (limit === 0) return [];
  const unique = new Map(commanders.map((commander) => [commander.id, commander]));
  return [...unique.values()].slice(0, limit);
}
