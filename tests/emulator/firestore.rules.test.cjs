const { readFileSync } = require('node:fs');
require('firebase/compat/firestore');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing');
const {
  arrayRemove,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  endAt,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAt,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} = require('firebase/firestore');

// These scenarios mirror the batches written by src/services/firebase/client.ts: on the
// Spark plan the rules are the only server-side guarantee, so each one also checks the
// matching abuse is refused.
const projectId = 'demo-magic-scorebook';
let environment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => environment.cleanup());
beforeEach(async () => environment.clearFirestore());

const db = (uid) => environment.authenticatedContext(uid).firestore();

async function seed(writes) {
  await environment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    for (const [path, data] of Object.entries(writes)) await setDoc(doc(firestore, path), data);
  });
}

function profile(uid, handle) {
  return { uid, handle, displayName: uid, locale: 'fr', updatedAt: Timestamp.now() };
}

async function seedAccounts(...uids) {
  const writes = {};
  for (const uid of uids) {
    writes[`profiles/${uid}`] = profile(uid, `${uid}_h`);
    writes[`handles/${uid}_h`] = { uid, claimedAt: Timestamp.now() };
  }
  await seed(writes);
}

async function seedFriends(left, right) {
  await seed({
    [`friendRequests/${left}_${right}`]: { fromUid: left, toUid: right, status: 'accepted', createdAt: Timestamp.now(), updatedAt: Timestamp.now() },
    [`users/${left}/friends/${right}`]: { uid: right, since: Timestamp.now() },
    [`users/${right}/friends/${left}`]: { uid: left, since: Timestamp.now() },
  });
}

function claimBatch(firestore, uid, handle, previousHandle, locale = 'fr') {
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'handles', handle), { uid, claimedAt: serverTimestamp() });
  batch.set(doc(firestore, 'profiles', uid), { uid, handle, displayName: 'Noa', locale, updatedAt: serverTimestamp() });
  if (previousHandle) batch.delete(doc(firestore, 'handles', previousHandle));
  return batch;
}

