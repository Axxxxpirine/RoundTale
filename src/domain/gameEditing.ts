import { normalizeCommanders } from './commanders';
import { isGameResultValid } from './gameMath';
import { normalizeGameTracker } from './gameTracker';
import type { EditGameInput, Game, GameCorrectionField, GameParticipant } from './types';

function sameResult(left: Game['result'], right: Game['result']): boolean {
  return left?.type === right?.type && left?.winnerParticipantId === right?.winnerParticipantId;
}

function participantFacts(participants: GameParticipant[]) {
  return participants.map(({ id, kind, displayName, userId, response }) => ({ id, kind, displayName, userId, response }));
}

function commanderFacts(participants: GameParticipant[]) {
  return participants.map(({ id, commanders }) => ({ id, commanders }));
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function getCorrectionFields(game: Game, input: EditGameInput): GameCorrectionField[] {
  const fields: GameCorrectionField[] = [];
  const customFormatName = input.format === 'other' ? input.customFormatName : null;
  if (game.format !== input.format || (game.customFormatName ?? null) !== customFormatName) fields.push('format');
  if (game.playedAt !== input.playedAt) fields.push('playedAt');
  if (game.accumulatedDurationMs !== input.durationMs) fields.push('duration');
  if (!sameJson(participantFacts(game.participants), participantFacts(input.participants))) fields.push('participants');
  if (!sameJson(commanderFacts(game.participants), commanderFacts(input.participants))) fields.push('commanders');
  if (!sameResult(game.result, input.result)) fields.push('result');
  return fields;
}

export function applyGameEdit(game: Game, input: EditGameInput, correctedAt = Date.now()): Game | null {
  if (game.status !== 'completed' || input.participants.length < 2 || input.participants.length > 8) return null;
  if (input.playedAt > correctedAt || input.durationMs < 60_000 || input.durationMs > 86_400_000) return null;
  if (!input.participants.some((participant) => participant.userId === game.organizerId && participant.response === 'organizer')) return null;
  const participants = input.participants.map((participant, seat) => ({
    ...participant,
    seat,
    commanders: normalizeCommanders(input.format, participant.commanders),
  }));
  const normalizedInput = { ...input, participants };
  const candidate = { ...game, participants };
  if (!isGameResultValid(candidate, input.result)) return null;
  const fields = getCorrectionFields(game, normalizedInput);
  if (fields.length === 0) return game;
  const revision = game.revision + 1;
  const edited: Game = {
    ...game,
    format: input.format,
    customFormatName: input.format === 'other' ? input.customFormatName : null,
    participants,
    playedAt: input.playedAt,
    startedAt: input.playedAt,
    endedAt: input.playedAt + input.durationMs,
    accumulatedDurationMs: input.durationMs,
    result: input.result,
    corrections: [
      { id: `local-${revision}`, revision, correctedAt, correctedByUid: game.organizerId, fields },
      ...(game.corrections ?? []),
    ],
    revision,
    updatedAt: correctedAt,
  };
  // The tracker follows the new seats: removed players leave it, added ones join it.
  return { ...edited, tracker: normalizeGameTracker(edited) };
}
