import type { AppLocale } from '@/i18n/locales';

export const GAME_FORMATS = [
  'commander',
  'standard',
  'modern',
  'pioneer',
  'legacy',
  'vintage',
  'pauper',
  'draft',
  'sealed',
  'brawl',
  'other',
] as const;

export type GameFormat = (typeof GAME_FORMATS)[number];
export type GameStatus = 'draft' | 'live' | 'paused' | 'completed' | 'cancelled';
export type ParticipantKind = 'account' | 'guest';
export type ParticipantResponse = 'organizer' | 'pending' | 'accepted' | 'declined' | 'detached';
export type ResultType = 'winner' | 'draw' | 'noContest';

export interface CommanderRef {
  /** Stable Scryfall Oracle identifier when the card came from Scryfall. */
  id: string;
  /** Snapshot name used by older clients; new Scryfall selections prefer French. */
  name: string;
  /** Canonical English Oracle name, retained for bilingual display and search history. */
  oracleName?: string;
  /** Official name printed on a French card, when a French printing exists. */
  frenchName?: string;
  imageUri: string | null;
}

export interface GameParticipant {
  id: string;
  kind: ParticipantKind;
  displayName: string;
  userId: string | null;
  response: ParticipantResponse;
  seat: number;
  commanders: CommanderRef[];
}

export interface GameResult {
  type: ResultType;
  winnerParticipantId: string | null;
}

export interface RatingAggregate {
  count: number;
  average: number | null;
  visible: boolean;
}

export type PlayerCounterKind = 'poison' | 'energy' | 'experience';
export type TableMarkerKind = 'monarch' | 'initiative';
export type DayNightState = 'day' | 'night' | null;

export interface GameTrackerPlayerState {
  life: number;
  counters: Record<PlayerCounterKind, number>;
  /** Additional generic mana owed for each commander when cast from the command zone. */
  commanderTax: Record<string, number>;
  /** Combat damage received, keyed by the stable commander source identifier. */
  commanderDamage: Record<string, number>;
}

export type GameTrackerHistoryEntry =
  | { id: string; kind: 'life'; participantId: string; delta: number; at: number }
  | { id: string; kind: 'counter'; participantId: string; counter: PlayerCounterKind; delta: number; at: number }
  | { id: string; kind: 'commanderTax'; participantId: string; sourceId: string; delta: number; at: number }
  | { id: string; kind: 'commanderDamage'; participantId: string; sourceId: string; delta: number; lifeDelta?: number; at: number }
  | { id: string; kind: 'marker'; marker: TableMarkerKind; previousOwnerId: string | null; nextOwnerId: string | null; at: number }
  | { id: string; kind: 'cityBlessing'; participantId: string; previousActive: boolean; at: number }
  | { id: string; kind: 'dayNight'; previousState: DayNightState; nextState: DayNightState; at: number };

export interface GameTrackerState {
  version: 1;
  startingLife: number;
  players: Record<string, GameTrackerPlayerState>;
  markers: {
    monarch: string | null;
    initiative: string | null;
    cityBlessing: string[];
    dayNight: DayNightState;
  };
  history: GameTrackerHistoryEntry[];
}

export type GameCorrectionField = 'format' | 'playedAt' | 'duration' | 'participants' | 'commanders' | 'result';

export interface GameCorrection {
  id: string;
  revision: number;
  correctedAt: number;
  correctedByUid: string;
  fields: GameCorrectionField[];
}

export interface Game {
  id: string;
  organizerId: string;
  format: GameFormat;
  customFormatName: string | null;
  status: GameStatus;
  participants: GameParticipant[];
  playedAt: number;
  startedAt: number | null;
  activeSegmentStartedAt: number | null;
  endedAt: number | null;
  accumulatedDurationMs: number;
  tracker: GameTrackerState;
  result: GameResult | null;
  rating: RatingAggregate;
  ratingsByUser: Record<string, number>;
  corrections: GameCorrection[];
  revision: number;
  updatedAt: number;
}

export interface UserProfile {
  uid: string;
  handle: string;
  displayName: string;
  email: string;
  photoUrl: string | null;
  /** A full variant chosen in Settings, or the bare `fr` / `en` written by version 1.0.2. */
  locale: AppLocale | 'fr' | 'en';
  /** Anonymous Firebase account: usable without an email, can be linked later. */
  guest?: boolean;
}

export interface Friend {
  uid: string;
  handle: string;
  displayName: string;
  status: 'pending' | 'accepted';
  direction?: 'incoming' | 'outgoing';
  requestId?: string;
  photoUrl: string | null;
}

export interface GuestPlayer {
  id: string;
  displayName: string;
  createdAt: number;
}

export interface Notification {
  id: string;
  kind: 'friendRequest' | 'gameInvite' | 'ratingReminder' | 'gameUpdated';
  title: string;
  body: string;
  createdAt: number;
  readAt: number | null;
  targetId: string | null;
}

export interface UserStats {
  gamesPlayed: number;
  wins: number;
  winRate: number;
  totalDurationMs: number;
  favoriteFormat: GameFormat | null;
  favoriteCommander: CommanderRef | null;
  formats: Partial<Record<GameFormat, number>>;
}

export interface CreateGameInput {
  format: GameFormat;
  customFormatName: string | null;
  friendIds: string[];
  guestNames: string[];
  commanders: CommanderRef[];
  /** Seat zero is the organizer, followed by the selected friends and then guests. */
  commandersBySeat?: Record<number, CommanderRef[]>;
  captureMode: 'live' | 'past';
  manualDurationMs: number;
  manualPlayedAt: number;
  pastResult: { type: ResultType; winnerSeat: number | null } | null;
}

export interface EditGameInput {
  format: GameFormat;
  customFormatName: string | null;
  participants: GameParticipant[];
  playedAt: number;
  durationMs: number;
  result: GameResult;
}
