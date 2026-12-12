import { normalizeCommanders } from './commanders';
import { isGameResultValid } from './gameMath';
import { normalizeGameTracker } from './gameTracker';
import type { EditGameInput, Game, GameCorrectionField, GameParticipant } from './types';

function sameResult(left: Game['result'], right: Game['result']): boolean {
  return left?.type === right?.type && left?.winnerParticipantId === right?.winnerParticipantId;
}

export function editDurationMs(originalMs: number, minutes: number): number {
  // A timer can have stopped between two minute marks, or run for less than a minute.
  return minutes === Math.max(1, Math.round(originalMs / 60_000)) ? originalMs : minutes * 60_000;
}

export function editedEndTime(game: Game, playedAt: number, durationMs: number): number {
  const wallTime = (game.endedAt ?? game.playedAt) - game.playedAt;
  const pauses = Math.max(0, wallTime - game.accumulatedDurationMs);
  return playedAt + durationMs + pauses;
}

export function isEditResultValid(game: Game, participants: GameParticipant[], result: Game['result']) {
  if (!result) return false;
  // Detaching a shared game must not erase or invalidate an existing win. A new
  // winner, however, must be eligible and the old seat must still exist.
  if (result.type === 'winner' && sameResult(game.result, result)) {
    return participants.some((participant) => participant.id === result.winnerParticipantId);
  }
  return isGameResultValid({ ...game, participants }, result);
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
  if (!Number.isFinite(input.playedAt) || input.playedAt > correctedAt || !Number.isFinite(input.durationMs)) return null;
  const changedDuration = input.durationMs !== game.accumulatedDurationMs;
  if (changedDuration && (input.durationMs < 60_000 || input.durationMs > 86_400_000)) return null;
  const changedTime = changedDuration || input.playedAt !== game.playedAt;
  const endedAt = changedTime ? editedEndTime(game, input.playedAt, input.durationMs) : game.endedAt;
  if (changedTime && endedAt !== null && endedAt > correctedAt) return null;
  if (!input.participants.some((participant) => participant.userId === game.organizerId && participant.response === 'organizer')) return null;
  const participants = input.participants.map((participant, seat) => ({
    ...participant,
    seat,
    commanders: normalizeCommanders(input.format, participant.commanders),
  }));
  const normalizedInput = { ...input, participants };
  if (!isEditResultValid(game, participants, input.result)) return null;
  const fields = getCorrectionFields(game, normalizedInput);
  if (fields.length === 0) return game;
  const revision = game.revision + 1;
  const edited: Game = {
    ...game,
    format: input.format,
    customFormatName: input.format === 'other' ? input.customFormatName : null,
    participants,
    playedAt: input.playedAt,
    startedAt: game.playedAt === input.playedAt ? game.startedAt : input.playedAt,
    endedAt,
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
