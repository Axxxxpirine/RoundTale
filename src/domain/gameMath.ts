import type { Friend, Game, GameParticipant, GameResult, RatingAggregate, UserStats } from './types';
import { getCommanderIdentityKey } from './commanders';

// Old caches used the Firebase UID as a placeholder while resolving a friend.
// Do not offer unresolved profiles as seats or copy that placeholder into a game.
export function isInvitableFriend(friend: Friend) {
  return friend.status === 'accepted' && !!friend.handle && friend.handle !== friend.uid
    && !!friend.displayName.trim() && friend.displayName !== friend.uid;
}

export function getElapsedMs(game: Pick<Game, 'status' | 'activeSegmentStartedAt' | 'accumulatedDurationMs'>, now = Date.now()): number {
  if (game.status === 'live' && game.activeSegmentStartedAt !== null) {
    return game.accumulatedDurationMs + Math.max(0, now - game.activeSegmentStartedAt);
  }
  return game.accumulatedDurationMs;
}

export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export function buildRatingAggregate(ratings: Record<string, number>): RatingAggregate {
  const values = Object.values(ratings);
  if (values.length === 0) return { count: 0, average: null, visible: false };
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    count: values.length,
    average: Math.round(average * 10) / 10,
    visible: values.length >= 2,
  };
}

// Two accounts can share a display name. Use the visible seat order so the
// timer, assistive announcements and winner selection distinguish the players.
export function tableDisplayNames(participants: Pick<GameParticipant, 'id' | 'displayName'>[]) {
  const keys = participants.map(({ displayName }) => displayName.trim().normalize('NFC').toLowerCase());
  return new Map(participants.map(({ id, displayName }, index) => {
    const key = keys[index]!;
    return [id, keys.indexOf(key) === keys.lastIndexOf(key) ? displayName : `${index + 1} · ${displayName}`];
  }));
}

export function isGameResultValid(game: Game, result: GameResult): boolean {
  if (result.type === 'winner') {
    if (!result.winnerParticipantId) return false;
    return game.participants.some(
      (participant) => participant.id === result.winnerParticipantId && participant.response !== 'declined' && participant.response !== 'detached',
    );
  }
  return (result.type === 'draw' || result.type === 'noContest') && result.winnerParticipantId === null;
}

export function confirmedParticipation(game: Game, userId: string | undefined) {
  if (!userId || game.status !== 'completed') return undefined;
  return game.participants.find((participant) => participant.userId === userId
    && (participant.response === 'organizer' || participant.response === 'accepted'));
}

export function calculateStats(games: Game[], userId: string): UserStats {
  let gamesPlayed = 0;
  let wins = 0;
  let totalDurationMs = 0;
  const formats: UserStats['formats'] = {};
  const commanderCounts = new Map<string, { commander: NonNullable<UserStats['favoriteCommander']>; count: number }>();

  for (const game of games) {
    const me = confirmedParticipation(game, userId);
    if (!me) continue;
    gamesPlayed++;
    if (game.result?.type === 'winner' && game.result.winnerParticipantId === me.id) wins++;
    totalDurationMs += getElapsedMs(game);
    formats[game.format] = (formats[game.format] ?? 0) + 1;
    for (const commander of me.commanders) {
      const identityKey = getCommanderIdentityKey(commander);
      const current = commanderCounts.get(identityKey);
      commanderCounts.set(identityKey, { commander, count: (current?.count ?? 0) + 1 });
    }
  }

  const favoriteFormatEntry = Object.entries(formats).sort((a, b) => b[1] - a[1])[0];
  const favoriteCommander = [...commanderCounts.values()].sort((a, b) => b.count - a.count)[0]?.commander ?? null;

  return {
    gamesPlayed,
    wins,
    winRate: gamesPlayed === 0 ? 0 : wins / gamesPlayed,
    totalDurationMs,
    favoriteFormat: favoriteFormatEntry?.[0] as UserStats['favoriteFormat'] ?? null,
    favoriteCommander,
    formats,
  };
}
