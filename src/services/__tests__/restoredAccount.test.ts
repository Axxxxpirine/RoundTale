const mockAuth = { currentUser: { uid: 'alice', isAnonymous: true } };
const mockDeleteUser = jest.fn();
const mockCommit = jest.fn();
const mockReload = jest.fn();
const mockSignOut = jest.fn();
const mockGet = jest.fn();
const mockUpdate = jest.fn();
const mockSnapshot = jest.fn();

jest.mock('@react-native-firebase/app', () => ({ getApp: () => ({}) }));
jest.mock('@react-native-firebase/app-check', () => ({ initializeAppCheck: jest.fn(async () => ({})) }));
jest.mock('@react-native-google-signin/google-signin', () => ({}));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => mockAuth, connectAuthEmulator: jest.fn(), reload: mockReload, signOut: mockSignOut,
  deleteUser: mockDeleteUser,
}));
jest.mock('@react-native-firebase/firestore', () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: jest.fn(),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  collection: jest.fn(),
  query: jest.fn(), where: jest.fn(), limit: jest.fn(), collectionGroup: jest.fn(),
  getDocsFromServer: async () => ({ docs: [], empty: true }),
  writeBatch: () => ({ commit: mockCommit, delete: jest.fn() }),
  getDocFromServer: mockGet,
  deleteField: () => 'delete',
  serverTimestamp: () => 'timestamp',
  updateDoc: mockUpdate,
  onSnapshot: mockSnapshot,
}));
jest.mock('@/i18n', () => ({ t: (key: string) => key }));

const originalEnabled = process.env.EXPO_PUBLIC_FIREBASE_ENABLED;
process.env.EXPO_PUBLIC_FIREBASE_ENABLED = 'true';
const { checkRestoredAccount, deleteFirebaseAccount, saveProfileLocaleRemote, verifyFirebaseSession } = require('../firebase/client') as typeof import('../firebase/client');
const { subscribeBlockedUsers } = require('../firebase/blocks') as typeof import('../firebase/blocks');
if (originalEnabled === undefined) delete process.env.EXPO_PUBLIC_FIREBASE_ENABLED;
else process.env.EXPO_PUBLIC_FIREBASE_ENABLED = originalEnabled;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.currentUser = { uid: 'alice', isAnonymous: true };
});

test('guest recovery distinguishes failed profile cleanup from a final Auth failure', async () => {
  const askPassword = jest.fn();
  const erased = jest.fn();
  const existing = { exists: () => true, data: () => ({}) };
  mockGet.mockResolvedValueOnce(existing).mockResolvedValueOnce(existing);
  mockCommit.mockRejectedValueOnce(new Error('offline'));
  await expect(deleteFirebaseAccount(askPassword, undefined, erased)).rejects.toThrow('offline');
  expect(erased).not.toHaveBeenCalled();
  expect(mockDeleteUser).not.toHaveBeenCalled();

  mockGet.mockResolvedValueOnce(existing).mockResolvedValueOnce(existing);
  mockDeleteUser.mockRejectedValueOnce({ code: 'auth/requires-recent-login' });
  await expect(deleteFirebaseAccount(askPassword, undefined, erased)).rejects.toMatchObject({ code: 'auth/requires-recent-login' });
  expect(erased).toHaveBeenCalledTimes(1);
  expect(askPassword).not.toHaveBeenCalled();
  expect(mockSignOut).not.toHaveBeenCalled();
});

test('a deletion marker prevents any profile read or migration', async () => {
  mockGet.mockResolvedValueOnce({ exists: () => true });
  expect(await checkRestoredAccount('alice')).toBe('deleting');
  expect(mockGet).toHaveBeenCalledTimes(1);
  expect(mockUpdate).not.toHaveBeenCalled();
});

test('restored profiles and language changes both remove legacy identity fields', async () => {
  mockGet.mockResolvedValueOnce({ exists: () => false })
    .mockResolvedValueOnce({ data: () => ({ email: 'old@example.test', photoUrl: null }) });
  expect(await checkRestoredAccount('alice')).toBe('active');
  const cleanup = { email: 'delete', photoUrl: 'delete' };
  expect(mockUpdate).toHaveBeenCalledWith('profiles/alice', cleanup);
  await saveProfileLocaleRemote('alice', 'fr-FR');
  expect(mockUpdate).toHaveBeenLastCalledWith('profiles/alice', { ...cleanup, locale: 'fr-FR', updatedAt: 'timestamp' });
});

test('an old session cannot write during account restoration or sign out the next user', async () => {
  mockReload.mockImplementationOnce(async () => {
    mockAuth.currentUser = { uid: 'bob', isAnonymous: true };
    throw { code: 'auth/user-disabled' };
  });
  await verifyFirebaseSession();
  expect(mockSignOut).not.toHaveBeenCalled();
  await expect(saveProfileLocaleRemote('alice', 'en-US')).rejects.toMatchObject({ code: 'unauthenticated' });
  expect(mockUpdate).not.toHaveBeenCalled();
});

test('an empty listener event keeps the last block list', async () => {
  const update = jest.fn();
  await subscribeBlockedUsers('alice', update, jest.fn());
  const receive = mockSnapshot.mock.calls[0]![1];
  receive(null);
  expect(update).not.toHaveBeenCalled();
  receive({ docs: [] });
  expect(update).toHaveBeenCalledWith([]);
});