describe('profiles and handles', () => {
  test('a new account reserves its handle together with its profile', async () => {
    await assertSucceeds(claimBatch(db('noa'), 'noa', 'noa_release').commit());
    await assertSucceeds(getDoc(doc(db('lea'), 'profiles', 'noa')));
  });

  test('a profile accepts the ten language variants and the 1.0.2 values, nothing else', async () => {
    const accepted = ['fr', 'en', 'fr-FR', 'en-US', 'en-GB', 'de-DE', 'de-CH', 'it-IT', 'es-ES', 'es-419', 'pt-PT', 'pt-BR'];
    for (const [index, locale] of accepted.entries()) {
      await assertSucceeds(claimBatch(db(`ok${index}`), `ok${index}`, `ok${index}_h`, undefined, locale).commit());
    }
    for (const [index, locale] of ['xx', 'de', ''].entries()) {
      await assertFails(claimBatch(db(`ko${index}`), `ko${index}`, `ko${index}_h`, undefined, locale).commit());
    }
  });

  test('a 1.0.2 language can be replaced by a variant', async () => {
    await seedAccounts('noa');
    await assertSucceeds(updateDoc(doc(db('noa'), 'profiles', 'noa'), { locale: 'pt-BR', updatedAt: serverTimestamp() }));
  });

  test('a taken handle cannot be claimed', async () => {
    await seedAccounts('lea');
    await assertFails(claimBatch(db('noa'), 'noa', 'lea_h').commit());
  });

  test('a profile needs its own handle reservation, and a handle needs its profile', async () => {
    const firestore = db('noa');
    await assertFails(setDoc(doc(firestore, 'profiles', 'noa'), { uid: 'noa', handle: 'noa_release', displayName: 'Noa', locale: 'fr', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(firestore, 'handles', 'noa_release'), { uid: 'noa', claimedAt: serverTimestamp() }));
  });

  test('renaming releases the previous handle in the same batch', async () => {
    await seedAccounts('noa');
    await assertFails(claimBatch(db('noa'), 'noa', 'noa_two').commit());
    await assertSucceeds(claimBatch(db('noa'), 'noa', 'noa_two', 'noa_h').commit());
  });

  test('public profiles never store an email', async () => {
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'handles', 'noa_release'), { uid: 'noa', claimedAt: serverTimestamp() });
    batch.set(doc(firestore, 'profiles', 'noa'), { uid: 'noa', handle: 'noa_release', displayName: 'Noa', locale: 'fr', updatedAt: serverTimestamp(), email: 'noa@example.test' });
    await assertFails(batch.commit());
  });

  test('only its owner can read an old profile carrying identity fields', async () => {
    await seed({ 'profiles/noa': { ...profile('noa', 'noa_h'), email: 'noa@example.test', photoUrl: null } });
    await assertFails(getDoc(doc(db('lea'), 'profiles/noa')));
    await assertSucceeds(getDoc(doc(db('noa'), 'profiles/noa')));
  });

  test('an old profile can be cleaned while updating the language', async () => {
    await seedAccounts('noa');
    await seed({ 'profiles/noa': { ...profile('noa', 'noa_h'), email: 'noa@example.test', photoUrl: null } });
    const ref = doc(db('noa'), 'profiles/noa');
    await assertFails(updateDoc(ref, { locale: 'fr-FR' }));
    await assertSucceeds(updateDoc(ref, { locale: 'fr-FR', email: deleteField(), photoUrl: deleteField(), updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(db('lea'), 'profiles/noa')));
  });

  test('a handle is released only together with its profile', async () => {
    await seedAccounts('noa');
    await assertFails(deleteDoc(doc(db('noa'), 'handles', 'noa_h')));
  });

  test('handles cannot be listed or taken over', async () => {
    await seedAccounts('lea');
    await assertFails(getDocs(collection(db('noa'), 'handles')));
    await assertFails(setDoc(doc(db('noa'), 'handles', 'lea_h'), { uid: 'noa', claimedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(db('noa'), 'handles', 'lea_h')));
  });
});

function friendRequestBatch(firestore, fromUid, toUid) {
  const requestId = `${fromUid}_${toUid}`;
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'friendRequests', requestId), { fromUid, toUid, status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  batch.set(doc(firestore, 'users', toUid, 'notifications', `friendRequest_${requestId}`), {
    kind: 'friendRequest', actorUid: fromUid, targetId: requestId, createdAt: serverTimestamp(), readAt: null,
  });
  return batch;
}

function acceptBatch(firestore, fromUid, toUid) {
  const batch = writeBatch(firestore);
  batch.update(doc(firestore, 'friendRequests', `${fromUid}_${toUid}`), { status: 'accepted', updatedAt: serverTimestamp() });
  batch.set(doc(firestore, 'users', toUid, 'friends', fromUid), { uid: fromUid, since: serverTimestamp() });
  batch.set(doc(firestore, 'users', fromUid, 'friends', toUid), { uid: toUid, since: serverTimestamp() });
  return batch;
}

describe('friends', () => {
  test('a request and its notice are sent together, then accepted on both accounts', async () => {
    await seedAccounts('noa', 'lea');
    await assertSucceeds(friendRequestBatch(db('noa'), 'noa', 'lea').commit());
    await assertSucceeds(getDocs(query(collection(db('lea'), 'friendRequests'), where('toUid', '==', 'lea'), where('status', '==', 'pending'))));
    await assertFails(acceptBatch(db('noa'), 'noa', 'lea').commit());
    await assertSucceeds(acceptBatch(db('lea'), 'noa', 'lea').commit());
    await assertSucceeds(getDoc(doc(db('noa'), 'users', 'noa', 'friends', 'lea')));
  });

  test('requests cannot target oneself, an unknown player, or be forged', async () => {
    await seedAccounts('noa', 'lea');
    await assertFails(friendRequestBatch(db('noa'), 'noa', 'noa').commit());
    await assertFails(friendRequestBatch(db('noa'), 'noa', 'ghost').commit());
    await assertFails(friendRequestBatch(db('mallory'), 'noa', 'lea').commit());
  });

  test('nobody writes a free-form notice or a friendship without an accepted request', async () => {
    await seedAccounts('noa', 'lea');
    await assertFails(setDoc(doc(db('noa'), 'users', 'lea', 'notifications', 'spam'), {
      kind: 'friendRequest', actorUid: 'noa', targetId: 'noa_lea', createdAt: serverTimestamp(), readAt: null,
    }));
    await assertFails(setDoc(doc(db('noa'), 'users', 'lea', 'friends', 'noa'), { uid: 'noa', since: serverTimestamp() }));
    await assertFails(setDoc(doc(db('noa'), 'users', 'noa', 'friends', 'lea'), { uid: 'lea', since: serverTimestamp() }));
  });

  test('a refused request cannot be sent again before 30 days, nor deleted by its sender', async () => {
    await seedAccounts('noa', 'lea');
    await seed({ 'friendRequests/noa_lea': { fromUid: 'noa', toUid: 'lea', status: 'declined', createdAt: Timestamp.now(), updatedAt: Timestamp.now() } });
    const firestore = db('noa');
    await assertFails(updateDoc(doc(firestore, 'friendRequests', 'noa_lea'), { status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(firestore, 'friendRequests', 'noa_lea')));
    const old = Timestamp.fromMillis(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await seed({ 'friendRequests/noa_lea': { fromUid: 'noa', toUid: 'lea', status: 'declined', createdAt: old, updatedAt: old } });
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'friendRequests', 'noa_lea'), { status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    batch.set(doc(firestore, 'users', 'lea', 'notifications', 'friendRequest_noa_lea'), {
      kind: 'friendRequest', actorUid: 'noa', targetId: 'noa_lea', createdAt: serverTimestamp(), readAt: null,
    });
    await assertSucceeds(batch.commit());
  });

  test('deleting the profile does not skip the 30-day wait after a refusal', async () => {
    await seedAccounts('noa', 'lea');
    await seed({ 'friendRequests/noa_lea': { fromUid: 'noa', toUid: 'lea', status: 'declined', createdAt: Timestamp.now(), updatedAt: Timestamp.now() } });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'profiles', 'noa'));
    batch.delete(doc(firestore, 'handles', 'noa_h'));
    await assertSucceeds(batch.commit());
    await assertFails(deleteDoc(doc(firestore, 'friendRequests', 'noa_lea')));
  });

  test('a marked account removes its refusals but never sends a request again', async () => {
    await seedAccounts('noa', 'lea');
    await seed({ 'friendRequests/noa_lea': { fromUid: 'noa', toUid: 'lea', status: 'declined', createdAt: Timestamp.now(), updatedAt: Timestamp.now() } });
    const firestore = db('noa');
    await assertSucceeds(deleteProfileBatch(firestore, 'noa').commit());
    await assertSucceeds(deleteDoc(doc(firestore, 'friendRequests', 'noa_lea')));
    await assertFails(friendRequestBatch(firestore, 'noa', 'lea').commit());
  });

  test('nobody can probe the requests between two other players', async () => {
    await seedAccounts('noa', 'lea', 'mia');
    await seed({ 'friendRequests/lea_mia': { fromUid: 'lea', toUid: 'mia', status: 'pending', createdAt: Timestamp.now(), updatedAt: Timestamp.now() } });
    await assertFails(getDoc(doc(db('noa'), 'friendRequests', 'lea_mia')));
    await assertFails(getDoc(doc(db('noa'), 'friendRequests', 'mia_lea')));
    await assertSucceeds(getDoc(doc(db('noa'), 'friendRequests', 'noa_lea')));
    await assertSucceeds(getDoc(doc(db('noa'), 'friendRequests', 'lea_noa')));
    await assertSucceeds(getDoc(doc(db('lea'), 'friendRequests', 'lea_mia')));
  });

  test('friends cannot ask each other again, and either can end the friendship', async () => {
    await seedAccounts('noa', 'lea');
    await seedFriends('noa', 'lea');
    await assertFails(friendRequestBatch(db('lea'), 'lea', 'noa').commit());
    const firestore = db('lea');
    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'users', 'lea', 'friends', 'noa'));
    batch.delete(doc(firestore, 'users', 'noa', 'friends', 'lea'));
    batch.delete(doc(firestore, 'friendRequests', 'noa_lea'));
    await assertSucceeds(batch.commit());
    await assertFails(deleteDoc(doc(db('mallory'), 'users', 'lea', 'friends', 'noa')));
  });
});

