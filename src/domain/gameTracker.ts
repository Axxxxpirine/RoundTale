import type {
  DayNightState,
  Game,
  GameParticipant,
  GameTrackerHistoryEntry,
  GameTrackerPlayerState,
  GameTrackerState,
  PlayerCounterKind,
  TableMarkerKind,
} from './types';

const HISTORY_LIMIT = 40;
const LIFE_MIN = -999;
const VALUE_MAX = 9_999;

function clamp(value: number, minimum = 0, maximum = VALUE_MAX) {
  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}

function eventId() {
  return `tracker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function appendHistory(state: GameTrackerState, entry: GameTrackerHistoryEntry): GameTrackerState {
  return { ...state, history: [...state.history, entry].slice(-HISTORY_LIMIT) };
}

export function getStartingLife(format: Game['format'], participantCount = 2): number {
  if (format === 'commander') return 40;
  // Magic Comprehensive Rules 903.12f, based on the initial table, not remaining players.
  if (format === 'brawl') return participantCount > 2 ? 30 : 25;
  return 20;
}

export function parseLifeInput(text: string): number | null {
  const draft = text.trim().replace(/^−/, '-');
  if (!/^[+-]?\d+$/.test(draft)) return null;
  const value = Number(draft);
  return value >= LIFE_MIN && value <= VALUE_MAX ? value : null;
}

export function getCommanderSourceId(participantId: string, commanderId?: string): string {
  return commanderId ? `${participantId}:${commanderId}` : participantId;
}

export function getCommanderSources(participant: GameParticipant) {
  if (participant.commanders.length === 0) {
    return [{ id: getCommanderSourceId(participant.id), participantId: participant.id, commander: null }];
  }
  return participant.commanders.map((commander) => ({
    id: getCommanderSourceId(participant.id, commander.id),
    participantId: participant.id,
    commander,
  }));
}

function emptyPlayerState(startingLife: number, participant: GameParticipant): GameTrackerPlayerState {
  return {
    life: startingLife,
    counters: { poison: 0, energy: 0, experience: 0 },
    commanderTax: Object.fromEntries(getCommanderSources(participant).map((source) => [source.id, 0])),
    commanderDamage: {},
  };
}

/** A stored counter that is missing, corrupted or not a number counts as zero, never NaN. */
function finiteCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value) : 0;
}

function finiteRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, candidate]) => (
    typeof candidate === 'number' && Number.isFinite(candidate) ? [[key, clamp(candidate)]] : []
  )));
}

function setOrRemove(record: Record<string, number>, key: string, value: number) {
  if (value === 0) {
    const { [key]: _removed, ...remaining } = record;
    return remaining;
  }
  return { ...record, [key]: value };
}

function normalizePlayerState(
  candidate: Partial<GameTrackerPlayerState> | undefined,
  participant: GameParticipant,
  startingLife: number,
): GameTrackerPlayerState {
  const fallback = emptyPlayerState(startingLife, participant);
  const knownTaxes = finiteRecord(candidate?.commanderTax);
  for (const source of getCommanderSources(participant)) knownTaxes[source.id] ??= 0;
  return {
    life: typeof candidate?.life === 'number' && Number.isFinite(candidate.life)
      ? clamp(candidate.life, LIFE_MIN)
      : fallback.life,
    counters: {
      poison: finiteCount(candidate?.counters?.poison),
      energy: finiteCount(candidate?.counters?.energy),
      experience: finiteCount(candidate?.counters?.experience),
    },
    commanderTax: knownTaxes,
    commanderDamage: finiteRecord(candidate?.commanderDamage),
  };
}

export function normalizeGameTracker(game: Omit<Game, 'tracker'> & { tracker?: unknown }): GameTrackerState {
  const candidate = game.tracker && typeof game.tracker === 'object'
    ? game.tracker as Partial<GameTrackerState>
    : undefined;
  const startingLife = typeof candidate?.startingLife === 'number' && Number.isFinite(candidate.startingLife)
    ? clamp(candidate.startingLife, 1)
    : getStartingLife(game.format, game.participants.length);
  const candidatePlayers = candidate?.players && typeof candidate.players === 'object'
    ? candidate.players
    : {};
  const players = Object.fromEntries(game.participants.map((participant) => [
    participant.id,
    normalizePlayerState(candidatePlayers[participant.id], participant, startingLife),
  ]));
  const participantIds = new Set(game.participants.map((participant) => participant.id));
  const markerCandidate = candidate?.markers;
  const owner = (value: unknown) => typeof value === 'string' && participantIds.has(value) ? value : null;
  const history = Array.isArray(candidate?.history)
    ? candidate.history.slice(-HISTORY_LIMIT) as GameTrackerHistoryEntry[]
    : [];

  return {
    version: 1,
    startingLife,
    players,
    markers: {
      monarch: owner(markerCandidate?.monarch),
      initiative: owner(markerCandidate?.initiative),
      cityBlessing: Array.isArray(markerCandidate?.cityBlessing)
        ? markerCandidate.cityBlessing.filter((id): id is string => typeof id === 'string' && participantIds.has(id))
        : [],
      dayNight: markerCandidate?.dayNight === 'day' || markerCandidate?.dayNight === 'night' ? markerCandidate.dayNight : null,
    },
    history,
  };
}

function updatePlayer(
  state: GameTrackerState,
  participantId: string,
  update: (player: GameTrackerPlayerState) => GameTrackerPlayerState,
) {
  const player = state.players[participantId];
  if (!player) return state;
  return { ...state, players: { ...state.players, [participantId]: update(player) } };
}

export function adjustLife(state: GameTrackerState, participantId: string, delta: number): GameTrackerState {
  const current = state.players[participantId]?.life;
  if (current === undefined) return state;
  const appliedDelta = clamp(current + delta, LIFE_MIN) - current;
  if (appliedDelta === 0) return state;
  const changed = updatePlayer(state, participantId, (player) => ({ ...player, life: player.life + appliedDelta }));
  return appendHistory(changed, { id: eventId(), kind: 'life', participantId, delta: appliedDelta, at: Date.now() });
}

export function setLife(state: GameTrackerState, participantId: string, value: number): GameTrackerState {
  const current = state.players[participantId]?.life;
  if (current === undefined || !Number.isFinite(value)) return state;
  return adjustLife(state, participantId, clamp(value, LIFE_MIN) - current);
}

export function adjustPlayerCounter(
  state: GameTrackerState,
  participantId: string,
  counter: PlayerCounterKind,
  delta: number,
): GameTrackerState {
  const current = state.players[participantId]?.counters[counter];
  if (current === undefined) return state;
  const appliedDelta = clamp(current + delta) - current;
  if (appliedDelta === 0) return state;
  const changed = updatePlayer(state, participantId, (player) => ({
    ...player,
    counters: { ...player.counters, [counter]: current + appliedDelta },
  }));
  return appendHistory(changed, { id: eventId(), kind: 'counter', participantId, counter, delta: appliedDelta, at: Date.now() });
}

export function adjustCommanderTax(
  state: GameTrackerState,
  participantId: string,
  sourceId: string,
  delta: number,
): GameTrackerState {
  const player = state.players[participantId];
  if (!player) return state;
  const current = player.commanderTax[sourceId] ?? 0;
  const appliedDelta = clamp(current + delta) - current;
  if (appliedDelta === 0) return state;
  const changed = updatePlayer(state, participantId, (value) => ({
    ...value,
    commanderTax: { ...value.commanderTax, [sourceId]: current + appliedDelta },
  }));
  return appendHistory(changed, { id: eventId(), kind: 'commanderTax', participantId, sourceId, delta: appliedDelta, at: Date.now() });
}

export function adjustCommanderDamage(
  state: GameTrackerState,
  participantId: string,
  sourceId: string,
  delta: number,
  affectsLife = true,
): GameTrackerState {
  const player = state.players[participantId];
  if (!player) return state;
  const current = player.commanderDamage[sourceId] ?? 0;
  const appliedDelta = clamp(current + delta) - current;
  if (appliedDelta === 0) return state;
  // Infect and other card effects can leave the life total unchanged. Record the
  // actual change so that undo also works at the lower and upper display bounds.
  const life = affectsLife ? clamp(player.life - appliedDelta, LIFE_MIN) : player.life;
  const changed = updatePlayer(state, participantId, (value) => ({
    ...value,
    life,
    commanderDamage: { ...value.commanderDamage, [sourceId]: current + appliedDelta },
  }));
  return appendHistory(changed, { id: eventId(), kind: 'commanderDamage', participantId, sourceId, delta: appliedDelta, lifeDelta: life - player.life, at: Date.now() });
}

export function setTableMarker(
  state: GameTrackerState,
  marker: TableMarkerKind,
  participantId: string | null,
): GameTrackerState {
  const nextOwnerId = participantId && state.players[participantId] ? participantId : null;
  const previousOwnerId = state.markers[marker];
  if (previousOwnerId === nextOwnerId) return state;
  const changed = { ...state, markers: { ...state.markers, [marker]: nextOwnerId } };
  return appendHistory(changed, { id: eventId(), kind: 'marker', marker, previousOwnerId, nextOwnerId, at: Date.now() });
}

export function toggleCityBlessing(state: GameTrackerState, participantId: string): GameTrackerState {
  if (!state.players[participantId]) return state;
  const previousActive = state.markers.cityBlessing.includes(participantId);
  if (previousActive) return state;
  const cityBlessing = [...state.markers.cityBlessing, participantId];
  const changed = { ...state, markers: { ...state.markers, cityBlessing } };
  return appendHistory(changed, { id: eventId(), kind: 'cityBlessing', participantId, previousActive, at: Date.now() });
}

export function setDayNight(state: GameTrackerState, nextState: DayNightState): GameTrackerState {
  const previousState = state.markers.dayNight;
  if (previousState === nextState) return state;
  const changed = { ...state, markers: { ...state.markers, dayNight: nextState } };
  return appendHistory(changed, { id: eventId(), kind: 'dayNight', previousState, nextState, at: Date.now() });
}

export function undoTrackerAction(state: GameTrackerState): GameTrackerState {
  const entry = state.history.at(-1);
  if (!entry) return state;
  const base = { ...state, history: state.history.slice(0, -1) };
  if (entry.kind === 'life') {
    return updatePlayer(base, entry.participantId, (player) => ({ ...player, life: clamp(player.life - entry.delta, LIFE_MIN) }));
  }
  if (entry.kind === 'counter') {
    return updatePlayer(base, entry.participantId, (player) => ({
      ...player,
      counters: { ...player.counters, [entry.counter]: clamp(player.counters[entry.counter] - entry.delta) },
    }));
  }
  if (entry.kind === 'commanderTax') {
    return updatePlayer(base, entry.participantId, (player) => ({
      ...player,
      commanderTax: { ...player.commanderTax, [entry.sourceId]: clamp((player.commanderTax[entry.sourceId] ?? 0) - entry.delta) },
    }));
  }
  if (entry.kind === 'commanderDamage') {
    return updatePlayer(base, entry.participantId, (player) => ({
      ...player,
      life: clamp(player.life - (entry.lifeDelta ?? -entry.delta), LIFE_MIN),
      commanderDamage: setOrRemove(player.commanderDamage, entry.sourceId, clamp((player.commanderDamage[entry.sourceId] ?? 0) - entry.delta)),
    }));
  }
  if (entry.kind === 'marker') {
    return { ...base, markers: { ...base.markers, [entry.marker]: entry.previousOwnerId } };
  }
  if (entry.kind === 'cityBlessing') {
    const cityBlessing = entry.previousActive
      ? [...new Set([...base.markers.cityBlessing, entry.participantId])]
      : base.markers.cityBlessing.filter((id) => id !== entry.participantId);
    return { ...base, markers: { ...base.markers, cityBlessing } };
  }
  return { ...base, markers: { ...base.markers, dayNight: entry.previousState } };
}

export function resetGameTracker(game: Game): GameTrackerState {
  return normalizeGameTracker({ ...game, tracker: undefined });
}

export function getPlayerThresholds(state: GameTrackerState, participantId: string) {
  const player = state.players[participantId];
  if (!player) return { life: false, poison: false, commanderDamage: false, reached: false };
  const result = {
    life: player.life <= 0,
    poison: player.counters.poison >= 10,
    commanderDamage: Object.values(player.commanderDamage).some((damage) => damage >= 21),
  };
  return { ...result, reached: result.life || result.poison || result.commanderDamage };
}
