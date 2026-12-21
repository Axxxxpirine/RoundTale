import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState as NativeAppState } from 'react-native';
import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';

import { buildRatingAggregate, getElapsedMs, isGameResultValid, isInvitableFriend } from '@/domain/gameMath';
import {
  adjustCommanderDamage as adjustCommanderDamageState,
  adjustCommanderTax as adjustCommanderTaxState,
  adjustLife as adjustLifeState,
  adjustPlayerCounter as adjustPlayerCounterState,
  normalizeGameTracker,
  resetGameTracker,
  setDayNight as setDayNightState,
  setLife as setLifeState,
  setTableMarker as setTableMarkerState,
  toggleCityBlessing as toggleCityBlessingState,
  undoTrackerAction as undoTrackerActionState,
} from '@/domain/gameTracker';
import { removeBlock, saveBlock, type BlockedUser } from '@/services/firebase/blocks';
import { ratingSchema, validateCustomFormat, validateGuestName } from '@/domain/schemas';
import { normalizeCommanders } from '@/domain/commanders';
import { applyGameEdit } from '@/domain/gameEditing';
import type { AppLocale } from '@/i18n/locales';
import type {
  CreateGameInput,
  EditGameInput,
  Friend,
  Game,
  GameCorrection,
  GameResult,
  GuestPlayer,
  Notification,
  DayNightState,
  PlayerCounterKind,
  TableMarkerKind,
  UserProfile,
} from '@/domain/types';
import {
  createRemoteGame,
  updateRemoteTracker,
  deleteRemoteGuest,
  detachRemoteGame,
  firebaseEnabled,
  findRemoteCreation,
  markRemoteNotificationsRead,
  signOutFirebase,
  removeFriendRemote,
  respondGameInviteRemote,
  respondFriendRequestRemote,
  saveRemoteGuest,
  sendFriendRequestRemote,
  submitRatingRemote,
  replaceRemoteGame,
  saveProfileLocaleRemote,
  updateRemoteGame,
} from '@/services/firebase/client';
import { friendRequestFailure, type FriendRequestFailure } from '@/services/firebase/authErrors';
import { reportError } from '@/services/errorReporting';

const reportRemoteFailure = (action: string) => (error: unknown) => reportError(action, error);

type PendingGames = Record<string, 'saving' | 'checking' | 'failed'>;
type GameConfirmation = Pick<Game, 'id' | 'organizerId' | 'revision' | 'status' | 'updatedAt'>;

// While a retry checks the server we don't yet know whether to create or update.
function mayQueueUpdate(pending: PendingGames, id: string) {
  return !pending[id] || pending[id] === 'saving';
}

// Invitation replies arrive on a separate listener. Keep the draft's counters,
// result and roster, but don't lose a reply while its creation is being checked.
function withSeatReplies(game: Game, incoming: Game): Game {
  if (game.organizerId !== incoming.organizerId || game.participants === incoming.participants) return game;
  const participants = game.participants.map((seat) => {
    if (!seat.userId || seat.response === 'organizer') return seat;
    const reply = incoming.participants.find((candidate) => candidate.id === seat.id);
    if (!reply) return seat;
    // An erased seat must lose its name and account link together.
    if (reply.response === 'detached' && reply.userId === null) return reply;
    if (reply.userId !== seat.userId) return seat;
    if ((seat.response === 'pending' && ['accepted', 'declined', 'detached'].includes(reply.response)) ||
        (seat.response === 'accepted' && reply.response === 'detached')) {
      return { ...seat, response: reply.response };
    }
    return seat;
  });
  return participants.some((seat, index) => seat !== game.participants[index]) ? { ...game, participants } : game;
}

/** Everything that belongs to one signed-in account. */
const emptySession = {
  user: null,
  blockedUsers: [] as BlockedUser[],
  pendingGames: {} as PendingGames,
  syncError: false,
  deletionPending: false,
  friends: [] as Friend[],
  guests: [] as GuestPlayer[],
  games: [] as Game[],
  notifications: [] as Notification[],
};

function withoutPending(pending: AppState['pendingGames'], id: string) {
  const next = { ...pending };
  delete next[id];
  return next;
}

