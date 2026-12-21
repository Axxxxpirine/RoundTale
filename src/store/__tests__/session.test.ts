jest.mock('@/services/firebase/blocks', () => ({}));
jest.mock('react-native/Libraries/AppState/AppState', () => {
  const events = new (require('events').EventEmitter)();
  return { __esModule: true, default: { addEventListener: events.on.bind(events), emit: events.emit.bind(events) } };
});
jest.mock('@/services/errorReporting', () => ({ reportError: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn(async () => ({ isConnected: true })) }));
jest.mock('@/services/firebase/client', () => ({
  firebaseEnabled: true,
  signOutFirebase: jest.fn(async () => undefined),
  detachRemoteGame: jest.fn(),
  updateRemoteTracker: jest.fn(async () => undefined),
  updateRemoteGame: jest.fn(async () => undefined),
  respondGameInviteRemote: jest.fn(),
  submitRatingRemote: jest.fn(),
  createRemoteGame: jest.fn(async () => undefined),
  findRemoteCreation: jest.fn(async () => null),
  saveRemoteGuest: jest.fn(async () => undefined),
}));

import type { CreateGameInput, UserProfile } from '@/domain/types';
import { AppState } from 'react-native';
import { signOutFirebase, createRemoteGame, findRemoteCreation, detachRemoteGame, updateRemoteGame, updateRemoteTracker, respondGameInviteRemote } from '@/services/firebase/client';
import { useAppStore } from '@/store/useAppStore';

const alice: UserProfile = { uid: 'alice', handle: 'alice', displayName: 'Alice', email: 'alice@example.com', photoUrl: null, locale: 'fr-FR' };
const bob: UserProfile = { ...alice, uid: 'bob', handle: 'bob', displayName: 'Bob' };

function seedAccountData() {
  useAppStore.getState().addGuest('Jules');
  const input: CreateGameInput = {
    format: 'commander', customFormatName: null, captureMode: 'live', friendIds: [], guestNames: ['Jules'], commanders: [],
    manualPlayedAt: Date.now(), manualDurationMs: 0, pastResult: null,
  };
  useAppStore.getState().createGame(input);
  useAppStore.setState({ friends: [{ uid: 'f', handle: 'f', displayName: 'F', status: 'accepted', photoUrl: null }] });
}

describe('account session', () => {
  beforeEach(() => {
    useAppStore.getState().clearSession();
    jest.clearAllMocks();
  });

  test('a fresh install has no demo data', () => {
    const state = useAppStore.getState();
    expect(state.user).toBeNull();
    expect(state.games).toEqual([]);
    expect(state.friends).toEqual([]);
    expect(state.guests).toEqual([]);
    expect(state.notifications).toEqual([]);
  });

  test('signing in as another account drops the previous account data', () => {
    useAppStore.getState().setAuthenticatedUser(alice);
    seedAccountData();
    expect(useAppStore.getState().games).toHaveLength(1);

    useAppStore.getState().setAuthenticatedUser({ ...alice, displayName: 'Alice B.' });
    expect(useAppStore.getState().games).toHaveLength(1);

    useAppStore.getState().setAuthenticatedUser(bob);
    const state = useAppStore.getState();
    expect(state.user?.uid).toBe('bob');
    expect(state.games).toEqual([]);
    expect(state.guests).toEqual([]);
    expect(state.friends).toEqual([]);
  });

  test('sign-out signs out of Firebase, then clears everything', async () => {
    useAppStore.getState().setAuthenticatedUser(alice);
    seedAccountData();

    await useAppStore.getState().signOut();

    expect(signOutFirebase).toHaveBeenCalled();
    const state = useAppStore.getState();
    expect(state.user).toBeNull();
    expect(state.games).toEqual([]);
    expect(state.guests).toEqual([]);
    expect(state.friends).toEqual([]);
  });
});

const createInput: CreateGameInput = {
  format: 'commander', customFormatName: null, captureMode: 'live', friendIds: [], guestNames: ['Jules'], commanders: [],
  manualPlayedAt: Date.now(), manualDurationMs: 0, pastResult: null,
};
const current = useAppStore.getState;