const organizerSeat = (gameId, uid) => ({ id: `${gameId}-${uid}`, kind: 'account', userId: uid, response: 'organizer', displayName: uid, seat: 0, commanders: [] });
const inviteSeat = (gameId, uid, seatNumber = 1) => ({ id: `${gameId}-${uid}`, kind: 'account', userId: uid, response: 'pending', displayName: uid, seat: seatNumber, commanders: [] });
const guestSeat = (gameId, index, seatNumber) => ({ id: `${gameId}-guest-${index}`, kind: 'guest', userId: null, response: 'organizer', displayName: `Guest ${index}`, seat: seatNumber, commanders: [] });

function createGameBatch(firestore, gameId, organizer, invitees, guests = 0, status = 'live') {
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'games', gameId), {
    organizerId: organizer, memberIds: [organizer, ...invitees], status, revision: 1, result: null,
    createdAt: serverTimestamp(),
    format: 'commander', ratingCount: 0, ratingSum: 0, updatedAt: Date.now(),
  });
  batch.set(doc(firestore, 'games', gameId, 'participants', `${gameId}-${organizer}`), organizerSeat(gameId, organizer));
  invitees.forEach((uid, index) => {
    batch.set(doc(firestore, 'games', gameId, 'participants', `${gameId}-${uid}`), inviteSeat(gameId, uid, index + 1));
    batch.set(doc(firestore, 'users', uid, 'notifications', `gameInvite_${gameId}`), {
      kind: 'gameInvite', actorUid: organizer, targetId: gameId, createdAt: serverTimestamp(), readAt: null,
    });
  });
  for (let index = 0; index < guests; index += 1) {
    batch.set(doc(firestore, 'games', gameId, 'participants', `${gameId}-guest-${index}`), guestSeat(gameId, index, invitees.length + index + 1));
  }
  return batch;
}

async function seedCompletedGame({ accepted = ['lea'], pending = [] } = {}) {
  const writes = {
    'games/g1': {
      organizerId: 'noa', memberIds: ['noa', ...accepted, ...pending], status: 'completed', revision: 1,
      result: { type: 'winner', winnerParticipantId: 'g1-noa' }, format: 'commander', ratingCount: 0, ratingSum: 0, updatedAt: 1,
    },
    'games/g1/participants/g1-noa': organizerSeat('g1', 'noa'),
  };
  accepted.forEach((uid, index) => { writes[`games/g1/participants/g1-${uid}`] = { ...inviteSeat('g1', uid, index + 1), response: 'accepted' }; });
  pending.forEach((uid, index) => { writes[`games/g1/participants/g1-${uid}`] = inviteSeat('g1', uid, accepted.length + index + 1); });
  await seed(writes);
}

describe('private blocks', () => {
  function block(firestore, uid, other) {
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, `users/${uid}/blocked/${other}`), { uid: other, displayName: other, createdAt: serverTimestamp() });
    batch.delete(doc(firestore, `users/${uid}/friends/${other}`));
    batch.delete(doc(firestore, `users/${other}/friends/${uid}`));
    return batch.commit();
  }

  test('only the owner manages a private block, never themselves', async () => {
    await seedAccounts('noa', 'lea');
    const owner = db('noa');
    const entry = 'users/noa/blocked/lea';
    await assertFails(block(owner, 'noa', 'noa'));
    await assertFails(block(db('lea'), 'noa', 'lea'));
    await assertFails(setDoc(doc(owner, entry), { uid: 'lea', displayName: '', createdAt: serverTimestamp() }));
    await assertSucceeds(block(owner, 'noa', 'lea'));
    await assertSucceeds(getDocs(collection(owner, 'users/noa/blocked')));
    await assertFails(getDoc(doc(db('lea'), entry)));
    await assertFails(deleteDoc(doc(db('lea'), entry)));
    await assertFails(updateDoc(doc(owner, entry), { displayName: 'Other' }));
    await assertFails(friendRequestBatch(db('lea'), 'lea', 'noa').commit());
    await assertFails(friendRequestBatch(owner, 'noa', 'lea').commit());
    await assertSucceeds(deleteDoc(doc(owner, entry)));
    await assertSucceeds(friendRequestBatch(db('lea'), 'lea', 'noa').commit());
  });

  test('blocking revokes both mirrors and stops new invitations in both directions', async () => {
    await seedAccounts('noa', 'lea');
    await seedFriends('noa', 'lea');
    const owner = db('noa');
    await assertFails(setDoc(doc(owner, 'users/noa/blocked/lea'), { uid: 'lea', displayName: 'Lea', createdAt: serverTimestamp() }));
    await assertSucceeds(block(owner, 'noa', 'lea'));
    await assertFails(createGameBatch(owner, 'g1', 'noa', ['lea']).commit());
    await assertFails(createGameBatch(db('lea'), 'g2', 'lea', ['noa']).commit());
    await assertFails(setDoc(doc(db('lea'), 'users/lea/friends/noa'), { uid: 'noa', since: serverTimestamp() }));
  });

  test('already pending contacts may be refused but cannot be accepted while blocked', async () => {
    await seedAccounts('noa', 'lea');
    await seedCompletedGame({ accepted: [], pending: ['lea'] });
    await assertSucceeds(friendRequestBatch(db('noa'), 'noa', 'lea').commit());
    const recipient = db('lea');
    await assertSucceeds(block(recipient, 'lea', 'noa'));
    await assertFails(acceptBatch(recipient, 'noa', 'lea').commit());
    await assertFails(updateDoc(doc(recipient, 'games/g1/participants/g1-lea'), { response: 'accepted', respondedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(recipient, 'friendRequests/noa_lea'), { status: 'declined', updatedAt: serverTimestamp() }));
  });
});