interface AppState {
  hydrated: boolean;
  sessionGeneration: number;
  syncError: boolean;
  deletionPending: boolean;
  pendingGames: PendingGames;
  retryGame: (id: string) => Promise<void>;
  confirmGame: (game: GameConfirmation) => Promise<void>;
  discardGame: (id: string) => void;
  blockedUsers: BlockedUser[];
  replaceBlockedUsers: (users: BlockedUser[]) => void;
  blockUser: (uid: string) => Promise<boolean>;
  unblockUser: (uid: string) => Promise<boolean>;
  removeGuest: (id: string) => Promise<boolean>;
  user: UserProfile | null;
  friends: Friend[];
  guests: GuestPlayer[];
  games: Game[];
  notifications: Notification[];
  replaceRemoteGames: (games: Game[]) => void;
  replaceRemoteFriends: (friends: Friend[]) => void;
  replaceRemoteGuests: (guests: GuestPlayer[]) => void;
  replaceRemoteNotifications: (notifications: Notification[]) => void;
  replaceGameCorrections: (gameId: string, corrections: GameCorrection[]) => void;
  setHydrated: (hydrated: boolean) => void;
  /** Signs a profile in; data from any previous account is dropped first. */
  setAuthenticatedUser: (user: UserProfile) => void;
  /** Drops the local session without contacting Firebase (revoked or deleted account). */
  clearSession: () => void;
  /** Signs out of Firebase and drops the local session. */
  signOut: () => Promise<void>;
  setLocale: (locale: AppLocale) => void;
  addFriendRequest: (handle: string) => Promise<'sent' | 'exists' | FriendRequestFailure>;
  respondFriendRequest: (friendUid: string, accept: boolean) => void;
  removeFriend: (friendUid: string) => void;
  addGuest: (displayName: string) => GuestPlayer;
  markNotificationsRead: () => void;
  createGame: (input: CreateGameInput) => string;
  adjustLife: (gameId: string, participantId: string, delta: number) => void;
  setLife: (gameId: string, participantId: string, value: number) => void;
  adjustPlayerCounter: (gameId: string, participantId: string, counter: PlayerCounterKind, delta: number) => void;
  adjustCommanderTax: (gameId: string, participantId: string, sourceId: string, delta: number) => void;
  adjustCommanderDamage: (gameId: string, participantId: string, sourceId: string, delta: number, affectsLife?: boolean) => void;
  setTableMarker: (gameId: string, marker: TableMarkerKind, participantId: string | null) => void;
  toggleCityBlessing: (gameId: string, participantId: string) => void;
  setDayNight: (gameId: string, state: DayNightState) => void;
  undoTrackerAction: (gameId: string) => void;
  resetTracker: (gameId: string) => void;
  pauseGame: (gameId: string) => void;
  resumeGame: (gameId: string) => void;
  finishGame: (gameId: string, result: GameResult) => Promise<boolean>;
  updateGame: (gameId: string, input: EditGameInput) => Promise<boolean>;
  respondGameInvite: (gameId: string, accept: boolean) => Promise<boolean>;
  rateGame: (gameId: string, score: number) => Promise<boolean>;
  detachGame: (gameId: string) => Promise<boolean>;
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Keep the latest local counters across snapshots until Firestore acknowledges
// their write. An older completion must never clear a newer edit or session.
type CounterWrite = { timer: ReturnType<typeof setTimeout> | null };
const counterWrites = new Map<string, CounterWrite>();

function cancelTrackerSync() {
  counterWrites.forEach((_, id) => cancelTrackerSyncFor(id));
}

/** A write that carries the whole game (pause, result, correction) replaces any pending counter sync. */
function cancelTrackerSyncFor(gameId: string) {
  const write = counterWrites.get(gameId);
  if (write?.timer != null) clearTimeout(write.timer);
  counterWrites.delete(gameId);
}

function sendCounters(gameId: string) {
  const write = counterWrites.get(gameId);
  if (write?.timer == null) return;
  clearTimeout(write.timer);
  write.timer = null;
  const state = useAppStore.getState();
  const latest = state.games.find((game) => game.id === gameId);
  if (!latest || !mayQueueUpdate(state.pendingGames, gameId) || !['live', 'paused'].includes(latest.status)) {
    counterWrites.delete(gameId);
    return;
  }
  void updateRemoteTracker(latest).catch(syncFailure('sync game counters')).finally(() => {
    if (counterWrites.get(gameId) === write) counterWrites.delete(gameId);
  });
}

type PersistedState = Pick<AppState, 'user' | 'friends' | 'guests' | 'games' | 'notifications' | 'blockedUsers' | 'pendingGames' | 'deletionPending'>;

// Every counter tap changes the store. Serializing the whole history into AsyncStorage on
// each tap blocks the JS thread, so writes are grouped and flushed at most every 800 ms,
// and right away when the app leaves the foreground.
const PERSIST_INTERVAL_MS = 800;
const pendingPersist = new Map<string, StorageValue<PersistedState>>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function flushPersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  const writes = [...pendingPersist.entries()];
  pendingPersist.clear();
  for (const [name, value] of writes) {
    void AsyncStorage.setItem(name, JSON.stringify(value)).catch(reportRemoteFailure('persist local state'));
  }
}

