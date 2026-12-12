import type { CommanderRef, GameFormat } from './types';

export function safeCommanderImageUri(uri: unknown): string | null {
  return typeof uri === 'string' && uri.length <= 500 && /^https:\/\/cards\.scryfall\.io\/[A-Za-z0-9_.\-\/]+(?:\?\d+)?$/.test(uri) ? uri : null;
}

export function getCommanderDisplayName(commander: CommanderRef, locale: string): string {
  const language = locale.toLocaleLowerCase('en-US').split('-')[0];
  if (language === 'fr') return commander.frenchName ?? commander.name;
  return commander.oracleName ?? commander.name;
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

// Read only the front face. The ability descriptions and type lines come from
// Scryfall's English Oracle data, even for printings in other languages.
export function commanderPairingRules(typeLine: string, oracleText: string): string[] {
  const rules: string[] = [];
  if (/Legendary .*\bEnchantment\b.* — .*\bBackground\b/.test(typeLine)) rules.push('background');
  if (typeLine.endsWith(' — Time Lord Doctor')) rules.push('doctor');
  for (const ability of oracleText.split('\n')) {
    const text = ability.replace(/\s*\(.*$/, '').trim().toLowerCase().replace(/’/g, "'");
    if (text === 'choose a background') rules.push('choose');
    else if (text === "doctor's companion") rules.push('companion');
    else if (text.startsWith('partner with ')) rules.push(`with:${text.slice(13)}`);
    else if (text === 'partner' || text.startsWith('partner—') || text.startsWith('partner —')) {
      rules.push(text.replace(/\s*—\s*/, '—'));
    } else if (text === 'friends forever') rules.push('partner—friends forever');
  }
  return rules;
}

export function needsBackgroundChooser(rules?: string[]) {
  // Faceless One is both a legendary creature with Choose a Background and a Background.
  return Boolean(rules?.includes('background') && !rules.includes('choose'));
}

export function canPairCommanders(first: CommanderRef, second: CommanderRef, a: string[], b: string[]) {
  if (first.id === second.id) return false;
  const name = (card: CommanderRef) => getCommanderIdentityKey(card).split(' // ')[0]?.replace(/’/g, "'");
  return a.some((rule) => rule.startsWith('partner') && b.includes(rule))
    || (a.includes('choose') && b.includes('background'))
    || (a.includes('background') && b.includes('choose'))
    || (a.includes('doctor') && b.includes('companion'))
    || (a.includes('companion') && b.includes('doctor'))
    || (a.includes(`with:${name(second)}`) && b.includes(`with:${name(first)}`));
}
