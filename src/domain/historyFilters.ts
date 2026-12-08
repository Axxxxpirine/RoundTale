import type { Game, GameFormat } from './types';
import { getCommanderIdentityKey } from './commanders';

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

export function filterHistory(games: Game[], filters: HistoryFilters, userId: string | undefined, now = Date.now()): Game[] {
  return games.filter((game) => {
    if (filters.format && game.format !== filters.format) return false;
    if (filters.player && !game.participants.some((participant) => participant.displayName === filters.player)) return false;
    if (filters.commanderId && !game.participants.some((participant) => participant.commanders.some((commander) => getCommanderIdentityKey(commander) === filters.commanderId))) return false;
    if (filters.outcome === 'won') {
      const me = game.participants.find((participant) => participant.userId === userId);
      if (game.result?.type !== 'winner' || game.result.winnerParticipantId !== me?.id) return false;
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