NativeAppState.addEventListener?.('change', (state) => {
  if (state === 'active') return;
  counterWrites.forEach((_, id) => sendCounters(id));
  flushPersist();
});

const groupedStorage: PersistStorage<PersistedState> = {
  getItem: async (name) => {
    const pending = pendingPersist.get(name);
    if (pending) return pending;
    const raw = await AsyncStorage.getItem(name);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as StorageValue<PersistedState>;
      // No promise survives process death. Server-confirmed snapshots reconcile these ids.
      for (const id of Object.keys(value.state.pendingGames ?? {})) value.state.pendingGames[id] = 'failed';
      return value;
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    pendingPersist.set(name, value);
    persistTimer ??= setTimeout(flushPersist, PERSIST_INTERVAL_MS);
  },
  removeItem: async (name) => {
    pendingPersist.delete(name);
    await AsyncStorage.removeItem(name);
  },
};

function commitTrackerMutation(
  set: (updater: (state: AppState) => Pick<AppState, 'games'>) => void,
  get: () => AppState,
  gameId: string,
  mutation: (game: Game) => Game['tracker'],
) {
  let changed = false;
  set((state) => ({
    games: state.games.map((game) => {
      if (game.id !== gameId || game.organizerId !== state.user?.uid || !['live', 'paused'].includes(game.status)) return game;
      const tracker = mutation(game);
      if (tracker === game.tracker) return game;
      changed = true;
      return { ...game, tracker, updatedAt: Date.now() };
    }),
  }));
  if (!changed) return;
  const user = get().user;
  if (!firebaseEnabled || !user) return;
  cancelTrackerSyncFor(gameId);
  counterWrites.set(gameId, { timer: setTimeout(() => sendCounters(gameId), 250) });
}

function syncFailure(action: string) {
  const generation = useAppStore.getState().sessionGeneration;
  return (error: unknown) => {
    if (generation !== useAppStore.getState().sessionGeneration) return;
    reportError(action, error);
    useAppStore.setState({ syncError: true });
  };
}

async function saveCreation(game: Game) {
  const { getState, setState } = useAppStore;
  const { sessionGeneration } = getState();
  try {
    await createRemoteGame(game);
  } catch (error) {
    if (getState().sessionGeneration !== sessionGeneration) return;
    reportError('create game', error);
    setState(({ pendingGames }) => ({ pendingGames: { ...pendingGames, [game.id]: 'failed' } }));
    flushPersist();
    return;
  }
  if (getState().sessionGeneration !== sessionGeneration) return;
  setState(({ pendingGames }) => ({ pendingGames: withoutPending(pendingGames, game.id) }));
  for (const seat of game.participants) if (seat.kind === 'guest') getState().addGuest(seat.displayName);
  flushPersist();
}

