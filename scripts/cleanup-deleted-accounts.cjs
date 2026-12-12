#!/usr/bin/env node
'use strict';

// Admin-only repair for legacy deletions. No credentials or identifiers in
// output. Running without --apply plans the exact same transactions read-only.
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseArgs } = require('node:util');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

function optionsFor(args, env = process.env) {
  const { values } = parseArgs({ args, options: {
    project: { type: 'string' }, apply: { type: 'boolean', default: false }, 'confirm-project': { type: 'string' },
  } });
  const { project, apply } = values;
  if (!project || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) throw new Error('PROJECT_REQUIRED');
  if (apply ? values['confirm-project'] !== project : values['confirm-project'] !== undefined) {
    throw new Error('EXACT_PROJECT_CONFIRMATION_REQUIRED');
  }
  const hosts = [env.FIRESTORE_EMULATOR_HOST, env.FIREBASE_AUTH_EMULATOR_HOST];
  if (hosts.some(Boolean) || project.startsWith('demo-')) {
    if (!project.startsWith('demo-') || !hosts.every((host) => /^127[.]0[.]0[.]1:[0-9]+$/.test(host ?? ''))) {
      throw new Error('BOTH_LOCAL_EMULATORS_REQUIRED');
    }
  } else {
    const configured = JSON.parse(readFileSync(join(__dirname, '..', '.firebaserc'), 'utf8')).projects?.default;
    if (project !== configured) throw new Error('PROJECT_MISMATCH');
  }
  return { project, apply, confirmation: values['confirm-project'] };
}

// Tracker references appear in both keys and values. Commander sources append
// ":oracleId" to a seat. Never do a substring replacement on names or card ids.
function remap(value, before, after) {
  if (typeof value === 'string') {
    if (value === before || value.startsWith(before + ':')) return after + value.slice(before.length);
  } else if (Array.isArray(value)) {
    return value.map((item) => remap(item, before, after));
  } else if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [
      remap(key, before, after), remap(child, before, after),
    ]));
  }
  return value;
}

async function missingFromAuth(auth, uid) {
  try {
    await auth.getUser(uid);
    return false;
  } catch (error) {
    if (error.code === 'auth/user-not-found') return true;
    // A timeout, a disabled user or a missing permission is not proof of erasure.
    throw error;
  }
}

