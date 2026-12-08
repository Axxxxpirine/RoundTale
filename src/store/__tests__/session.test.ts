jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn(async () => ({ isConnected: true })) }));
jest.mock('@/services/firebase/client', () => ({
  firebaseEnabled: true,
  signOutFirebase: jest.fn(async () => undefined),
  createRemoteGame: jest.fn(async () => undefined),
  saveRemoteGuest: jest.fn(async () => undefined),
}));

import type { CreateGameInput, UserProfile } from '@/domain/types';
import { signOutFirebase } from '@/services/firebase/client';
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