async function reconcileCreation(remote: GameConfirmation, serverGame?: Game) {
  const { getState, setState } = useAppStore;
  const { id } = remote;
  const state = getState();
  const local = state.games.find((game) => game.id === id);
  // A process can exit after Firestore queued creation but before it received the result.
  // Never reopen a finished game or overwrite a more recent revision from another device.
  if (!local || remote.organizerId !== state.user?.uid || local.organizerId !== state.user?.uid ||
      remote.revision !== local.revision || !['live', 'paused'].includes(remote.status) ||
      (local.updatedAt <= remote.updatedAt && local.status !== 'completed')) {
    setState({
      pendingGames: withoutPending(state.pendingGames, id),
      // The manual lookup used the seats from before the asynchronous read.
      ...(serverGame && { games: state.games.map((game) => game.id === id ? withSeatReplies(serverGame, game) : game) }),
    });
    flushPersist();
    return;
  }
  setState({ pendingGames: { ...state.pendingGames, [id]: 'saving' } });
  try {
    await updateRemoteGame(local);
    if (getState().sessionGeneration !== state.sessionGeneration) return;
    setState({ pendingGames: withoutPending(getState().pendingGames, id) });
  } catch (error) {
    if (getState().sessionGeneration !== state.sessionGeneration) return;
    reportError('recover game', error);
    // The failed draft already has its own retry action. Keep unrelated sync errors separate.
    setState({ pendingGames: { ...getState().pendingGames, [id]: 'failed' } });
  }
  flushPersist();
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      sessionGeneration: 0,
      ...emptySession,
      replaceRemoteGames: (games) => set((state) => {
        const byId = new Map(state.games.map((game) => [game.id, game]));
        const merged = games.map((game) => {
          const local = byId.get(game.id);
          byId.delete(game.id);
          if (!local || game === local) return game;
          if (state.pendingGames[game.id]) return withSeatReplies(local, game);
          const active = game.status === 'live' || game.status === 'paused';
          if (!active) cancelTrackerSyncFor(game.id);
          const keepTracker = active && counterWrites.has(game.id);
          if (!keepTracker && !local.corrections.length && !Object.keys(local.ratingsByUser).length) return game;
          return {
            ...game,
            tracker: keepTracker ? local.tracker : game.tracker,
            updatedAt: keepTracker ? Math.max(local.updatedAt, game.updatedAt) : game.updatedAt,
            ratingsByUser: { ...local.ratingsByUser, ...game.ratingsByUser },
            corrections: local.corrections,
          };
        });
        const drafts = [...byId.values()].filter((game) => state.pendingGames[game.id]);
        return { games: [...drafts, ...merged] };
      }),
      retryGame: async (id) => {
        const state = get();
        const game = state.games.find((item) => item.id === id);
        if (!game || state.pendingGames[id] !== 'failed' || game.organizerId !== state.user?.uid) return;
        set({ pendingGames: { ...state.pendingGames, [id]: 'checking' } });
        try {
          const remote = await findRemoteCreation(game);
          const current = get();
          if (current.sessionGeneration !== state.sessionGeneration || current.pendingGames[id] !== 'checking') return;
          if (remote) return reconcileCreation(remote, remote);
          const latest = current.games.find((item) => item.id === id);
          if (!latest) return;
          set({ pendingGames: { ...current.pendingGames, [id]: 'saving' } });
          return saveCreation(latest);
        } catch (error) {
          if (get().sessionGeneration !== state.sessionGeneration || get().pendingGames[id] !== 'checking') return;
          reportError('check game creation', error);
          set({ pendingGames: { ...get().pendingGames, [id]: 'failed' } });
          flushPersist();
        }
      },
      confirmGame: async (remote) => {
        if (get().pendingGames[remote.id] === 'failed') await reconcileCreation(remote);
      },
      discardGame: (id) => {
        if (get().pendingGames[id] !== 'failed') return;
        cancelTrackerSyncFor(id);
        set(({ games, pendingGames }) => ({ games: games.filter((game) => game.id !== id), pendingGames: withoutPending(pendingGames, id) }));
        flushPersist();
      },
      replaceRemoteFriends: (friends) => set((state) => ({
        friends: friends.filter((f) => !state.blockedUsers.some((user) => user.uid === f.uid)),
      })),
      replaceBlockedUsers: (blockedUsers) => set((state) => ({
        blockedUsers, friends: state.friends.filter((f) => !blockedUsers.some((user) => user.uid === f.uid)),
      })),
      replaceRemoteGuests: (guests) => set({ guests }),
      replaceRemoteNotifications: (notifications) => set({ notifications }),
      replaceGameCorrections: (gameId, corrections) => set((state) => ({
        games: state.games.map((game) => game.id === gameId ? { ...game, corrections } : game),
      })),
      setHydrated: (hydrated) => set({ hydrated }),
      setAuthenticatedUser: (user) => {
        if (get().user?.uid === user.uid) {
          set({ user });
          return;
        }
        cancelTrackerSync();
        set({ ...emptySession, user, sessionGeneration: get().sessionGeneration + 1 });
        // Another account's games must not stay on disk for the grouping delay.
        flushPersist();
      },
      clearSession: () => {
        cancelTrackerSync();
        set({ ...emptySession, sessionGeneration: get().sessionGeneration + 1 });
        // Written right away: an app killed just after signing out must not keep the session.
        flushPersist();
      },
      signOut: async () => {
        const { sessionGeneration, user } = get();
        const uid = user?.uid;
        if (firebaseEnabled && uid) await signOutFirebase().catch(reportRemoteFailure('sign out'));
        if (get().sessionGeneration === sessionGeneration) get().clearSession();
      },
      setLocale: (locale) => {
        set((state) => ({ user: state.user ? { ...state.user, locale } : state.user }));
        const user = get().user;
        if (firebaseEnabled && user) void saveProfileLocaleRemote(user.uid, locale).catch(syncFailure('save language'));
      },
      addFriendRequest: async (handle) => {
        const state = get();
        if (state.friends.some((friend) => friend.handle === handle)) return 'exists';

        const temporaryUid = makeId('friend');
        set({
          friends: [...state.friends, { uid: temporaryUid, handle, displayName: handle, status: 'pending', direction: 'outgoing', photoUrl: null }],
        });

        if (!firebaseEnabled) return 'sent';
        const dropTemporary = () => set((current) => ({ friends: current.friends.filter((friend) => friend.uid !== temporaryUid) }));
        try {
          const outcome = await sendFriendRequestRemote(handle);
          // Only a new request brings a snapshot that replaces the placeholder row.
          if (get().sessionGeneration !== state.sessionGeneration) return 'sent';
          if (outcome !== 'sent') dropTemporary();
          // A recent refusal is not revealed to the sender.
          return outcome === 'exists' ? 'exists' : 'sent';
        } catch (error) {
          if (get().sessionGeneration === state.sessionGeneration) dropTemporary();
          return friendRequestFailure(error);
        }
      },
      respondFriendRequest: (friendUid, accept) => set((state) => {
        const friend = state.friends.find((item) => item.uid === friendUid);
        if (!friend) return state;
        if (firebaseEnabled && friend.requestId) {
          void respondFriendRequestRemote(friend.requestId, accept).catch(syncFailure('answer friend request'));
        }
        return { friends: accept ? state.friends.map((item) => item.uid === friendUid ? { ...item, status: 'accepted' as const } : item) : state.friends.filter((item) => item.uid !== friendUid) };
      }),
      removeFriend: (friendUid) => set((state) => {
        if (firebaseEnabled) void removeFriendRemote(friendUid).catch(syncFailure('remove friend'));
        return { friends: state.friends.filter((friend) => friend.uid !== friendUid) };
      }),
      blockUser: async (uid) => {
        const { user, friends, sessionGeneration } = get();
        const friend = friends.find((item) => item.uid === uid);
        if (!user || !friend || uid === user.uid) return false;
        const blocked = { uid, displayName: friend.displayName };
        try {
          if (firebaseEnabled) await saveBlock(user.uid, blocked);
          if (sessionGeneration !== get().sessionGeneration) return false;
          get().replaceBlockedUsers([...get().blockedUsers.filter((item) => item.uid !== uid), blocked]);
          return true;
        } catch (error) {
          reportError('block user', error);
          return false;
        }
      },
      unblockUser: async (uid) => {
        const { user, sessionGeneration } = get();
        if (!user) return false;
        try {
          if (firebaseEnabled) await removeBlock(user.uid, uid);
          if (sessionGeneration !== get().sessionGeneration) return false;
          get().replaceBlockedUsers(get().blockedUsers.filter((item) => item.uid !== uid));
          return true;
        } catch (error) {
          reportError('unblock user', error);
          return false;
        }
      },
      removeGuest: async (id) => {
        const { user, sessionGeneration } = get();
        if (!user) return false;
        try {
          if (firebaseEnabled) await deleteRemoteGuest(user.uid, id);
          if (sessionGeneration !== get().sessionGeneration) return false;
          set(({ guests }) => ({ guests: guests.filter((guest) => guest.id !== id) }));
          return true;
        } catch (error) {
          reportError('remove guest', error);
          return false;
        }
      },
      addGuest: (displayName) => {
        const existing = get().guests.find((guest) => guest.displayName.toLowerCase() === displayName.toLowerCase());
        if (existing) return existing;
        const guest = { id: makeId('guest'), displayName, createdAt: Date.now() };
        set((state) => ({ guests: [...state.guests, guest] }));
        const user = get().user;
        if (firebaseEnabled && user) void saveRemoteGuest(user.uid, guest).catch(syncFailure('save guest'));
        return guest;
      },
      markNotificationsRead: () => set((state) => {
        const unreadIds = state.notifications.filter((notice) => notice.readAt === null).map((notice) => notice.id);
        if (firebaseEnabled && state.user?.uid) {
          void markRemoteNotificationsRead(state.user.uid, unreadIds).catch(syncFailure('mark notifications read'));
        }
        return { notifications: state.notifications.map((notice) => notice.readAt === null ? { ...notice, readAt: Date.now() } : notice) };
      }),
      createGame: (input) => {
        const state = get();
        if (!state.user) throw new Error('Authentication required');
        const createdAt = Date.now();
        const id = makeId('game');
        const commandersFor = (seat: number) => normalizeCommanders(input.format,
          input.commandersBySeat?.[seat] ?? (seat === 0 ? input.commanders : []));
        const friends = input.friendIds.map((uid) => state.friends.find((friend) => friend.uid === uid && isInvitableFriend(friend)));
        const total = 1 + friends.length + input.guestNames.length;
        if (total < 2 || total > 8 || new Set(input.friendIds).size !== friends.length ||
            input.guestNames.some((name, index) => validateGuestName(name, input.guestNames.slice(0, index))) ||
            (input.format === 'other' && validateCustomFormat(input.customFormatName ?? ''))) throw new Error('Invalid game');
        const friendParticipants = friends.map((friend, index) => {
          if (!friend) throw new Error('Friend unavailable');
          return {
            id: `${id}-${friend.uid}`, kind: 'account' as const, displayName: friend.displayName, userId: friend.uid,
            response: 'pending' as const, seat: index + 1, commanders: commandersFor(index + 1),
          };
        });
        const guestParticipants = input.guestNames.map((displayName, index) => {
          const seat = friendParticipants.length + index + 1;
          return { id: `${id}-guest-${index}`, kind: 'guest' as const, displayName: displayName.trim(), userId: null,
            response: 'organizer' as const, seat, commanders: commandersFor(seat) };
        });
        const live = input.captureMode === 'live';
        if (!live && (!Number.isFinite(input.manualPlayedAt) || !Number.isFinite(input.manualDurationMs) ||
            input.manualDurationMs < 60_000 || input.manualDurationMs > 86_400_000 ||
            input.manualPlayedAt + input.manualDurationMs > createdAt || !input.pastResult)) throw new Error('Invalid past game');
        const participants = [
          {
            id: `${id}-${state.user.uid}`, kind: 'account' as const, displayName: state.user.displayName, userId: state.user.uid,
            response: 'organizer' as const, seat: 0, commanders: commandersFor(0),
          },
          ...friendParticipants,
          ...guestParticipants,
        ];
        const playedAt = live ? createdAt : Math.min(input.manualPlayedAt, createdAt);
        const selectedWinner = input.pastResult?.type === 'winner'
          ? participants.find((participant) => participant.seat === input.pastResult?.winnerSeat)
          : null;
        const pastResult: GameResult = input.pastResult?.type === 'winner'
          ? { type: 'winner', winnerParticipantId: selectedWinner?.id ?? null }
          : { type: input.pastResult?.type ?? 'noContest', winnerParticipantId: null };
        const gameWithoutTracker: Omit<Game, 'tracker'> = {
          id, organizerId: state.user.uid, format: input.format, customFormatName: input.customFormatName,
          status: live ? 'live' : 'completed', participants, playedAt,
          startedAt: playedAt, activeSegmentStartedAt: live ? createdAt : null,
          endedAt: live ? null : playedAt + input.manualDurationMs, accumulatedDurationMs: live ? 0 : input.manualDurationMs,
          result: live ? null : pastResult,
          rating: { count: 0, average: null, visible: false }, ratingsByUser: {}, corrections: [], revision: 1, updatedAt: createdAt,
        };
        const game: Game = { ...gameWithoutTracker, tracker: normalizeGameTracker(gameWithoutTracker) };
        if (!live && !isGameResultValid(game, pastResult)) throw new Error('Invalid result');
        set({
          games: [game, ...state.games],
          pendingGames: firebaseEnabled ? { ...state.pendingGames, [id]: 'saving' } : state.pendingGames,
        });
        if (firebaseEnabled) {
          flushPersist();
          void saveCreation(game);
        } else guestParticipants.forEach(({ displayName }) => get().addGuest(displayName));
        return id;
      },
      adjustLife: (gameId, participantId, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustLifeState(game.tracker, participantId, delta)),
      setLife: (gameId, participantId, value) => commitTrackerMutation(set, get, gameId, (game) => setLifeState(game.tracker, participantId, value)),
      adjustPlayerCounter: (gameId, participantId, counter, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustPlayerCounterState(game.tracker, participantId, counter, delta)),
      adjustCommanderTax: (gameId, participantId, sourceId, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustCommanderTaxState(game.tracker, participantId, sourceId, delta)),
      adjustCommanderDamage: (gameId, participantId, sourceId, delta, affectsLife = true) => commitTrackerMutation(set, get, gameId, (game) => adjustCommanderDamageState(game.tracker, participantId, sourceId, delta, affectsLife)),
      setTableMarker: (gameId, marker, participantId) => commitTrackerMutation(set, get, gameId, (game) => setTableMarkerState(game.tracker, marker, participantId)),
      toggleCityBlessing: (gameId, participantId) => commitTrackerMutation(set, get, gameId, (game) => toggleCityBlessingState(game.tracker, participantId)),
      setDayNight: (gameId, state) => commitTrackerMutation(set, get, gameId, (game) => setDayNightState(game.tracker, state)),
      undoTrackerAction: (gameId) => commitTrackerMutation(set, get, gameId, (game) => undoTrackerActionState(game.tracker)),
      resetTracker: (gameId) => commitTrackerMutation(set, get, gameId, (game) => resetGameTracker(game)),
      respondGameInvite: async (gameId, accept) => {
        const state = get();
        const userId = state.user?.uid;
        const game = state.games.find((candidate) => candidate.id === gameId);
        const participant = game?.participants.find((candidate) => candidate.userId === userId);
        if (!userId || !game || !participant || participant.response !== 'pending') return false;

        set((current) => ({
          games: accept
            ? current.games.map((candidate) => candidate.id === gameId ? {
              ...candidate,
              participants: candidate.participants.map((item) => item.id === participant.id ? { ...item, response: 'accepted' as const } : item),
            } : candidate)
            : current.games.filter((candidate) => candidate.id !== gameId),
        }));

        if (!firebaseEnabled) return true;
        try {
          await respondGameInviteRemote(gameId, participant.id, accept);
          return state.sessionGeneration === get().sessionGeneration;
        } catch (error) {
          reportRemoteFailure('respond to game invite')(error);
          if (state.sessionGeneration !== get().sessionGeneration) return false;
          set((current) => {
            const latest = current.games.find((candidate) => candidate.id === gameId);
            if (!latest) return { games: [game, ...current.games] };
            // Restore only our response, leaving simultaneous counter and seat changes intact.
            if (!accept || latest.revision !== game.revision) return current;
            return { games: current.games.map((item) => item !== latest ? item : {
              ...item, participants: item.participants.map((seat) => seat.id === participant.id && seat.response === 'accepted'
                ? { ...seat, response: participant.response } : seat),
            }) };
          });
          return false;
        }
      },
      pauseGame: (gameId) => set((state) => {
        let changed: Game | undefined;
        const games: Game[] = state.games.map((game): Game => {
          if (game.id !== gameId || game.status !== 'live' || game.organizerId !== state.user?.uid) return game;
          changed = { ...game, status: 'paused', accumulatedDurationMs: getElapsedMs(game), activeSegmentStartedAt: null, updatedAt: Date.now() };
          return changed;
        });
        if (changed) cancelTrackerSyncFor(gameId);
        if (firebaseEnabled && changed && mayQueueUpdate(state.pendingGames, gameId)) void updateRemoteGame(changed).catch(syncFailure('pause game'));
        return { games };
      }),
      resumeGame: (gameId) => set((state) => {
        let changed: Game | undefined;
        const games: Game[] = state.games.map((game): Game => {
          if (game.id !== gameId || game.status !== 'paused' || game.organizerId !== state.user?.uid) return game;
          changed = { ...game, status: 'live', activeSegmentStartedAt: Date.now(), updatedAt: Date.now() };
          return changed;
        });
        if (changed) cancelTrackerSyncFor(gameId);
        if (firebaseEnabled && changed && mayQueueUpdate(state.pendingGames, gameId)) void updateRemoteGame(changed).catch(syncFailure('resume game'));
        return { games };
      }),
      finishGame: async (gameId, result) => {
        const state = get();
        const previous = state.games.find((game) => game.id === gameId);
        if (!previous || previous.organizerId !== state.user?.uid || !isGameResultValid(previous, result)) return false;
        const alreadyCompleted = previous.status === 'completed';
        const changed: Game = {
          ...previous,
          status: 'completed',
          accumulatedDurationMs: alreadyCompleted ? previous.accumulatedDurationMs : getElapsedMs(previous),
          activeSegmentStartedAt: null,
          endedAt: previous.endedAt ?? Date.now(),
          result,
          revision: alreadyCompleted ? previous.revision + 1 : previous.revision,
          updatedAt: Date.now(),
        };
        cancelTrackerSyncFor(gameId);
        set((current) => ({ games: current.games.map((game) => game.id === gameId ? changed : game) }));
        if (!firebaseEnabled) return true;
        if (state.pendingGames[gameId]) {
          // Firestore persists ordered writes even before the initial batch is acknowledged.
          if (state.pendingGames[gameId] === 'saving') void updateRemoteGame(changed).catch(syncFailure('queue game result'));
          flushPersist();
          return true;
        }
        const network = await NetInfo.fetch().catch(() => null);
        if (get().sessionGeneration !== state.sessionGeneration) return false;
        if (network?.isConnected === false || network?.isInternetReachable === false) {
          void updateRemoteGame(changed, alreadyCompleted ? ['result'] : undefined).catch(syncFailure('queue game result'));
          return true;
        }
        try {
          await updateRemoteGame(changed, alreadyCompleted ? ['result'] : undefined);
          return state.sessionGeneration === get().sessionGeneration;
        } catch (error) {
          reportRemoteFailure('finish game')(error);
          if (state.sessionGeneration !== get().sessionGeneration) return false;
          set((current) => ({ games: current.games.map((game) => game === changed ? previous : game) }));
          return false;
        }
      },
      updateGame: async (gameId, input) => {
        const state = get();
        const previous = state.games.find((game) => game.id === gameId);
        if (!previous || previous.organizerId !== state.user?.uid || state.pendingGames[gameId]) return false;
        const changed = applyGameEdit(previous, input);
        if (!changed) return false;
        if (changed === previous) return true;
        cancelTrackerSyncFor(gameId);
        set((current) => ({ games: current.games.map((game) => game.id === gameId ? changed : game) }));
        try {
          if (firebaseEnabled) await replaceRemoteGame(previous, changed);
          if (state.sessionGeneration !== get().sessionGeneration) return false;
          for (const seat of changed.participants) {
            if (seat.kind === 'guest' && seat.response !== 'detached' && !previous.participants.some((p) => p.id === seat.id)) get().addGuest(seat.displayName);
          }
          return true;
        } catch (error) {
          reportRemoteFailure('correct game')(error);
          if (state.sessionGeneration !== get().sessionGeneration) return false;
          set((current) => ({ games: current.games.map((game) => game === changed ? previous : game) }));
          return false;
        }
      },
      rateGame: async (gameId, score) => {
        const state = get();
        const userId = state.user?.uid;
        if (!userId || state.pendingGames[gameId] || !ratingSchema.safeParse(score).success) return false;
        const selectedGame = state.games.find((game) => game.id === gameId);
        const ownParticipant = selectedGame?.participants.find((participant) => participant.userId === userId);
        if (selectedGame?.status !== 'completed' || !ownParticipant || !['organizer', 'accepted'].includes(ownParticipant.response) || selectedGame.ratingsByUser[userId] !== undefined) return false;
        let savedScore = score;
        let remoteAggregate: Game['rating'] | null = null;
        if (firebaseEnabled) {
          try {
            const submission = await submitRatingRemote(gameId, score);
            if (state.sessionGeneration !== get().sessionGeneration) return false;
            savedScore = submission.score;
            remoteAggregate = {
              count: submission.count,
              average: submission.average,
              visible: submission.count >= 2 && submission.average !== null,
            };
          } catch (error) {
            reportRemoteFailure('submit rating')(error);
            return false;
          }
        }
        set((current) => ({
          games: current.games.map((game) => {
            if (game.id !== gameId) return game;
            const ratingsByUser = { ...game.ratingsByUser, [userId]: savedScore };
            return {
              ...game,
              ratingsByUser,
              rating: remoteAggregate ?? buildRatingAggregate(ratingsByUser),
              updatedAt: Date.now(),
            };
          }),
        }));
        return true;
      },
      detachGame: async (gameId) => {
        const state = get();
        const userId = state.user?.uid;
        const previous = state.games.find((game) => game.id === gameId);
        if (!userId || !previous || state.pendingGames[gameId]) return false;
        set((current) => ({ games: current.games.filter((game) => game.id !== gameId) }));
        if (!firebaseEnabled) return true;
        try {
          await detachRemoteGame(gameId);
          return state.sessionGeneration === get().sessionGeneration;
        } catch (error) {
          reportRemoteFailure('detach game')(error);
          if (state.sessionGeneration !== get().sessionGeneration) return false;
          set((current) => current.games.some((item) => item.id === gameId) ? current : { games: [previous, ...current.games] });
          return false;
        }
      },
    }),
    {
      name: 'magic-scorebook-local-v1',
      version: 5,
      storage: groupedStorage,
      partialize: ({ user, friends, guests, games, notifications, blockedUsers, pendingGames, deletionPending }): PersistedState => ({ user, friends, guests, games, notifications, blockedUsers, pendingGames, deletionPending }),
      migrate: (persistedState, version) => {
        const state = persistedState as Partial<AppState>;
        // Builds up to 1.0.0 (3) seeded every install with demo friends, games and
        // notifications. Drop them; Firestore listeners refill real accounts.
        if (version < 4) {
          return { ...emptySession, user: state.user?.uid === 'user-joey' ? null : state.user ?? null };
        }
        return {
          ...emptySession,
          ...state,
          games: state.games?.map((game) => {
            const compatible = { ...game, corrections: game.corrections ?? [] } as Game;
            return { ...compatible, tracker: normalizeGameTracker(compatible) };
          }) ?? [],
        } as PersistedState;
      },
      onRehydrateStorage: () => (state, error) => {
        if (state) state.setHydrated(true);
        else {
          reportError('restore local state', error);
          useAppStore.setState({ hydrated: true, syncError: true });
        }
      },
    },
  ),
);