async function cleanup(db, auth, { project, apply, confirmation }) {
  if (!project || db.projectId !== project || auth.app.options.projectId !== project
    || (apply && confirmation !== project)) throw new Error('PROJECT_MISMATCH');
  const totals = { eligible: 0, retained: 0, games: 0, seats: 0, documents: 0, manual: 0 };
  const eligible = new Set();
  for await (const marker of db.collection('deletedAccounts').stream()) {
    if (!marker.get('deletedAt') || (await db.collection('profiles').doc(marker.id).get()).exists
      || !await missingFromAuth(auth, marker.id)) {
      totals.retained++;
      continue;
    }
    eligible.add(marker.id);
  }
  totals.eligible = eligible.size;
  if (!eligible.size) return totals;

  // Read projected fields only. One pass per collection, independent of the
  // number of deleted accounts. Never scan all profile or Auth records.
  const games = new Map();
  function considerGame(gameId, uid) {
    if (!eligible.has(uid)) return;
    if (!games.has(gameId)) games.set(gameId, new Set());
    games.get(gameId).add(uid);
  }
  for await (const seat of db.collectionGroup('participants').select('userId').stream()) {
    const [collection, gameId, , seatId, extra] = seat.ref.path.split('/');
    if (collection !== 'games' || extra || !seatId.startsWith(gameId + '-')) continue;
    // Also catches older anonymized seats that already lost their userId.
    considerGame(gameId, seatId.slice(gameId.length + 1));
  }
  for await (const game of db.collection('games').select('organizerId', 'memberIds', 'tracker', 'result').stream()) {
    considerGame(game.id, game.get('organizerId'));
    for (const uid of game.get('memberIds') ?? []) considerGame(game.id, uid);
    // An old organizer edit may have removed the seat, leaving only references.
    function visit(value) {
      if (typeof value === 'string' && value.startsWith(game.id + '-')) {
        considerGame(game.id, value.slice(game.id.length + 1).split(':')[0]);
      } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) { visit(key); visit(item); }
      }
    }
    visit(game.get('tracker'));
    visit(game.get('result'));
  }

  async function guarded(uid, work) {
    const result = await db.runTransaction(async (tx) => {
      const [marker, profile] = await tx.getAll(db.doc('deletedAccounts/' + uid), db.doc('profiles/' + uid));
      if (!marker.get('deletedAt') || profile.exists || !await missingFromAuth(auth, uid)) return { manual: 1 };
      return work(tx, marker.get('deletedAt'));
    }, apply ? { maxAttempts: 5 } : { readOnly: true });
    for (const [key, count] of Object.entries(result)) totals[key] += count;
  }

  for (const [gameId, uids] of games) {
    for (const uid of uids) {
      const gameRef = db.collection('games').doc(gameId);
      const before = gameId + '-' + uid;
      const after = gameId + '-anonymous-' + randomUUID();
      const seatRef = gameRef.collection('participants').doc(before);
      await guarded(uid, async (tx, deletedAt) => {
        const [game, seat] = await tx.getAll(gameRef, seatRef);
        if (game.get('organizerId') === uid || (seat.exists && seat.get('userId') != null && seat.get('userId') !== uid)) {
          // Never invent a new owner, overwrite another player or delete a shared game.
          return { manual: 1 };
        }
        if (apply && seat.exists) {
          if (game.exists) {
            tx.create(gameRef.collection('participants').doc(after), {
              id: after, kind: 'guest', response: 'detached', userId: null, displayName: '',
              seat: seat.get('seat'), commanders: seat.get('commanders') ?? [], anonymizedAt: deletedAt,
            });
          }
          tx.delete(seatRef);
        }
        if (apply && game.exists) {
          // Trigger a refresh of cached seats without inventing a game correction.
          const patch = { updatedAt: FieldValue.serverTimestamp(), privacyRevision: FieldValue.increment(1) };
          if (game.get('memberIds')?.includes(uid)) patch.memberIds = FieldValue.arrayRemove(uid);
          for (const field of ['tracker', 'result']) {
            if (game.get(field) != null) patch[field] = remap(game.get(field), before, after);
          }
          tx.update(gameRef, patch);
        }
        return { seats: Number(seat.exists), games: Number(game.exists) };
      });
    }
  }

  // Match again inside the transaction: the record may have been replaced
  // between the projected scan and this write (especially a released handle).
  const groups = [
    ['ratings', ['uid']], ['revisions', ['correctedByUid']], ['notifications', ['actorUid']],
    ['blocked', ['uid']], ['friends', ['uid']], ['guests', ['ownerId']],
    ['friendRequests', ['fromUid', 'toUid']], ['handles', ['uid']],
  ];
  for (const [group, fields] of groups) {
    const root = group === 'handles' || group === 'friendRequests';
    const gameData = group === 'ratings' || group === 'revisions';
    const source = root ? db.collection(group) : db.collectionGroup(group);
    const pending = [];
    for await (const record of source.select(...fields).stream()) {
      const path = record.ref.path.split('/');
      if (!root && (path.length !== 4 || path[0] !== (gameData ? 'games' : 'users'))) continue;
      const owner = !root && !gameData ? path[1] : undefined;
      const uid = [owner, ...fields.map((field) => record.get(field))].find((value) => eligible.has(value));
      if (uid) pending.push({ uid, owner, ref: record.ref });
    }
    for (const { uid, owner, ref } of pending) {
      await guarded(uid, async (tx) => {
        const current = await tx.get(ref);
        if (!current.exists || (owner !== uid && !fields.some((field) => current.get(field) === uid))) return {};
        if (apply) {
          if (group === 'revisions') tx.update(ref, { correctedByUid: null });
          else tx.delete(ref);
        }
        return { documents: 1 };
      });
    }
  }
  return totals;
}

async function main() {
  const options = optionsFor(process.argv.slice(2));
  const { getAuth } = require('firebase-admin/auth');
  const app = initializeApp({ projectId: options.project });
  try {
    const totals = await cleanup(getFirestore(app), getAuth(app), options);
    console.log(JSON.stringify({ mode: options.apply ? 'apply' : 'dry-run', ...totals }));
    if (totals.manual) process.exitCode = 2;
  } finally {
    await deleteApp(app);
  }
}

if (require.main === module) {
  main().catch((error) => {
    // Admin errors can contain personal data, document paths and emails.
    const reason = /^[A-Z_]+$/.test(error.message) ? error.message : 'CHECK_ACCESS_AND_RETRY';
    console.error('Cleanup stopped. ' + reason);
    process.exitCode = 1;
  });
}

module.exports = { optionsFor, cleanup, remap };
