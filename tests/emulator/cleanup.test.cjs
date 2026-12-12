process.env.METADATA_SERVER_DETECTION = 'none';
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { cleanup, optionsFor } = require('../../scripts/cleanup-deleted-accounts.cjs');

const project = 'demo-magic-scorebook';
const local = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' };
const dryRun = optionsFor(['--project', project], local);
const apply = optionsFor(['--project', project, '--apply', '--confirm-project', project], local);
let app, db;
const absent = () => Promise.reject(Object.assign(new Error('missing'), { code: 'auth/user-not-found' }));
const auth = {
  app: { options: { projectId: project } },
  getUser: jest.fn((uid) => uid === 'active' ? Promise.resolve({ uid }) : absent()),
};

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!/^127[.]0[.]0[.]1:[0-9]+$/.test(host ?? '')) throw new Error('Local Firestore emulator required');
  app = initializeApp({ projectId: project }, 'test-cleanup');
  db = getFirestore(app);
});

beforeEach(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const response = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  if (!response.ok) throw new Error('Cannot reset local fixture');
});

afterAll(async () => { if (app) await deleteApp(app); });

test('writes require exact project confirmation and mixed emulator hosts are refused', async () => {
  expect(dryRun.apply).toBe(false);
  expect(() => optionsFor(['--project', project, '--apply'], local)).toThrow('CONFIRMATION');
  expect(() => optionsFor(['--project', project, '--apply', '--confirm-project', 'demo-other'], local)).toThrow('CONFIRMATION');
  expect(() => optionsFor(['--project', project], { ...local, FIREBASE_AUTH_EMULATOR_HOST: undefined })).toThrow('EMULATORS');
  await expect(cleanup(db, auth, { ...apply, project: 'demo-other' })).rejects.toThrow('PROJECT_MISMATCH');
});

test('dry run, guarded transactions, legacy anonymous seats, historic references and safe rerun', async () => {
  const marker = { deletedAt: new Date(1234000) };
  const id = 'round-erased';
  const source = id + ':card';
  const player = { commanderTax: { [source]: 2 }, life: 37 };
  const game = {
    organizerId: 'noa', memberIds: ['noa', 'erased', 'active'], ratingCount: 2, ratingSum: 7,
    tracker: {
      players: { [id]: player, 'round-noa': { commanderDamage: { [source]: 6 } } },
      markers: { initiative: id, cityBlessing: [id] },
      history: [{ participantId: id, sourceId: source, previousOwnerId: id, nextOwnerId: 'round-noa' }],
    },
    result: { type: 'winner', winnerParticipantId: id },
  };
  const rows = {
    'deletedAccounts/active': marker, 'deletedAccounts/hasProfile': marker, 'deletedAccounts/erased': marker,
    'profiles/hasProfile': { uid: 'hasProfile' },
    'games/round': game,
    ['games/round/participants/' + id]: { id, userId: null, seat: 1, displayName: '', anonymizedAt: marker.deletedAt },
    'games/round/participants/round-active': { userId: 'active', seat: 2 },
    'games/removed': { organizerId: 'noa', memberIds: ['noa'], tracker: { history: [{ participantId: 'removed-erased' }] } },
    'games/other/ratings/erased': { uid: 'erased' },
    'games/round/ratings/noa': { uid: 'noa' },
    'games/round/revisions/2': { correctedByUid: 'erased', fields: ['duration'] },
    'users/noa/notifications/n1': { actorUid: 'erased' },
    'users/noa/blocked/erased': { uid: 'erased', displayName: 'Removed' },
    'users/erased/blocked/noa': { uid: 'noa' },
    'users/noa/blocked/active': { uid: 'active' },
    'users/noa/blocked/hasProfile': { uid: 'hasProfile' },
    'users/noa/blocked/unmarked': { uid: 'unmarked' },
    'handles/reassigned': { uid: 'noa' },
  };
  const batch = db.batch();
  for (const [path, data] of Object.entries(rows)) batch.set(db.doc(path), data);
  await batch.commit();
  const read = async (path) => (await db.doc(path).get()).data();
  const planned = await cleanup(db, auth, dryRun);
  expect(planned).toEqual({ eligible: 1, retained: 2, games: 2, seats: 1, documents: 5, manual: 0 });
  expect(await read('games/round')).toEqual(game);
  expect(await read('games/other/ratings/erased')).toBeDefined();
  expect(await cleanup(db, auth, apply)).toEqual(planned);
  const updated = await read('games/round');
  const replacement = updated.result.winnerParticipantId;
  expect(replacement).toMatch(/^round-anonymous-/);
  expect(JSON.stringify(updated)).not.toContain('erased');
  expect(updated.memberIds).toEqual(['noa', 'active']);
  expect(updated.ratingSum).toBe(7);
  expect(updated.privacyRevision).toBe(1);
  expect(updated.tracker.history[0].sourceId).toBe(replacement + ':card');
  expect(updated.tracker.players[replacement].commanderTax[replacement + ':card']).toBe(2);
  expect(updated.tracker.players['round-noa'].commanderDamage[replacement + ':card']).toBe(6);
  expect(await read('games/round/participants/' + replacement)).toMatchObject({ id: replacement, userId: null, displayName: '', seat: 1 });
  expect(await read('games/round/revisions/2')).toEqual({ correctedByUid: null, fields: ['duration'] });
  for (const path of ['games/round/participants/' + id, 'games/other/ratings/erased', 'users/noa/notifications/n1', 'users/noa/blocked/erased', 'users/erased/blocked/noa']) {
    expect(await read(path)).toBeUndefined();
  }
  for (const path of ['games/round/ratings/noa', 'users/noa/blocked/active', 'users/noa/blocked/hasProfile', 'users/noa/blocked/unmarked', 'handles/reassigned']) {
    expect(await read(path)).toEqual(rows[path]);
  }
  expect(await cleanup(db, auth, apply)).toMatchObject({ games: 0, seats: 0, documents: 0, manual: 0 });
}, 20000);

test('an unavailable Auth service never authorizes cleanup', async () => {
  await db.doc('deletedAccounts/unreachable').set({ deletedAt: new Date(1234000) });
  await expect(cleanup(db, { ...auth, getUser: async () => { throw new Error('unavailable'); } }, apply))
    .rejects.toThrow('unavailable');
});

test('a record restored after planning blocks the corresponding transaction', async () => {
  const marker = { deletedAt: new Date(1234000) };
  await db.doc('deletedAccounts/resumed').set(marker);
  await db.doc('users/noa/notifications/resumed').set({ actorUid: 'resumed' });
  let seen = false;
  const reactivated = { ...auth, getUser: async (uid) => {
    if (uid !== 'resumed') return auth.getUser(uid);
    if (seen) return { uid };
    seen = true;
    return absent();
  } };
  expect(await cleanup(db, reactivated, apply)).toMatchObject({ documents: 0, manual: 1 });
  expect((await db.doc('users/noa/notifications/resumed').get()).exists).toBe(true);
});