describe('games', () => {
  test('a retry can check for a single visible creation without exposing other tables', async () => {
    await seedAccounts('noa', 'lea');
    const lookup = (uid) => getDocs(query(collection(db(uid), 'games'),
      where('memberIds', 'array-contains', uid), orderBy(documentId()), startAt('retry'), endAt('retry')));
    expect((await assertSucceeds(lookup('noa'))).empty).toBe(true);
    await assertSucceeds(createGameBatch(db('noa'), 'retry', 'noa', [], 1).commit());
    expect((await assertSucceeds(lookup('noa'))).size).toBe(1);
    expect((await assertSucceeds(lookup('lea'))).empty).toBe(true);
    await assertFails(createGameBatch(db('noa'), 'retry', 'noa', [], 1).commit());
    await assertSucceeds(updateDoc(doc(db('noa'), 'games/retry'), {
      status: 'completed', result: { type: 'draw', winnerParticipantId: null }, updatedAt: Date.now(),
    }));
  });

  test('replaying a creation cannot overwrite an existing live table', async () => {
    await seedAccounts('noa');
    const owner = db('noa');
    await assertSucceeds(createGameBatch(owner, 'retry', 'noa', [], 1).commit());
    await assertFails(createGameBatch(owner, 'retry', 'noa', [], 1).commit());
  });

  test('an organizer creates a game with an invited friend and a guest', async () => {
    await seedAccounts('noa', 'lea');
    await seedFriends('noa', 'lea');
    await assertSucceeds(createGameBatch(db('noa'), 'g1', 'noa', ['lea'], 1).commit());
    await assertSucceeds(getDoc(doc(db('lea'), 'games', 'g1')));
    await assertFails(getDoc(doc(db('mallory'), 'games', 'g1')));
  });

  test('a full table of seven invited friends fits in one batch', async () => {
    const friends = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'];
    await seedAccounts('noa', ...friends);
    for (const friend of friends) await seedFriends('noa', friend);
    await assertSucceeds(createGameBatch(db('noa'), 'g8', 'noa', friends).commit());
  });

  test('a full live table, as the app writes it, fits within the rules budget', async () => {
    const friends = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'];
    await seedAccounts('noa', ...friends);
    for (const friend of friends) await seedFriends('noa', friend);
    const firestore = db('noa');
    const batch = createGameBatch(firestore, 'g8', 'noa', friends);
    const ids = ['noa', ...friends].map((uid) => `g8-${uid}`);
    const player = { life: 40, counters: { poison: 0, energy: 0, experience: 0 }, commanderTax: {}, commanderDamage: {} };
    batch.update(doc(firestore, 'games', 'g8'), {
      customFormatName: null, playedAt: Date.now(), startedAt: Date.now(), activeSegmentStartedAt: Date.now(), endedAt: null, accumulatedDurationMs: 0,
      tracker: { version: 1, startingLife: 40, players: Object.fromEntries(ids.map((id) => [id, player])), markers: { monarch: null, initiative: null, cityBlessing: [], dayNight: null }, history: [] },
    });
    batch.update(doc(firestore, 'games', 'g8', 'participants', 'g8-noa'), { commanders: [
      { id: 'c1', name: 'Atraxa', oracleName: 'Atraxa, Praetors\' Voice', frenchName: 'Atraxa', imageUri: 'https://cards.scryfall.io/small/a.jpg' },
      { id: 'c2', name: 'Thrasios', imageUri: null },
    ] });
    await assertSucceeds(batch.commit());
  });

  test('a player who declined or detached is never brought back into a game', async () => {
    await seedCompletedGame({ accepted: ['lea'], pending: ['mia'] });
    await seed({
      'games/g1/participants/g1-mia': { ...inviteSeat('g1', 'mia', 2), response: 'declined' },
      'games/g1/participants/g1-lea': { ...inviteSeat('g1', 'lea', 1), response: 'detached' },
    });
    await seed({ 'games/g1': { organizerId: 'noa', memberIds: ['noa'], status: 'completed', revision: 1, result: null, format: 'commander', ratingCount: 0, ratingSum: 0, updatedAt: 1 } });
    await assertFails(updateDoc(doc(db('noa'), 'games', 'g1'), { memberIds: ['noa', 'mia'] }));
    await assertFails(updateDoc(doc(db('noa'), 'games', 'g1'), { memberIds: ['noa', 'lea'] }));
  });

  test('a friend removed from a game can be invited again', async () => {
    await seedAccounts('noa', 'mia');
    await seedFriends('noa', 'mia');
    await seedCompletedGame({ accepted: [] });
    await seed({ 'users/mia/notifications/gameInvite_g1': { kind: 'gameInvite', actorUid: 'noa', targetId: 'g1', createdAt: Timestamp.now(), readAt: Timestamp.now() } });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { memberIds: ['noa', 'mia'], revision: 2, updatedAt: Date.now() });
    batch.set(doc(firestore, 'games/g1/revisions/2'), { revision: 2, correctedAt: serverTimestamp(), correctedByUid: 'noa', fields: ['participants'] });
    batch.set(doc(firestore, 'games', 'g1', 'participants', 'g1-mia'), inviteSeat('g1', 'mia'));
    batch.set(doc(firestore, 'users', 'mia', 'notifications', 'gameInvite_g1'), {
      kind: 'gameInvite', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
    });
    await assertSucceeds(batch.commit());
  });

  test('seats only carry well-formed commanders', async () => {
    await seedCompletedGame();
    const seat = doc(db('noa'), 'games', 'g1', 'participants', 'g1-noa');
    await assertFails(updateDoc(seat, { commanders: [{ id: 'c1', name: 'Atraxa', imageUri: 'http://example.test/a.jpg' }] }));
    await assertFails(updateDoc(seat, { commanders: [{ id: 'c1', name: 'A', imageUri: null }, { id: 'c2', name: 'B', imageUri: null }, { id: 'c3', name: 'C', imageUri: null }] }));
    await assertFails(updateDoc(seat, { commanders: [{ id: 'c1', name: 'Atraxa', imageUri: null, notes: 'x' }] }));
    await assertSucceeds(updateDoc(seat, { commanders: [{ id: 'c1', name: 'Atraxa', imageUri: 'https://cards.scryfall.io/small/a.jpg' }] }));
  });

  test('only card images from the Scryfall CDN are accepted', async () => {
    await seedCompletedGame();
    const seat = doc(db('noa'), 'games/g1/participants/g1-noa');
    const save = (imageUri) => updateDoc(seat, { commanders: [{ id: 'c1', name: 'Atraxa', imageUri }] });
    await assertSucceeds(save('https://cards.scryfall.io/small/front/b/e/123.jpg?1724589173'));
    for (const source of ['https://example.test/card.jpg', 'https://cards.scryfall.io.example.test/card.jpg', 'https://cards.scryfall.io@example.test/card.jpg']) {
      await assertFails(save(source));
    }
  });

  test('the 1.0.3 editor can save its localized deleted-player label without restoring a name', async () => {
    await seedCompletedGame({ accepted: [] });
    const owner = db('noa');
    const seat = doc(owner, 'games/g1/participants/g1-lea');
    await seed({
      [seat.path]: { id: seat.id, userId: null, kind: 'guest', displayName: '', response: 'detached', seat: 1, commanders: [], anonymizedAt: Timestamp.now() },
    });
    const edit = writeBatch(owner);
    edit.update(doc(owner, 'games/g1'), { revision: 2, lastCorrectionFields: ['duration'], accumulatedDurationMs: 120000 });
    edit.update(seat, { displayName: 'Joueur supprimé', seat: 1, commanders: [] });
    edit.set(doc(owner, 'games/g1/revisions/2'), { revision: 2, correctedAt: serverTimestamp(), correctedByUid: 'noa', fields: ['duration'] });
    await assertSucceeds(edit.commit());
    for (const label of ['Gelöschter Spieler', 'Deleted player', 'Jugador eliminado', 'Giocatore eliminato', 'Jogador excluído', 'Jogador eliminado', '']) {
      await assertSucceeds(updateDoc(seat, { displayName: label }));
    }
    await assertFails(updateDoc(seat, { displayName: 'Deleted player · Lea' }));
    await assertFails(updateDoc(seat, { userId: 'lea', displayName: 'Deleted player' }));
  });

  test('a repaired game accepts corrections without reinstating an identity', async () => {
    await seedCompletedGame({ accepted: [] });
    const firestore = db('noa');
    const game = doc(firestore, 'games/g1');
    const seat = doc(firestore, 'games/g1/participants/g1-anonymous-test');
    await seed({
      'games/g1': { ...(await getDoc(game)).data(), privacyRevision: 1 },
      [seat.path]: { id: seat.id, userId: null, kind: 'guest', displayName: '', response: 'detached', seat: 1, commanders: [], anonymizedAt: Timestamp.now() },
    });
    const edit = writeBatch(firestore);
    edit.update(game, { revision: 2, lastCorrectionFields: ['duration'], accumulatedDurationMs: 120000 });
    edit.update(seat, { seat: 1, commanders: [] });
    edit.set(doc(firestore, 'games/g1/revisions/2'), { revision: 2, correctedAt: serverTimestamp(), correctedByUid: 'noa', fields: ['duration'] });
    await assertSucceeds(edit.commit());
    await assertFails(updateDoc(seat, { displayName: 'Former name' }));
    await assertFails(deleteDoc(doc(firestore, 'games/g1/revisions/2')));
  });

  test('a stale counter, pause or finish cannot erase a completed result', async () => {
    await seedCompletedGame();
    const game = doc(db('noa'), 'games/g1');
    await assertFails(updateDoc(game, { status: 'live', result: null, revision: 1, tracker: { players: {} } }));
    await assertFails(updateDoc(game, { status: 'paused', result: null }));
    await assertFails(updateDoc(game, { tracker: { players: {} }, updatedAt: Date.now() }));
    await assertFails(updateDoc(game, { result: { type: 'draw', winnerParticipantId: null } }));
    await assertFails(updateDoc(game, { result: { type: 'draw', winnerParticipantId: null }, revision: 2 }));
    expect((await getDoc(game)).data().result.winnerParticipantId).toBe('g1-noa');
  });

  test('a result is a known type with an optional winner', async () => {
    await seedCompletedGame();
    await assertFails(updateDoc(doc(db('noa'), 'games', 'g1'), { result: { type: 'winner', winnerParticipantId: 'g1-noa', note: 'x'.repeat(1000) } }));
    await assertFails(updateDoc(doc(db('noa'), 'games', 'g1'), { result: { type: 'forfeit', winnerParticipantId: null } }));
    await assertFails(updateDoc(doc(db('lea'), 'games', 'g1'), { memberIds: ['noa'], updatedAt: { spam: 'x' } }));
  });

  test('strangers cannot be invited, pre-accepted or seated under another id', async () => {
    await seedAccounts('noa', 'mallory');
    await assertFails(createGameBatch(db('noa'), 'g1', 'noa', ['mallory']).commit());
    await seedFriends('noa', 'mallory');
    const firestore = db('noa');
    const accepted = writeBatch(firestore);
    accepted.set(doc(firestore, 'games', 'g2'), { organizerId: 'noa', memberIds: ['noa', 'mallory'], status: 'live', revision: 1, ratingCount: 0, ratingSum: 0 });
    accepted.set(doc(firestore, 'games', 'g2', 'participants', 'g2-mallory'), { ...inviteSeat('g2', 'mallory'), response: 'accepted' });
    await assertFails(accepted.commit());
    const wrongId = writeBatch(firestore);
    wrongId.set(doc(firestore, 'games', 'g3'), { organizerId: 'noa', memberIds: ['noa'], status: 'live', revision: 1, ratingCount: 0, ratingSum: 0 });
    wrongId.set(doc(firestore, 'games', 'g3', 'participants', 'seat-x'), { ...inviteSeat('g3', 'mallory'), id: 'seat-x' });
    await assertFails(wrongId.commit());
  });

  test('a game cannot start with a forged rating aggregate', async () => {
    const firestore = db('noa');
    await assertFails(setDoc(doc(firestore, 'games', 'g1'), { organizerId: 'noa', memberIds: ['noa'], status: 'completed', revision: 1, ratingCount: 3, ratingSum: 15 }));
  });

  test('the invitee accepts, or declines and leaves the game', async () => {
    await seedCompletedGame({ accepted: [], pending: ['lea', 'mia'] });
    await assertSucceeds(updateDoc(doc(db('lea'), 'games', 'g1', 'participants', 'g1-lea'), { response: 'accepted', respondedAt: serverTimestamp() }));
    const firestore = db('mia');
    const decline = writeBatch(firestore);
    decline.update(doc(firestore, 'games', 'g1', 'participants', 'g1-mia'), { response: 'declined', respondedAt: serverTimestamp() });
    decline.update(doc(firestore, 'games', 'g1'), { memberIds: arrayRemove('mia'), updatedAt: Date.now() });
    await assertSucceeds(decline.commit());
    await assertFails(updateDoc(doc(db('lea'), 'games', 'g1', 'participants', 'g1-noa'), { response: 'accepted', respondedAt: serverTimestamp() }));
  });

  test('players cannot add members or take over a game', async () => {
    await seedCompletedGame();
    await assertFails(updateDoc(doc(db('lea'), 'games', 'g1'), { memberIds: ['noa', 'lea', 'mallory'] }));
    await assertFails(updateDoc(doc(db('lea'), 'games', 'g1'), { organizerId: 'lea' }));
    await assertFails(updateDoc(doc(db('lea'), 'games', 'g1'), { result: null }));
  });

  test('a correction writes its revision and notifies accepted players', async () => {
    await seedCompletedGame({ accepted: ['lea'] });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { revision: 2, result: { type: 'draw', winnerParticipantId: null }, lastCorrectionFields: ['result'] });
    batch.set(doc(firestore, 'games', 'g1', 'revisions', '2'), { revision: 2, correctedAt: serverTimestamp(), correctedByUid: 'noa', fields: ['result'] });
    batch.set(doc(firestore, 'users', 'lea', 'notifications', 'gameUpdated_g1_2'), {
      kind: 'gameUpdated', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
    });
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDocs(collection(db('lea'), 'games', 'g1', 'revisions')));
  });

  test('correction notices need a real revision bump and a member recipient', async () => {
    await seedCompletedGame({ accepted: ['lea'] });
    const firestore = db('noa');
    await assertFails(setDoc(doc(firestore, 'users', 'lea', 'notifications', 'gameUpdated_g1_1'), {
      kind: 'gameUpdated', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
    }));
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { revision: 2 });
    batch.set(doc(firestore, 'users', 'mallory', 'notifications', 'gameUpdated_g1_2'), {
      kind: 'gameUpdated', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
    });
    await assertFails(batch.commit());
  });

  test('correction notices only reach accepted players', async () => {
    await seedCompletedGame({ accepted: ['lea'], pending: ['mia'] });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { revision: 2 });
    batch.set(doc(firestore, 'users', 'mia', 'notifications', 'gameUpdated_g1_2'), {
      kind: 'gameUpdated', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
    });
    await assertFails(batch.commit());
  });

  test('a correction notifies a full table of seven accepted players in one batch', async () => {
    const friends = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'];
    await seedCompletedGame({ accepted: friends });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { revision: 2, result: { type: 'draw', winnerParticipantId: null }, lastCorrectionFields: ['result'] });
    batch.set(doc(firestore, 'games', 'g1', 'revisions', '2'), { revision: 2, correctedAt: serverTimestamp(), correctedByUid: 'noa', fields: ['result'] });
    for (const uid of friends) {
      batch.set(doc(firestore, 'users', uid, 'notifications', 'gameUpdated_g1_2'), {
        kind: 'gameUpdated', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
      });
    }
    await assertSucceeds(batch.commit());
  });

  test('strangers are never added to memberIds', async () => {
    await seedAccounts('noa', 'stranger');
    const firestore = db('noa');
    const created = createGameBatch(firestore, 'g1', 'noa', []);
    created.update(doc(firestore, 'games', 'g1'), { memberIds: ['noa', 'stranger'] });
    await assertFails(created.commit());
    await assertFails(setDoc(doc(firestore, 'games', 'g2'), { organizerId: 'noa', memberIds: ['noa', 'stranger'], status: 'live', revision: 1, ratingCount: 0, ratingSum: 0 }));
    await assertSucceeds(createGameBatch(firestore, 'g3', 'noa', []).commit());
    await assertFails(updateDoc(doc(firestore, 'games', 'g3'), { memberIds: ['noa', 'stranger'] }));
  });

  test('an organizer still invites a friend into an existing game and drops a seat', async () => {
    await seedAccounts('noa', 'lea');
    await seedFriends('noa', 'lea');
    const firestore = db('noa');
    await assertSucceeds(createGameBatch(firestore, 'g1', 'noa', []).commit());
    const invite = writeBatch(firestore);
    invite.update(doc(firestore, 'games', 'g1'), { memberIds: ['noa', 'lea'], updatedAt: Date.now() });
    invite.set(doc(firestore, 'games', 'g1', 'participants', 'g1-lea'), inviteSeat('g1', 'lea', 1));
    invite.set(doc(firestore, 'users', 'lea', 'notifications', 'gameInvite_g1'), {
      kind: 'gameInvite', actorUid: 'noa', targetId: 'g1', createdAt: serverTimestamp(), readAt: null,
    });
    await assertSucceeds(invite.commit());
    const drop = writeBatch(firestore);
    drop.update(doc(firestore, 'games', 'g1'), { memberIds: ['noa'], updatedAt: Date.now() });
    drop.delete(doc(firestore, 'games', 'g1', 'participants', 'g1-lea'));
    await assertSucceeds(drop.commit());
  });

  test('a game record only carries its own fields', async () => {
    await seedAccounts('noa');
    const firestore = db('noa');
    const junk = createGameBatch(firestore, 'g1', 'noa', []);
    junk.update(doc(firestore, 'games', 'g1'), { junk: 'x'.repeat(1000) });
    await assertFails(junk.commit());
    await assertSucceeds(createGameBatch(firestore, 'g2', 'noa', []).commit());
    await assertFails(updateDoc(doc(firestore, 'games', 'g2'), { junk: true }));
    await assertFails(updateDoc(doc(firestore, 'games', 'g2'), { format: { not: 'a format' } }));
    await assertFails(updateDoc(doc(firestore, 'games', 'g2'), { status: 'hacked' }));
    await assertFails(updateDoc(doc(firestore, 'games', 'g2'), { tracker: 42 }));
    await assertFails(updateDoc(doc(firestore, 'games', 'g2'), { customFormatName: 'x'.repeat(41) }));
    await assertSucceeds(updateDoc(doc(firestore, 'games', 'g2'), {
      status: 'paused', startedAt: Date.now(), activeSegmentStartedAt: null, accumulatedDurationMs: 1200,
      tracker: { version: 1, startingLife: 40, players: {}, markers: {}, history: [] }, updatedAt: Date.now(),
    }));
  });

  test('live tracker updates leave the revision alone', async () => {
    await seedAccounts('noa');
    await assertSucceeds(createGameBatch(db('noa'), 'g1', 'noa', []).commit());
    await assertSucceeds(updateDoc(doc(db('noa'), 'games', 'g1'), { tracker: { players: {} }, updatedAt: Date.now() }));
    await assertFails(updateDoc(doc(db('noa'), 'games', 'g1'), { revision: 2 }));
  });
});

