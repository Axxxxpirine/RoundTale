import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState as NativeAppState } from 'react-native';
import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';

import { buildRatingAggregate, getElapsedMs, isGameResultValid } from '@/domain/gameMath';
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
  detachRemoteGame,
  firebaseEnabled,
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

/** Everything that belongs to one signed-in account. */
const emptySession = {
  user: null,
  friends: [] as Friend[],
  guests: [] as GuestPlayer[],
  games: [] as Game[],
  notifications: [] as Notification[],
} satisfies Pick<AppState, 'user' | 'friends' | 'guests' | 'games' | 'notifications'>;

interface AppState {
  hydrated: boolean;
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
  adjustCommanderDamage: (gameId: string, participantId: string, sourceId: string, delta: number) => void;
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

const trackerSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

function cancelTrackerSync() {
  trackerSyncTimers.forEach((timer) => clearTimeout(timer));
  trackerSyncTimers.clear();
}

/** A write that carries the whole game (pause, result, correction) replaces any pending counter sync. */
function cancelTrackerSyncFor(gameId: string) {
  const timer = trackerSyncTimers.get(gameId);
  if (timer) clearTimeout(timer);
  trackerSyncTimers.delete(gameId);
}

type PersistedState = Pick<AppState, 'user' | 'friends' | 'guests' | 'games' | 'notifications'>;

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
    void AsyncStorage.setItem(name, JSON.stringify(value)).catch(() => undefined);
  }
}

NativeAppState.addEventListener?.('change', (state) => {
  if (state !== 'active') flushPersist();
});