describe('concurrent synchronization', () => {
  beforeEach(() => {
    current().clearSession();
    current().setAuthenticatedUser(alice);
    jest.clearAllMocks();
  });

  test.each([alice, bob])('late rollback cannot restore data after signing back in as $uid', async (next) => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    jest.mocked(detachRemoteGame).mockRejectedValueOnce(new Error('offline'));
    const detach = current().detachGame(id);
    current().clearSession();
    current().setAuthenticatedUser(next);
    expect(await detach).toBe(false);
    expect(current().games).toEqual([]);
  });

  test('declined invitation cannot leak to another account on error', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    const game = current().games[0]!;
    useAppStore.setState({ games: [{ ...game, organizerId: 'other', participants: game.participants.map((p) => ({ ...p, response: 'pending' })) }] });
    jest.mocked(respondGameInviteRemote).mockRejectedValueOnce(new Error('offline'));
    const decline = current().respondGameInvite(id, false);
    current().setAuthenticatedUser(bob);
    expect(await decline).toBe(false);
    expect(current().games).toEqual([]);
  });

  test('failed creation stays local across snapshots, retry reuses the same id and latest life', async () => {
    jest.mocked(createRemoteGame).mockRejectedValueOnce(new Error('denied'));
    const id = current().createGame(createInput);
    const game = current().games[0]!;
    current().adjustLife(id, game.participants[0]!.id, -2);
    await Promise.resolve();
    current().replaceRemoteGames([]);
    expect(current().games[0]?.id).toBe(id);
    expect(current().pendingGames[id]).toBe('failed');
    const retry = current().games[0]!;
    await current().retryGame(id);
    expect(createRemoteGame).toHaveBeenLastCalledWith(retry);
    expect(current().pendingGames[id]).toBeUndefined();
  });

  test('unknown friends cannot silently disappear, and guests get their own commander', () => {
    expect(() => current().createGame({ ...createInput, friendIds: ['gone'] })).toThrow();
    const card = { id: 'c1', name: 'Commander', imageUri: null };
    current().createGame({ ...createInput, commandersBySeat: { 1: [card] } });
    expect(current().games[0]?.participants[1]?.commanders[0]?.id).toBe('c1');
  });

  test('pausing during offline creation queues the timer change before the first acknowledgement', async () => {
    let resolve!: () => void;
    jest.mocked(createRemoteGame).mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
    const id = current().createGame(createInput);
    current().pauseGame(id);
    expect(updateRemoteGame).toHaveBeenCalledWith(expect.objectContaining({ status: 'paused', id }));
    resolve();
    await Promise.resolve();
    expect(updateRemoteGame).toHaveBeenCalledTimes(1);
    expect(current().pendingGames[id]).toBeUndefined();
  });

  test('a late failure cannot mark the next account as unsynced', async () => {
    jest.mocked(createRemoteGame).mockRejectedValueOnce(new Error('denied'));
    current().createGame(createInput);
    current().setAuthenticatedUser(bob);
    await Promise.resolve();
    expect(current().pendingGames).toEqual({});
    expect(current().syncError).toBe(false);
  });

  test('a restored result survives the initial live snapshot until reconciliation is acknowledged', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    const initial = current().games[0]!;
    const final = { ...initial, status: 'completed' as const, updatedAt: initial.updatedAt + 500, endedAt: initial.updatedAt + 500,
      result: { type: 'draw' as const, winnerParticipantId: null } };
    useAppStore.setState({ games: [final], pendingGames: { [id]: 'failed' } });
    let resolve!: () => void;
    jest.mocked(updateRemoteGame).mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
    current().confirmGame(initial);
    current().replaceRemoteGames([initial]);
    expect(updateRemoteGame).toHaveBeenCalledWith(final);
    expect(current().games[0]).toEqual(final);
    expect(current().pendingGames[id]).toBe('saving');
    resolve();
    await Promise.resolve();
    expect(current().pendingGames[id]).toBeUndefined();
  });

  test('a restored draft never reopens a game already finished elsewhere', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    const remote = { ...current().games[0]!, status: 'completed' as const, updatedAt: 1 };
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    current().confirmGame(remote);
    current().replaceRemoteGames([remote]);
    expect(current().games[0]?.status).toBe('completed');
    expect(updateRemoteGame).not.toHaveBeenCalled();
  });

  test('retry after a failed recovery updates the original table without recreating it', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    const initial = current().games[0]!;
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    await current().finishGame(id, { type: 'draw', winnerParticipantId: null });
    const final = current().games[0]!;
    jest.mocked(updateRemoteGame).mockRejectedValueOnce(new Error('temporary failure'));
    await current().confirmGame(initial);
    expect(current().pendingGames[id]).toBe('failed');
    current().replaceRemoteGames([initial]);
    jest.mocked(findRemoteCreation).mockResolvedValueOnce(initial);
    await current().retryGame(id);
    expect(createRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).toHaveBeenCalledTimes(2);
    expect(updateRemoteGame).toHaveBeenLastCalledWith(final);
    expect(current().games[0]).toEqual(final);
    expect(current().pendingGames[id]).toBeUndefined();
    expect(current().syncError).toBe(false);
  });

  test('a retry during reconnection keeps edits and coalesces duplicate taps and acknowledgements', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    const initial = current().games[0]!;
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    let resolve!: (game: typeof initial) => void;
    jest.mocked(findRemoteCreation).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const retry = current().retryGame(id);
    await current().retryGame(id);
    current().adjustLife(id, initial.participants[0]!.id, -2);
    current().pauseGame(id);
    await current().finishGame(id, { type: 'draw', winnerParticipantId: null });
    const final = current().games[0]!;
    expect(updateRemoteGame).not.toHaveBeenCalled();
    current().confirmGame(initial);
    current().replaceRemoteGames([initial]);
    resolve(initial);
    await retry;
    expect(findRemoteCreation).toHaveBeenCalledTimes(1);
    expect(createRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).toHaveBeenCalledWith(final);
    expect(current().pendingGames[id]).toBeUndefined();
  });

  test('a failed server check is never interpreted as a missing creation', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    jest.mocked(findRemoteCreation).mockRejectedValueOnce(new Error('offline'));
    await current().retryGame(id);
    current().replaceRemoteGames([]);
    expect(current().pendingGames[id]).toBe('failed');
    expect(current().games[0]?.id).toBe(id);
    expect(createRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).not.toHaveBeenCalled();
  });

  test('manual recovery adopts an already finished server result without writing', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    const remote = { ...current().games[0]!, status: 'completed' as const,
      result: { type: 'draw' as const, winnerParticipantId: null } };
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    jest.mocked(findRemoteCreation).mockResolvedValueOnce(remote);
    await current().retryGame(id);
    expect(current().games[0]).toEqual(remote);
    expect(current().pendingGames[id]).toBeUndefined();
    expect(createRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).not.toHaveBeenCalled();
  });

  test.each(['completed', 'live'] as const)('a reply received during a retry survives a %s server snapshot', async (status) => {
    current().replaceRemoteFriends([{ uid: 'bob', handle: 'bob_1', displayName: 'Bob', photoUrl: null, status: 'accepted' }]);
    const id = current().createGame({ ...createInput, guestNames: [], friendIds: ['bob'] });
    await Promise.resolve();
    const initial = current().games[0]!;
    const remote = { ...initial, status, result: status === 'completed'
      ? { type: 'draw' as const, winnerParticipantId: null } : null };
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    let resolve!: (game: typeof initial) => void;
    jest.mocked(findRemoteCreation).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const retry = current().retryGame(id);
    const winner = initial.participants[0]!.id;
    current().adjustLife(id, winner, -2);
    await current().finishGame(id, { type: 'winner', winnerParticipantId: winner });
    const local = current().games[0]!;
    const participants = initial.participants.map((seat) => seat.userId === 'bob'
      ? { ...seat, response: 'accepted' as const } : seat);
    current().replaceRemoteGames([{ ...remote, participants }]);
    resolve(remote);
    await retry;
    expect(current().games[0]).toEqual({ ...(status === 'completed' ? remote : local), participants });
    expect(current().pendingGames[id]).toBeUndefined();
    expect(createRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).toHaveBeenCalledTimes(status === 'completed' ? 0 : 1);
  });

  test('stale seats cannot undo a refusal or restore a deleted player during recovery', async () => {
    current().replaceRemoteFriends([{ uid: 'bob', handle: 'bob_1', displayName: 'Bob', photoUrl: null, status: 'accepted' }]);
    const id = current().createGame({ ...createInput, guestNames: [], friendIds: ['bob'] });
    await Promise.resolve();
    const initial = current().games[0]!;
    const [owner, invitee] = initial.participants;
    const declined = { ...invitee!, response: 'declined' as const };
    const erased = { ...declined, response: 'detached' as const, kind: 'guest' as const, userId: null, displayName: 'Joueur supprimé' };
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    current().replaceRemoteGames([{ ...initial, participants: [owner!, declined] }]);
    current().replaceRemoteGames([initial]);
    expect(current().games[0]?.participants[1]).toEqual(declined);
    current().replaceRemoteGames([{ ...initial, participants: [owner!, erased] }]);
    current().replaceRemoteGames([initial]);
    jest.mocked(findRemoteCreation).mockResolvedValueOnce(initial);
    await current().retryGame(id);
    expect(current().games[0]?.participants[1]).toEqual(erased);
    expect(updateRemoteGame).not.toHaveBeenCalled();
  });

  test('a late lookup cannot create a table after changing accounts', async () => {
    const id = current().createGame(createInput);
    await Promise.resolve();
    useAppStore.setState({ pendingGames: { [id]: 'failed' } });
    const retry = current().retryGame(id);
    current().setAuthenticatedUser(bob);
    await retry;
    expect(current().games).toEqual([]);
    expect(current().pendingGames).toEqual({});
    expect(createRemoteGame).toHaveBeenCalledTimes(1);
    expect(updateRemoteGame).not.toHaveBeenCalled();
  });

  test('a fallback UID from an old cache must never become a participant name', () => {
    useAppStore.setState({ friends: [{ uid: 'uid-only', handle: 'uid-only', displayName: 'uid-only', photoUrl: null, status: 'accepted' }] });
    expect(() => current().createGame({ ...createInput, friendIds: ['uid-only'] })).toThrow();
  });

  test('stale snapshots cannot roll back counters during overlapping writes', async () => {
    jest.useFakeTimers();
    try {
      const id = current().createGame(createInput);
      await Promise.resolve();
      const game = current().games[0]!;
      const seat = game.participants[0]!.id;
      const life = () => current().games[0]!.tracker.players[seat]!.life;
      const finishes: (() => void)[] = [];
      const delay = () => new Promise<void>((resolve) => finishes.push(resolve));
      jest.mocked(updateRemoteTracker).mockImplementationOnce(delay).mockImplementationOnce(delay);

      current().adjustLife(id, seat, -3);
      jest.advanceTimersByTime(251);
      current().replaceRemoteGames([{ ...game }]);
      expect(life()).toBe(37);
      current().adjustLife(id, seat, -1);
      jest.advanceTimersByTime(251);
      expect(finishes).toHaveLength(2);
      finishes[0]!();
      await jest.advanceTimersByTimeAsync(0);
      current().replaceRemoteGames([{ ...game }]);
      expect(life()).toBe(36);
      finishes[1]!();
      await jest.advanceTimersByTimeAsync(0);
      current().replaceRemoteGames([{ ...game, updatedAt: Date.now() }]);
      expect(life()).toBe(40);
    } finally { jest.useRealTimers(); }
  });

  test('leaving the foreground queues the latest counters once before the debounce ends', async () => {
    jest.useFakeTimers();
    try {
      const id = current().createGame(createInput);
      await Promise.resolve();
      const seat = current().games[0]!.participants[0]!.id;
      current().adjustLife(id, seat, -1);
      current().adjustLife(id, seat, -2);
      expect(updateRemoteTracker).not.toHaveBeenCalled();
      const events = AppState as typeof AppState & { emit: (name: 'change', state: string) => void };
      events.emit('change', 'inactive');
      expect(updateRemoteTracker).toHaveBeenCalledWith(current().games[0]);
      events.emit('change', 'background');
      jest.advanceTimersByTime(300);
      expect(updateRemoteTracker).toHaveBeenCalledTimes(1);
    } finally { jest.useRealTimers(); }
  });

  test('a terminal snapshot invalidates the queued counter write', async () => {
    jest.useFakeTimers();
    try {
      const id = current().createGame(createInput);
      await Promise.resolve();
      const game = current().games[0]!;
      current().adjustLife(id, game.participants[0]!.id, -3);
      current().replaceRemoteGames([{ ...game, status: 'completed' }]);
      jest.advanceTimersByTime(300);
      expect(updateRemoteTracker).not.toHaveBeenCalled();
      expect(current().games[0]?.tracker).toEqual(game.tracker);
    } finally { jest.useRealTimers(); }
  });
});