function ratingBatch(firestore, uid, score, ratingSum = score) {
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'games', 'g1', 'ratings', uid), { uid, score, createdAt: serverTimestamp() });
  batch.update(doc(firestore, 'games', 'g1'), { ratingCount: increment(1), ratingSum: increment(ratingSum), updatedAt: Date.now() });
  return batch;
}

// The first batch of an account deletion, as written by deleteFirebaseAccount().
function deleteProfileBatch(firestore, uid) {
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'deletedAccounts', uid), { deletedAt: serverTimestamp() });
  batch.delete(doc(firestore, 'profiles', uid));
  batch.delete(doc(firestore, 'handles', `${uid}_h`));
  return batch;
}

describe('ratings', () => {
  test('each confirmed player rates once and only the aggregate is shared', async () => {
    await seedCompletedGame({ accepted: ['lea'] });
    await assertSucceeds(ratingBatch(db('lea'), 'lea', 4).commit());
    await assertFails(ratingBatch(db('lea'), 'lea', 5).commit());
    await assertSucceeds(ratingBatch(db('noa'), 'noa', 2).commit());
    await assertSucceeds(getDoc(doc(db('lea'), 'games', 'g1', 'ratings', 'lea')));
    await assertFails(getDoc(doc(db('noa'), 'games', 'g1', 'ratings', 'lea')));
    await assertFails(getDocs(collection(db('noa'), 'games', 'g1', 'ratings')));
  });

  test('pending players and forged aggregates are refused', async () => {
    await seedCompletedGame({ accepted: [], pending: ['lea'] });
    await assertFails(ratingBatch(db('lea'), 'lea', 4).commit());
    await assertFails(ratingBatch(db('noa'), 'noa', 4, 40).commit());
    await assertFails(setDoc(doc(db('noa'), 'games', 'g1', 'ratings', 'noa'), { uid: 'noa', score: 4, createdAt: serverTimestamp() }));
  });
});

