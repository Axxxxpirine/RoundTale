import type { Friend, Game, GameFormat, GameParticipant, UserProfile } from './types';
import { getCommanderIdentityKey } from './commanders';
import { confirmedParticipation } from './gameMath';

export type HistoryOutcome = 'all' | 'won';
export type HistoryPeriod = 'all' | '30d' | '90d' | '365d';

export interface HistoryFilters {
  format: GameFormat | null;
  player: string | null;
  commanderId: string | null;
  outcome: HistoryOutcome;
  period: HistoryPeriod;
}

export const EMPTY_HISTORY_FILTERS: HistoryFilters = {
  format: null,
  player: null,
  commanderId: null,
  outcome: 'all',
  period: 'all',
};

const PERIOD_DAYS: Record<Exclude<HistoryPeriod, 'all'>, number> = { '30d': 30, '90d': 90, '365d': 365 };

function playerKey(participant: GameParticipant) {
  return participant.userId
    ? `account:${participant.userId}`
    : `guest:${participant.displayName.trim().normalize('NFC').toLowerCase()}`;
}

export function getHistoryPlayers(games: Game[], friends: Friend[], user?: UserProfile | null) {
  const handles = new Map(friends.map((friend) => [friend.uid, friend.handle]));
  if (user) handles.set(user.uid, user.handle);
  const names = new Map<string, string>();
  const labels = new Map<string, number>();
  for (const game of games) {
    for (const participant of game.participants) {
      const key = playerKey(participant);
      if (names.has(key)) continue;
      const handle = participant.userId ? handles.get(participant.userId) : undefined;
      const label = handle && handle !== participant.userId
        ? `${participant.displayName} · @${handle}`
        : participant.displayName;
      names.set(key, label);
      labels.set(label, (labels.get(label) ?? 0) + 1);
    }
  }
  // Historical accounts can outlive a friendship. Disambiguate even when the
  // current handle is no longer available, without exposing Firebase ids.
  const seen = new Map<string, number>();
  return [...names.entries()].map(([value, label]) => {
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    return { value, label: (labels.get(label) ?? 0) > 1 ? `${label} · ${n}` : label };
  }).sort((a, b) => a.label.localeCompare(b.label));
}

export function filterHistory(games: Game[], filters: HistoryFilters, userId: string | undefined, now = Date.now()): Game[] {
  const keyedPlayer = /^(account|guest):/.test(filters.player ?? '');
  return games.filter((game) => {
    if (filters.format && game.format !== filters.format) return false;
    if (filters.player && !game.participants.some((participant) =>
      (keyedPlayer ? playerKey(participant) : participant.displayName) === filters.player)) return false;
    if (filters.commanderId && !game.participants.some((participant) => participant.commanders.some((commander) => getCommanderIdentityKey(commander) === filters.commanderId))) return false;
    if (filters.outcome === 'won') {
      const me = confirmedParticipation(game, userId);
      if (!me || game.result?.type !== 'winner' || game.result.winnerParticipantId !== me.id) return false;
    }
    if (filters.period !== 'all' && game.playedAt < now - PERIOD_DAYS[filters.period] * 86_400_000) return false;
    return true;
  });
}

export function countHistoryFilters(filters: HistoryFilters): number {
  return Number(Boolean(filters.format))
    + Number(Boolean(filters.player))
    + Number(Boolean(filters.commanderId))
    + Number(filters.outcome !== 'all')
    + Number(filters.period !== 'all');
}
