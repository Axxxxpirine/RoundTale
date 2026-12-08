const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const projectId = process.env.E2E_FIREBASE_PROJECT_ID || 'magicscorebook-app';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

process.env.FIREBASE_AUTH_EMULATOR_HOST = authHost;
process.env.FIRESTORE_EMULATOR_HOST = firestoreHost;

const users = [
  {
    uid: 'e2e-joey',
    email: 'joey.e2e@example.test',
    password: 'scorebook123',
    displayName: 'Joey E2E',
    handle: 'joey_e2e',
  },
  {
    uid: 'e2e-lea',
    email: 'lea.e2e@example.test',
    password: 'scorebook123',
    displayName: 'Léa E2E',
    handle: 'lea_e2e',
  },
];

async function clearEmulators() {
  const encodedDatabase = encodeURIComponent('(default)');
  const responses = await Promise.all([
    fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' }),
    fetch(`http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/${encodedDatabase}/documents`, { method: 'DELETE' }),
  ]);

  for (const response of responses) {
    if (!response.ok) {
      throw new Error(`Unable to reset Firebase Emulator Suite: ${response.status} ${await response.text()}`);
    }
  }
}

async function seed() {
  await clearEmulators();
  const app = initializeApp({ projectId });
  const auth = getAuth(app);
  const firestore = getFirestore(app);

  for (const user of users) {
    await auth.createUser({
      uid: user.uid,
      email: user.email,
      password: user.password,
      emailVerified: true,
      displayName: user.displayName,
    });
  }

  const batch = firestore.batch();
  for (const user of users) {
    batch.set(firestore.doc(`handles/${user.handle}`), {
      uid: user.uid,
      claimedAt: FieldValue.serverTimestamp(),
    });
    batch.set(firestore.doc(`profiles/${user.uid}`), {
      uid: user.uid,
      displayName: user.displayName,
      handle: user.handle,
      locale: 'fr',
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
  process.stdout.write(`Seeded ${users.length} verified E2E accounts for ${projectId}.\n`);
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