describe('account deletion', () => {
  test('deletion finds own contributions after a decline, a detachment or removal from the game', async () => {
    await seedCompletedGame({ accepted: [] });
    await seed({
      'games/g1/participants/g1-lea': { ...inviteSeat('g1', 'lea'), response: 'declined' },
      'games/g2/participants/g2-lea': { ...inviteSeat('g2', 'lea'), response: 'detached' },
      'games/g2': { organizerId: 'noa', memberIds: ['noa'], status: 'completed', revision: 1, ratingCount: 1, ratingSum: 3 },
      'games/g2/ratings/lea': { uid: 'lea', score: 3, createdAt: Timestamp.now() },
      'games/g3/ratings/lea': { uid: 'lea', score: 4, createdAt: Timestamp.now() },
      'games/g1/ratings/noa': { uid: 'noa', score: 2, createdAt: Timestamp.now() },
      'games/g1/revisions/2': { correctedByUid: 'lea', revision: 2, fields: ['participants'] },
    });
    const firestore = db('lea');
    const groups = [['participants', 'userId', 2], ['ratings', 'uid', 2], ['revisions', 'correctedByUid', 1]];
    const contributions = (group, field, uid) => getDocs(query(collectionGroup(firestore, group), where(field, '==', uid), limit(400)));
    for (const [group, field] of groups) await assertFails(contributions(group, field, 'lea'));
    await seed({ 'deletedAccounts/lea': { deletedAt: Timestamp.now() } });
    for (const [group, field, expected] of groups) {
      await assertFails(contributions(group, field, 'noa'));
      await assertFails(getDocs(collectionGroup(firestore, group)));
      const docs = await assertSucceeds(contributions(group, field, 'lea'));
      expect(docs.size).toBe(expected);
      const batch = writeBatch(firestore);
      for (const record of docs.docs) {
        if (group === 'ratings') batch.delete(record.ref);
        else if (group === 'revisions') batch.update(record.ref, { correctedByUid: null });
        else batch.update(record.ref, { userId: null, displayName: '', kind: 'guest', response: 'detached', anonymizedAt: serverTimestamp() });
      }
      await assertSucceeds(batch.commit());
      expect((await contributions(group, field, 'lea')).empty).toBe(true);
    }
    await assertFails(getDoc(doc(firestore, 'games/g1')));
    expect((await getDoc(doc(db('noa'), 'games/g1/participants/g1-lea'))).data().displayName).toBe('');
    expect((await getDoc(doc(db('noa'), 'games/g1/ratings/noa'))).data().score).toBe(2);
  });

  test('redaction works across many old games and forbids accidental name restoration', async () => {
    const uid = 'lea';
    const data = { 'deletedAccounts/lea': { deletedAt: Timestamp.now() } };
    for (let i = 0; i < 24; i++) {
      data[`games/g${i}/participants/g${i}-lea`] = { ...inviteSeat('g' + i, uid), response: 'detached' };
    }
    data['games/g1'] = { organizerId: 'noa', memberIds: ['noa'], status: 'completed', revision: 1 };
    await seed(data);
    const firestore = db(uid);
    const records = await getDocs(query(collectionGroup(firestore, 'participants'), where('userId', '==', uid)));
    const batch = writeBatch(firestore);
    for (const record of records.docs) {
      batch.update(record.ref, { userId: null, displayName: '', kind: 'guest', response: 'detached', anonymizedAt: serverTimestamp() });
    }
    expect(records.size).toBe(24);
    await assertSucceeds(batch.commit());
    await assertFails(updateDoc(doc(db('noa'), 'games/g1/participants/g1-lea'), { displayName: 'Old name' }));
  });

  test('a player leaves an anonymous seat in shared games', async () => {
    await seedCompletedGame({ accepted: ['lea'] });
    const firestore = db('lea');
    // Only an account that is being deleted can anonymize its seat.
    await assertFails(updateDoc(doc(firestore, 'games', 'g1', 'participants', 'g1-lea'), { userId: null, kind: 'guest', displayName: '', response: 'detached', anonymizedAt: serverTimestamp() }));
    await seed({ 'deletedAccounts/lea': { deletedAt: Timestamp.now() } });
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1', 'participants', 'g1-lea'), { userId: null, kind: 'guest', displayName: '', response: 'detached', anonymizedAt: serverTimestamp() });
    batch.update(doc(firestore, 'games', 'g1'), { memberIds: arrayRemove('lea'), updatedAt: Date.now() });
    await assertSucceeds(batch.commit());
  });

  test('an organizer hands a shared game to an accepted player', async () => {
    await seedCompletedGame({ accepted: ['lea'], pending: ['mia'] });
    await seed({
      'games/g1/revisions/2': { revision: 2, correctedAt: Timestamp.now(), correctedByUid: 'noa', fields: ['result'] },
      'deletedAccounts/noa': { deletedAt: Timestamp.now() },
    });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { organizerId: 'lea', memberIds: arrayRemove('noa'), updatedAt: Date.now() });
    batch.update(doc(firestore, 'games', 'g1', 'participants', 'g1-lea'), { response: 'organizer' });
    batch.update(doc(firestore, 'games', 'g1', 'participants', 'g1-noa'), { userId: null, kind: 'guest', displayName: '', response: 'detached', anonymizedAt: serverTimestamp() });
    batch.update(doc(firestore, 'games', 'g1', 'revisions', '2'), { correctedByUid: null });
    await assertSucceeds(batch.commit());
  });

  test('a game is never handed to a pending invitee', async () => {
    await seedCompletedGame({ accepted: [], pending: ['mia'] });
    const firestore = db('noa');
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'games', 'g1'), { organizerId: 'mia', memberIds: arrayRemove('noa'), updatedAt: Date.now() });
    batch.update(doc(firestore, 'games', 'g1', 'participants', 'g1-mia'), { response: 'organizer' });
    await assertFails(batch.commit());
  });

  test('an organizer deletes the games nobody else confirmed, never shared ones', async () => {
    await seedCompletedGame({ accepted: [], pending: ['mia'] });
    const firestore = db('noa');
    await assertFails(deleteDoc(doc(firestore, 'games', 'g1')));
    // Removing an invitation to a completed game requires a correction or deletion.
    await assertFails(updateDoc(doc(firestore, 'games', 'g1'), { memberIds: ['noa'], updatedAt: Date.now() }));
    await seed({ 'deletedAccounts/noa': { deletedAt: Timestamp.now() } });
    await assertSucceeds(updateDoc(doc(firestore, 'games', 'g1'), { memberIds: ['noa'], updatedAt: Date.now() }));
    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'games', 'g1', 'participants', 'g1-mia'));
    batch.delete(doc(firestore, 'games', 'g1', 'participants', 'g1-noa'));
    batch.delete(doc(firestore, 'games', 'g1'));
    await assertSucceeds(batch.commit());
    await assertFails(deleteDoc(doc(db('lea'), 'games', 'g1')));
  });

  test('ratings are removed only once the deletion marker is written', async () => {
    await seedAccounts('lea');
    await seedCompletedGame({ accepted: ['lea'] });
    await seed({ 'games/g1/ratings/lea': { uid: 'lea', score: 4, createdAt: Timestamp.now() } });
    const firestore = db('lea');
    await assertFails(deleteDoc(doc(firestore, 'games', 'g1', 'ratings', 'lea')));
    await assertSucceeds(deleteProfileBatch(firestore, 'lea').commit());
    await assertSucceeds(deleteDoc(doc(firestore, 'games', 'g1', 'ratings', 'lea')));
  });

  test('deleting the profile without the marker does not let a player vote again', async () => {
    await seedAccounts('lea');
    await seedCompletedGame({ accepted: ['lea'] });
    const firestore = db('lea');
    await assertSucceeds(ratingBatch(firestore, 'lea', 1).commit());
    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'profiles', 'lea'));
    batch.delete(doc(firestore, 'handles', 'lea_h'));
    await assertSucceeds(batch.commit());
    await assertFails(deleteDoc(doc(firestore, 'games', 'g1', 'ratings', 'lea')));
  });

  test('a marked account never rates again, and the marker stays', async () => {
    await seedAccounts('lea');
    await seedCompletedGame({ accepted: ['lea'] });
    const firestore = db('lea');
    await assertSucceeds(ratingBatch(firestore, 'lea', 1).commit());
    await assertSucceeds(deleteProfileBatch(firestore, 'lea').commit());
    await assertSucceeds(deleteDoc(doc(firestore, 'games', 'g1', 'ratings', 'lea')));
    await assertFails(ratingBatch(firestore, 'lea', 1).commit());
    await assertFails(deleteDoc(doc(firestore, 'deletedAccounts', 'lea')));
    await assertFails(setDoc(doc(firestore, 'deletedAccounts', 'lea'), { deletedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db('noa'), 'deletedAccounts', 'lea'), { deletedAt: serverTimestamp() }));
  });

  test('a deleted account clears its friendships and requests', async () => {
    await seedAccounts('noa', 'lea');
    await seedFriends('noa', 'lea');
    await seed({ 'friendRequests/noa_mia': { fromUid: 'noa', toUid: 'mia', status: 'declined', createdAt: Timestamp.now(), updatedAt: Timestamp.now() } });
    const firestore = db('noa');
    await assertSucceeds(deleteProfileBatch(firestore, 'noa').commit());
    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'users', 'lea', 'friends', 'noa'));
    batch.delete(doc(firestore, 'users', 'noa', 'friends', 'lea'));
    batch.delete(doc(firestore, 'friendRequests', 'noa_lea'));
    batch.delete(doc(firestore, 'friendRequests', 'noa_mia'));
    await assertSucceeds(batch.commit());
  });
});

describe('notifications', () => {
  test('the owner reads, marks and deletes their notices; nobody else can', async () => {
    await seed({ 'users/lea/notifications/n1': { kind: 'gameUpdated', actorUid: 'noa', targetId: 'g1', createdAt: Timestamp.now(), readAt: null } });
    await assertSucceeds(updateDoc(doc(db('lea'), 'users', 'lea', 'notifications', 'n1'), { readAt: serverTimestamp() }));
    await assertFails(getDoc(doc(db('noa'), 'users', 'lea', 'notifications', 'n1')));
    await assertFails(updateDoc(doc(db('lea'), 'users', 'lea', 'notifications', 'n1'), { kind: 'friendRequest' }));
    await assertSucceeds(deleteDoc(doc(db('lea'), 'users', 'lea', 'notifications', 'n1')));
  });
});