const groupedStorage: PersistStorage<PersistedState> = {
  getItem: async (name) => {
    const pending = pendingPersist.get(name);
    if (pending) return pending;
    const raw = await AsyncStorage.getItem(name);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StorageValue<PersistedState>;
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
  const previousTimer = trackerSyncTimers.get(gameId);
  if (previousTimer) clearTimeout(previousTimer);
  trackerSyncTimers.set(gameId, setTimeout(() => {
    trackerSyncTimers.delete(gameId);
    const latest = get().games.find((game) => game.id === gameId);
    if (latest) void updateRemoteGame(latest).catch(reportRemoteFailure('sync game counters'));
  }, 250));
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      ...emptySession,
      replaceRemoteGames: (games) => set((state) => ({
        games: games.map((game) => {
          const localGame = state.games.find((candidate) => candidate.id === game.id);
          if (!localGame) return game;
          // Counter taps not yet sent (debounced) must survive an unrelated snapshot.
          const unsentTracker = trackerSyncTimers.has(game.id) ? { tracker: localGame.tracker } : {};
          return { ...game, ...unsentTracker, ratingsByUser: { ...game.ratingsByUser, ...localGame.ratingsByUser }, corrections: localGame.corrections };
        }),
      })),
      replaceRemoteFriends: (friends) => set({ friends }),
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
        set({ ...emptySession, user });
        // Another account's games must not stay on disk for the grouping delay.
        flushPersist();
      },
      clearSession: () => {
        cancelTrackerSync();
        set(emptySession);
        // Written right away: an app killed just after signing out must not keep the session.
        flushPersist();
      },
      signOut: async () => {
        const uid = get().user?.uid;
        if (firebaseEnabled && uid) await signOutFirebase().catch(reportRemoteFailure('sign out'));
        get().clearSession();
      },
      setLocale: (locale) => {
        set((state) => ({ user: state.user ? { ...state.user, locale } : state.user }));
        const user = get().user;
        if (firebaseEnabled && user) void saveProfileLocaleRemote(user.uid, locale).catch(reportRemoteFailure('save language'));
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
          if (outcome !== 'sent') dropTemporary();
          // A recent refusal is not revealed to the sender.
          return outcome === 'exists' ? 'exists' : 'sent';
        } catch (error) {
          dropTemporary();
          return friendRequestFailure(error);
        }
      },
      respondFriendRequest: (friendUid, accept) => set((state) => {
        const friend = state.friends.find((item) => item.uid === friendUid);
        if (!friend) return state;
        if (firebaseEnabled && friend.requestId) {
          void respondFriendRequestRemote(friend.requestId, accept).catch(reportRemoteFailure('answer friend request'));
        }
        return { friends: accept ? state.friends.map((item) => item.uid === friendUid ? { ...item, status: 'accepted' as const } : item) : state.friends.filter((item) => item.uid !== friendUid) };
      }),
      removeFriend: (friendUid) => set((state) => {
        if (firebaseEnabled) void removeFriendRemote(friendUid).catch(reportRemoteFailure('remove friend'));
        return { friends: state.friends.filter((friend) => friend.uid !== friendUid) };
      }),
      addGuest: (displayName) => {
        const existing = get().guests.find((guest) => guest.displayName.toLowerCase() === displayName.toLowerCase());
        if (existing) return existing;
        const guest = { id: makeId('guest'), displayName, createdAt: Date.now() };
        set((state) => ({ guests: [...state.guests, guest] }));
        const user = get().user;
        if (firebaseEnabled && user) void saveRemoteGuest(user.uid, guest).catch(reportRemoteFailure('save guest'));
        return guest;
      },
      markNotificationsRead: () => set((state) => {
        const unreadIds = state.notifications.filter((notice) => notice.readAt === null).map((notice) => notice.id);
        if (firebaseEnabled && state.user?.uid) {
          void markRemoteNotificationsRead(state.user.uid, unreadIds).catch(reportRemoteFailure('mark notifications read'));
        }
        return { notifications: state.notifications.map((notice) => notice.readAt === null ? { ...notice, readAt: Date.now() } : notice) };
      }),
      createGame: (input) => {
        const state = get();
        if (!state.user) throw new Error('Authentication required');
        const createdAt = Date.now();
        const id = makeId('game');
        const friendParticipants = state.friends
          .filter((friend) => input.friendIds.includes(friend.uid))
          .map((friend, index) => ({
            id: `${id}-${friend.uid}`, kind: 'account' as const, displayName: friend.displayName, userId: friend.uid,
            response: 'pending' as const, seat: index + 1, commanders: [],
          }));
        const guestParticipants = input.guestNames.map((displayName, index) => ({
          id: `${id}-guest-${index}`, kind: 'guest' as const, displayName, userId: null,
          response: 'organizer' as const, seat: friendParticipants.length + index + 1, commanders: [],
        }));
        const live = input.captureMode === 'live';
        const participants = [
          {
            id: `${id}-${state.user.uid}`, kind: 'account' as const, displayName: state.user.displayName, userId: state.user.uid,
            response: 'organizer' as const, seat: 0, commanders: normalizeCommanders(input.format, input.commanders),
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
        set({ games: [game, ...state.games] });
        if (firebaseEnabled) void createRemoteGame(game).catch(reportRemoteFailure('create game'));
        return id;
      },
      adjustLife: (gameId, participantId, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustLifeState(game.tracker, participantId, delta)),
      setLife: (gameId, participantId, value) => commitTrackerMutation(set, get, gameId, (game) => setLifeState(game.tracker, participantId, value)),
      adjustPlayerCounter: (gameId, participantId, counter, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustPlayerCounterState(game.tracker, participantId, counter, delta)),
      adjustCommanderTax: (gameId, participantId, sourceId, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustCommanderTaxState(game.tracker, participantId, sourceId, delta)),
      adjustCommanderDamage: (gameId, participantId, sourceId, delta) => commitTrackerMutation(set, get, gameId, (game) => adjustCommanderDamageState(game.tracker, participantId, sourceId, delta)),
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
          return true;
        } catch (error) {
          reportRemoteFailure('respond to game invite')(error);
          set((current) => ({
            games: current.games.some((candidate) => candidate.id === gameId)
              ? current.games.map((candidate) => candidate.id === gameId ? game : candidate)
              : [game, ...current.games],
          }));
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
        if (firebaseEnabled && changed) void updateRemoteGame(changed).catch(reportRemoteFailure('pause game'));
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
        if (firebaseEnabled && changed) void updateRemoteGame(changed).catch(reportRemoteFailure('resume game'));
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
        const network = await NetInfo.fetch();
        if (network.isConnected === false) {
          void updateRemoteGame(changed, alreadyCompleted ? ['result'] : undefined).catch(reportRemoteFailure('queue game result'));
          return true;
        }
        try {
          await updateRemoteGame(changed, alreadyCompleted ? ['result'] : undefined);
          return true;
        } catch (error) {
          reportRemoteFailure('finish game')(error);
          set((current) => ({ games: current.games.map((game) => game.id === gameId ? previous : game) }));
          return false;
        }
      },
      updateGame: async (gameId, input) => {
        const state = get();
        const previous = state.games.find((game) => game.id === gameId);
        if (!previous || previous.organizerId !== state.user?.uid) return false;
        const changed = applyGameEdit(previous, input);
        if (!changed) return false;
        if (changed === previous) return true;
        cancelTrackerSyncFor(gameId);
        set((current) => ({ games: current.games.map((game) => game.id === gameId ? changed : game) }));
        if (!firebaseEnabled) return true;
        try {
          await replaceRemoteGame(previous, changed);
          return true;
        } catch (error) {
          reportRemoteFailure('correct game')(error);
          set((current) => ({ games: current.games.map((game) => game.id === gameId ? previous : game) }));
          return false;
        }
      },
      rateGame: async (gameId, score) => {
        const state = get();
        const userId = state.user?.uid;
        if (!userId) return false;
        const selectedGame = state.games.find((game) => game.id === gameId);
        const ownParticipant = selectedGame?.participants.find((participant) => participant.userId === userId);
        if (!selectedGame || !ownParticipant || !['organizer', 'accepted'].includes(ownParticipant.response) || selectedGame.ratingsByUser[userId] !== undefined) return false;
        let savedScore = score;
        let remoteAggregate: Game['rating'] | null = null;
        if (firebaseEnabled) {
          try {
            const submission = await submitRatingRemote(gameId, score);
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
        if (!userId || !previous) return false;
        set((current) => ({ games: current.games.filter((game) => game.id !== gameId) }));
        if (!firebaseEnabled) return true;
        try {
          await detachRemoteGame(gameId);
          return true;
        } catch (error) {
          reportRemoteFailure('detach game')(error);
          set((current) => ({ games: [previous, ...current.games] }));
          return false;
        }
      },
    }),
    {
      name: 'magic-scorebook-local-v1',
      version: 4,
      storage: groupedStorage,
      partialize: ({ user, friends, guests, games, notifications }): PersistedState => ({ user, friends, guests, games, notifications }),
      migrate: (persistedState, version) => {
        const state = persistedState as Partial<AppState>;
        // Builds up to 1.0.0 (3) seeded every install with demo friends, games and
        // notifications. Drop them; Firestore listeners refill real accounts.
        if (version < 4) {
          return { ...emptySession, user: state.user?.uid === 'user-joey' ? null : state.user ?? null };
        }
        return {
          ...state,
          games: state.games?.map((game) => {
            const compatible = { ...game, corrections: game.corrections ?? [] } as Game;
            return { ...compatible, tracker: normalizeGameTracker(compatible) };
          }) ?? [],
        } as PersistedState;
      },
      onRehydrateStorage: () => (state) => state?.setHydrated(true),
    },
  ),
);
