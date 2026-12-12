import * as appModule from '@react-native-firebase/app';
import * as appCheckModule from '@react-native-firebase/app-check';
import * as authModule from '@react-native-firebase/auth';
import * as firestoreModule from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import type { CommanderRef, Friend, Game, GameCorrection, GameCorrectionField, GameParticipant, GuestPlayer, Notification, UserProfile } from '@/domain/types';
import { normalizeGameTracker } from '@/domain/gameTracker';
import { safeCommanderImageUri } from '@/domain/commanders';
import { reportError } from '@/services/errorReporting';
import i18n from '@/i18n';
import { isAppLocale, type AppLocale } from '@/i18n/locales';

// Release builds always talk to the production Firebase project, whatever the
// local .env files say: Expo also loads .env.local when exporting a Release
// bundle, so the emulator switch is honoured only in development builds.
export const firebaseEnabled = !__DEV__ || process.env.EXPO_PUBLIC_FIREBASE_ENABLED === 'true';
export const firebaseEmulatorsEnabled = __DEV__ && firebaseEnabled && process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
let emulatorsConnected = false;
let appCheckReady: Promise<void> | null = null;

// App Check lets Firestore and Auth refuse requests that don't come from a genuine copy of
// the app, so the public API key alone can't drain the Spark quota. Release builds attest
// with App Attest (DeviceCheck on devices without it); development builds use the debug
// provider, whose token must be registered in the Firebase console. The emulators ignore
// App Check, so it stays off against them.
// Every Auth and Firestore call waits for it, so the first requests of a cold start carry
// a token once enforcement is switched on in the console.
function startAppCheck(): Promise<void> {
  if (firebaseEmulatorsEnabled) return Promise.resolve();
  if (appCheckReady) return appCheckReady;
  // The debug token is read only in development, so it never reaches a Release bundle.
  const debugToken = __DEV__ ? process.env.EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN : undefined;
  appCheckReady = Promise.resolve()
    .then(() => appCheckModule.initializeAppCheck(appModule.getApp(), {
      provider: {
        providerOptions: {
          apple: __DEV__
            ? { provider: 'debug', ...(debugToken ? { debugToken } : {}) }
            : { provider: 'appAttestWithDeviceCheckFallback' },
        },
      },
      isTokenAutoRefreshEnabled: true,
    }))
    .then(() => undefined)
    // A failed attestation must not lock the app out: requests then go without a token,
    // which only matters once enforcement is on, and the next launch tries again.
    .catch((error: unknown) => { if (__DEV__) console.warn('[Firebase] App Check failed to start', error); });
  return appCheckReady;
}

// RoundTale runs on the Firebase Spark plan, without Cloud Functions. Every operation
// that touches several documents is one batch or transaction, and firestore.rules
// checks the documents against each other; keep both in sync.
const FRIEND_REQUEST_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH_LIMIT = 400;

export type FirebaseIdentity = Pick<UserProfile, 'uid' | 'email' | 'displayName' | 'photoUrl' | 'guest'> & {
  verificationSent?: boolean;
};

/** Thrown when the person dismisses the Apple or Google sheet; the UI stays silent. */
export class AuthCancelledError extends Error {
  constructor() {
    super('Sign-in cancelled.');
    this.name = 'AuthCancelledError';
  }
}

function requireFirebase(): void {
  if (!firebaseEnabled) throw new Error('Firebase is disabled in this build.');
}

async function modules() {
  // Before the first Auth or Firestore call: until App Check is configured, its native
  // provider sends no token.
  await startAppCheck();
  const auth = authModule.getAuth();
  const firestore = firestoreModule.getFirestore();

  if (firebaseEmulatorsEnabled && !emulatorsConnected) {
    const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
    // Ports follow firebase.json; override them to run beside another emulator suite.
    const authPort = Number(process.env.EXPO_PUBLIC_AUTH_EMULATOR_PORT ?? 9099);
    const firestorePort = Number(process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT ?? 8080);
    authModule.connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
    firestoreModule.connectFirestoreEmulator(firestore, host, firestorePort);
    emulatorsConnected = true;
  }
  return { authModule, firestoreModule, auth, firestore };
}

/** Errors carry Firebase-style codes so the screens keep a single mapping. */
function codedError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function requireUser(auth: ReturnType<typeof authModule.getAuth>) {
  const user = auth.currentUser;
  if (!user) throw codedError('unauthenticated', 'Authentication required.');
  return user;
}

export async function getAuthenticatedFirestore(uid: string) {
  requireFirebase();
  const { auth, firestore } = await modules();
  if (requireUser(auth).uid !== uid) throw codedError('unauthenticated', 'The active account changed.');
  return firestore;
}

export async function isDeletionPending(uid: string): Promise<boolean> {
  const firestore = await getAuthenticatedFirestore(uid);
  return (await firestoreModule.getDocFromServer(firestoreModule.doc(firestore, 'deletedAccounts', uid))).exists();
}

function identityFromUser(user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null; isAnonymous?: boolean }): FirebaseIdentity {
  return {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName ?? user.email?.split('@')[0] ?? '',
    photoUrl: user.photoURL,
    guest: user.isAnonymous === true,
  };
}

/** Starts without any account: an anonymous Firebase user that can be linked later. */
export async function signInGuest(): Promise<FirebaseIdentity> {
  requireFirebase();
  const { authModule, auth } = await modules();
  const credential = await authModule.signInAnonymously(auth);
  return identityFromUser(credential.user);
}

export type LinkMethod = { provider: 'apple' } | { provider: 'google' } | { provider: 'email'; email: string; password: string };

/**
 * Turns the anonymous account into a permanent one. The uid does not change, so the
 * profile, games and friends stay where they are.
 */
export async function linkGuestAccount(method: LinkMethod): Promise<FirebaseIdentity> {
  requireFirebase();
  const { authModule, auth } = await modules();
  const user = requireUser(auth);
  if (!user.isAnonymous) throw codedError('auth/provider-already-linked', 'Only a guest can link a sign-in method.');
  if (method.provider === 'apple') {
    const authorization = await appleAuthorization();
    const credential = await authModule.linkWithCredential(user, authorization.credential);
    return identityFromUser(credential.user);
  }
  if (method.provider === 'google') {
    const credential = await authModule.linkWithCredential(user, await googleCredential());
    return identityFromUser(credential.user);
  }
  const credential = await authModule.linkWithCredential(user, authModule.EmailAuthProvider.credential(method.email.trim(), method.password));
  return verifyNewEmail(credential.user);
}

// An unavailable mail service does not undo a successful registration or link.
async function verifyNewEmail(user: Parameters<typeof authModule.sendEmailVerification>[0]): Promise<FirebaseIdentity> {
  const verificationSent = await authModule.sendEmailVerification(user).then(() => true, () => false);
  return { ...identityFromUser(user), verificationSent };
}

export async function signInEmail(email: string, password: string): Promise<FirebaseIdentity> {
  requireFirebase();
  const { authModule, auth } = await modules();
  const credential = await authModule.signInWithEmailAndPassword(auth, email.trim(), password);
  return identityFromUser(credential.user);
}

export async function registerEmail(email: string, password: string): Promise<FirebaseIdentity> {
  requireFirebase();
  const { authModule, auth } = await modules();
  const credential = await authModule.createUserWithEmailAndPassword(auth, email.trim(), password);
  return verifyNewEmail(credential.user);
}

export async function sendReset(email: string): Promise<void> {
  requireFirebase();
  const { authModule, auth } = await modules();
  await authModule.sendPasswordResetEmail(auth, email.trim());
}

async function googleCredential() {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const configuredIosClientId = Constants.expoConfig?.extra?.googleIosClientId;
  const iosClientId = Platform.OS === 'ios'
    ? (typeof configuredIosClientId === 'string' ? configuredIosClientId : appModule.getApp().options.clientId)
    : undefined;
  if (Platform.OS === 'ios' && !iosClientId) {
    throw new Error('Google Sign-In iOS client ID is missing from Firebase configuration.');
  }
  GoogleSignin.configure({
    ...(webClientId ? { webClientId } : {}),
    ...(iosClientId ? { iosClientId } : {}),
  });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const result = await GoogleSignin.signIn();
  if (result.type === 'cancelled') throw new AuthCancelledError();
  const idToken = result.data?.idToken;
  if (!idToken) throw new Error('Google did not return an identity token.');
  return authModule.GoogleAuthProvider.credential(idToken);
}

export async function signInGoogle(): Promise<FirebaseIdentity> {
  requireFirebase();
  const { auth } = await modules();
  const credential = await authModule.signInWithCredential(auth, await googleCredential());
  return identityFromUser(credential.user);
}

/** Asks Apple for a fresh authorization; its code is what revokes the account's token. */
async function appleAuthorization() {
  if (Platform.OS !== 'ios') throw new Error('Apple Sign-In is available on iOS.');
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let appleCredential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    appleCredential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (error) {
    if ((error as { code?: unknown })?.code === 'ERR_REQUEST_CANCELED') throw new AuthCancelledError();
    throw error;
  }
  if (!appleCredential.identityToken) throw new Error('Apple did not return an identity token.');
  return {
    credential: authModule.AppleAuthProvider.credential(appleCredential.identityToken, rawNonce),
    authorizationCode: appleCredential.authorizationCode,
    fullName: appleCredential.fullName,
  };
}

export async function signInApple(): Promise<FirebaseIdentity> {
  requireFirebase();
  const authorization = await appleAuthorization();
  const { auth } = await modules();
  const credential = await authModule.signInWithCredential(auth, authorization.credential);
  const identity = identityFromUser(credential.user);
  // Apple shares the full name only on the very first authorization; Firebase
  // never receives it, so keep it on the account before it is lost.
  const appleName = appleFullName(authorization.fullName);
  if (appleName && !credential.user.displayName) {
    await authModule.updateProfile(credential.user, { displayName: appleName }).catch(() => undefined);
    return { ...identity, displayName: appleName };
  }
  return identity;
}

function appleFullName(fullName: AppleAuthentication.AppleAuthenticationFullName | null): string | null {
  if (!fullName) return null;
  const formatted = [fullName.givenName, fullName.familyName].filter((part) => part?.trim()).join(' ').trim();
  return formatted || fullName.nickname?.trim() || null;
}

function removeLegacyIdentityFields() {
  return { email: firestoreModule.deleteField(), photoUrl: firestoreModule.deleteField() };
}

// A restored Firebase session does not go through the sign-in screen. Check the
// irreversible deletion marker before attempting any profile migration.
export async function checkRestoredAccount(uid: string): Promise<'deleting' | 'active'> {
  if (await isDeletionPending(uid)) return 'deleting';
  const firestore = await getAuthenticatedFirestore(uid);
  const ref = firestoreModule.doc(firestore, 'profiles', uid);
  const profile = (await firestoreModule.getDocFromServer(ref)).data();
  if (profile && ('email' in profile || 'photoUrl' in profile)) {
    await firestoreModule.updateDoc(ref, removeLegacyIdentityFields());
  }
  return 'active';
}

export async function loadProfile(identity: FirebaseIdentity, locale: AppLocale): Promise<UserProfile | null> {
  const firestore = await getAuthenticatedFirestore(identity.uid);
  const snapshot = await firestoreModule.getDoc(firestoreModule.doc(firestore, 'profiles', identity.uid));
  if (!snapshot.exists()) return null;
  const profile = snapshot.data() as Partial<UserProfile>;
  if ('email' in profile || 'photoUrl' in profile) {
    // Profiles are public to signed-in players: remove identity fields written by older builds.
    await firestoreModule.updateDoc(snapshot.ref, removeLegacyIdentityFields());
  }
  return {
    ...identity,
    handle: profile.handle ?? '',
    displayName: profile.displayName ?? identity.displayName,
    // The raw value is kept: a bare `fr` / `en` from version 1.0.2 is resolved against the phone when shown.
    locale: isAppLocale(profile.locale) || profile.locale === 'en' || profile.locale === 'fr' ? profile.locale : locale,
  };
}

/** Keeps the language chosen in Settings on the public profile, for every device. */
export async function saveProfileLocaleRemote(uid: string, locale: AppLocale): Promise<void> {
  const firestore = await getAuthenticatedFirestore(uid);
  await firestoreModule.updateDoc(firestoreModule.doc(firestore, 'profiles', uid), {
    ...removeLegacyIdentityFields(),
    locale,
    updatedAt: firestoreModule.serverTimestamp(),
  });
}

/**
 * Reserves `handles/{handle}` and writes the public profile in one batch. A handle
 * already owned by somebody else turns the reservation into a refused update.
 */
export async function claimProfile(identity: FirebaseIdentity, handle: string, displayName: string, locale: AppLocale): Promise<UserProfile> {
  requireFirebase();
  const { firestoreModule, firestore } = await modules();
  const handleRef = firestoreModule.doc(firestore, 'handles', handle);
  const profileRef = firestoreModule.doc(firestore, 'profiles', identity.uid);
  const [handleDoc, profileDoc] = await Promise.all([firestoreModule.getDoc(handleRef), firestoreModule.getDoc(profileRef)]);
  if (handleDoc.exists() && handleDoc.data()?.uid !== identity.uid) {
    throw codedError('already-exists', 'This handle is already in use.');
  }
  const batch = firestoreModule.writeBatch(firestore);
  if (!handleDoc.exists()) batch.set(handleRef, { uid: identity.uid, claimedAt: firestoreModule.serverTimestamp() });
  // Email and provider photo stay in Firebase Auth and never reach the public profile.
  batch.set(profileRef, {
    uid: identity.uid,
    handle,
    displayName,
    locale,
    updatedAt: firestoreModule.serverTimestamp(),
    ...(profileDoc.exists() && 'email' in (profileDoc.data() ?? {}) ? { email: firestoreModule.deleteField() } : {}),
    ...(profileDoc.exists() && 'photoUrl' in (profileDoc.data() ?? {}) ? { photoUrl: firestoreModule.deleteField() } : {}),
  }, { merge: true });
  const previousHandle = profileDoc.data()?.handle;
  if (typeof previousHandle === 'string' && previousHandle && previousHandle !== handle) {
    const previousRef = firestoreModule.doc(firestore, 'handles', previousHandle);
    const previous = await firestoreModule.getDoc(previousRef);
    if (previous.data()?.uid === identity.uid) batch.delete(previousRef);
  }
  try {
    await batch.commit();
  } catch (error) {
    // Two players racing for the same handle: the loser's reservation is refused.
    if ((error as { code?: unknown })?.code === 'firestore/permission-denied') throw codedError('already-exists', 'This handle is already in use.');
    throw error;
  }
  return { ...identity, handle, displayName, locale };
}

function friendRequestNotice(firestoreModule: typeof import('@react-native-firebase/firestore'), fromUid: string, requestId: string) {
  return {
    kind: 'friendRequest',
    actorUid: fromUid,
    targetId: requestId,
    createdAt: firestoreModule.serverTimestamp(),
    readAt: null,
  };
}

/**
 * `sent` once a request is pending, `exists` when the players are already friends or a
 * request between them is pending. A refusal less than 30 days old also answers `sent`:
 * the sender is never told they were refused.
 */
export type FriendRequestOutcome = 'sent' | 'exists' | 'silenced';

export async function sendFriendRequestRemote(handle: string): Promise<FriendRequestOutcome> {
  requireFirebase();
  const { firestoreModule, firestore, auth } = await modules();
  const fromUid = requireUser(auth).uid;
  const handleDoc = await firestoreModule.getDoc(firestoreModule.doc(firestore, 'handles', handle));
  const toUid = handleDoc.data()?.uid;
  if (!handleDoc.exists() || typeof toUid !== 'string') throw codedError('not-found', 'Player not found.');
  if (toUid === fromUid) throw codedError('failed-precondition', 'You cannot add yourself.');

  const requestId = `${fromUid}_${toUid}`;
  const requestRef = firestoreModule.doc(firestore, 'friendRequests', requestId);
  const [friend, existing, reverse] = await Promise.all([
    firestoreModule.getDoc(firestoreModule.doc(firestore, `users/${fromUid}/friends/${toUid}`)),
    firestoreModule.getDoc(requestRef),
    firestoreModule.getDoc(firestoreModule.doc(firestore, 'friendRequests', `${toUid}_${fromUid}`)),
  ]);
  // Already friends, already asked, or the other player already asked us: nothing new to announce.
  if (friend.exists() || reverse.data()?.status === 'pending') return 'exists';
  const status = existing.data()?.status;
  if (status === 'pending' || status === 'accepted') return 'exists';
  // A refused request is not sent again before the cooldown, and the sender is not told.
  if (status === 'declined' && Date.now() - (timestampMillis(existing.data()?.updatedAt, Date.now()) ?? Date.now()) < FRIEND_REQUEST_COOLDOWN_MS) return 'silenced';

  const batch = firestoreModule.writeBatch(firestore);
  if (existing.exists()) {
    batch.update(requestRef, { status: 'pending', createdAt: firestoreModule.serverTimestamp(), updatedAt: firestoreModule.serverTimestamp() });
  } else {
    batch.set(requestRef, {
      fromUid,
      toUid,
      status: 'pending',
      createdAt: firestoreModule.serverTimestamp(),
      updatedAt: firestoreModule.serverTimestamp(),
    });
  }
  batch.set(firestoreModule.doc(firestore, `users/${toUid}/notifications/friendRequest_${requestId}`), friendRequestNotice(firestoreModule, fromUid, requestId));
  await batch.commit();
  return 'sent';
}

export async function respondFriendRequestRemote(requestId: string, accept: boolean): Promise<void> {
  requireFirebase();
  const { firestoreModule, firestore, auth } = await modules();
  const uid = requireUser(auth).uid;
  const requestRef = firestoreModule.doc(firestore, 'friendRequests', requestId);
  const request = await firestoreModule.getDoc(requestRef);
  const data = request.data();
  if (!request.exists() || data?.toUid !== uid) throw codedError('permission-denied', 'This request is not yours.');
  if (data.status !== 'pending') return;
  const fromUid = String(data.fromUid);
  const batch = firestoreModule.writeBatch(firestore);
  batch.update(requestRef, { status: accept ? 'accepted' : 'declined', updatedAt: firestoreModule.serverTimestamp() });
  if (accept) {
    batch.set(firestoreModule.doc(firestore, `users/${uid}/friends/${fromUid}`), { uid: fromUid, since: firestoreModule.serverTimestamp() });
    batch.set(firestoreModule.doc(firestore, `users/${fromUid}/friends/${uid}`), { uid, since: firestoreModule.serverTimestamp() });
  }
  await batch.commit();
}

export async function removeFriendRemote(friendUid: string): Promise<void> {
  requireFirebase();
  const { firestoreModule, firestore, auth } = await modules();
  const uid = requireUser(auth).uid;
  const requestRefs = [
    firestoreModule.doc(firestore, 'friendRequests', `${uid}_${friendUid}`),
    firestoreModule.doc(firestore, 'friendRequests', `${friendUid}_${uid}`),
  ];
  const requests = await Promise.all(requestRefs.map((ref) => firestoreModule.getDoc(ref)));
  const batch = firestoreModule.writeBatch(firestore);
  batch.delete(firestoreModule.doc(firestore, `users/${uid}/friends/${friendUid}`));
  batch.delete(firestoreModule.doc(firestore, `users/${friendUid}/friends/${uid}`));
  // Deleting a missing request is refused by the rules, so only existing ones are removed.
  requests.forEach((request) => { if (request.exists()) batch.delete(request.ref); });
  await batch.commit();
}

export async function respondGameInviteRemote(gameId: string, participantId: string, accept: boolean): Promise<void> {
  requireFirebase();
  const { firestoreModule, firestore, auth } = await modules();
  const uid = requireUser(auth).uid;
  const batch = firestoreModule.writeBatch(firestore);
  batch.update(firestoreModule.doc(firestore, 'games', gameId, 'participants', participantId), {
    response: accept ? 'accepted' : 'declined',
    respondedAt: firestoreModule.serverTimestamp(),
  });
  // A refused invitation also removes the game from the invitee's list.
  if (!accept) {
    batch.update(firestoreModule.doc(firestore, 'games', gameId), { memberIds: firestoreModule.arrayRemove(uid), updatedAt: Date.now() });
  }
  await batch.commit();
}

function averageOf(count: number, sum: number): number | null {
  return count >= 2 ? Math.round((sum / count) * 10) / 10 : null;
}

/**
 * Adds one score to the game's anonymous aggregate, once per player. The individual
 * score stays private to its author; the rules check the aggregate matches it.
 */
export async function submitRatingRemote(gameId: string, score: number): Promise<{ score: number; count: number; average: number | null }> {
  requireFirebase();
  const { firestoreModule, firestore, auth } = await modules();
  const uid = requireUser(auth).uid;
  const gameRef = firestoreModule.doc(firestore, 'games', gameId);
  const ratingRef = firestoreModule.doc(firestore, 'games', gameId, 'ratings', uid);
  return firestoreModule.runTransaction(firestore, async (transaction) => {
    const [game, rating] = [await transaction.get(gameRef), await transaction.get(ratingRef)];
    if (!game.exists()) throw codedError('not-found', 'Game not found.');
    const count = Number(game.data()?.ratingCount ?? 0);
    const sum = Number(game.data()?.ratingSum ?? 0);
    if (rating.exists()) return { score: Number(rating.data()?.score), count, average: averageOf(count, sum) };
    transaction.set(ratingRef, { uid, score, createdAt: firestoreModule.serverTimestamp() });
    transaction.update(gameRef, { ratingCount: count + 1, ratingSum: sum + score, updatedAt: Date.now() });
    return { score, count: count + 1, average: averageOf(count + 1, sum + score) };
  });
}

function timestampMillis(value: unknown, fallback: number | null): number | null {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object' && 'toMillis' in value && typeof value.toMillis === 'function') {
    return value.toMillis() as number;
  }
  return fallback;
}

function commanderSnapshot(value: unknown): CommanderRef | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<CommanderRef>;
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string') return null;
  return {
    id: candidate.id,
    name: candidate.name,
    ...(typeof candidate.oracleName === 'string' && candidate.oracleName.trim() ? { oracleName: candidate.oracleName } : {}),
    ...(typeof candidate.frenchName === 'string' && candidate.frenchName.trim() ? { frenchName: candidate.frenchName } : {}),
    imageUri: safeCommanderImageUri(candidate.imageUri),
  };
}

function participantSnapshot(id: string, value: unknown): GameParticipant {
  const candidate = (value ?? {}) as Partial<GameParticipant> & { anonymizedAt?: unknown };
  // A deleted account leaves an anonymous seat; its label follows the reader's language.
  const anonymized = candidate.anonymizedAt != null;
  return {
    id,
    kind: candidate.kind === 'guest' ? 'guest' : 'account',
    displayName: anonymized ? i18n.t('participants.deletedPlayer') : typeof candidate.displayName === 'string' && candidate.displayName !== candidate.userId ? candidate.displayName : i18n.t('games.player'),
    userId: typeof candidate.userId === 'string' ? candidate.userId : null,
    response: candidate.response ?? 'pending',
    seat: typeof candidate.seat === 'number' ? candidate.seat : 0,
    commanders: Array.isArray(candidate.commanders)
      ? candidate.commanders.map(commanderSnapshot).filter((item): item is CommanderRef => item !== null).slice(0, 2)
      : [],
  };
}

// organizerId and memberIds are not part of it: the organizer never changes, and
// memberIds is written by memberIdsFor() when seats change.
function gameDocument(game: Game) {
  return {
    format: game.format,
    customFormatName: game.customFormatName,
    status: game.status,
    playedAt: game.playedAt,
    startedAt: game.startedAt,
    activeSegmentStartedAt: game.activeSegmentStartedAt,
    endedAt: game.endedAt,
    accumulatedDurationMs: game.accumulatedDurationMs,
    tracker: game.tracker,
    result: game.result,
    revision: game.revision,
    updatedAt: game.updatedAt,
  };
}

const CORRECTION_FIELDS = new Set<GameCorrectionField>(['format', 'playedAt', 'duration', 'participants', 'commanders', 'result']);

function correctionSnapshot(id: string, value: unknown): GameCorrection | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<GameCorrection>;
  if (typeof candidate.revision !== 'number') return null;
  return {
    id,
    revision: candidate.revision,
    correctedAt: timestampMillis(candidate.correctedAt, Date.now()) ?? Date.now(),
    correctedByUid: typeof candidate.correctedByUid === 'string' ? candidate.correctedByUid : '',
    fields: Array.isArray(candidate.fields)
      ? candidate.fields.filter((field): field is GameCorrectionField => CORRECTION_FIELDS.has(field as GameCorrectionField))
      : [],
  };
}

/** The organizer, then every account seat that can still read the game. */
function memberIdsFor(game: Game): string[] {
  const seated = game.participants
    .filter((participant) => participant.userId && participant.userId !== game.organizerId && ['pending', 'accepted'].includes(participant.response))
    .map((participant) => participant.userId as string);
  return [game.organizerId, ...new Set(seated)];
}

type Firestore = ReturnType<typeof firestoreModule.getFirestore>;
type WriteBatch = ReturnType<typeof firestoreModule.writeBatch>;

function addInviteNotice(batch: WriteBatch, firestore: Firestore, game: Game, invitee: string) {
  batch.set(firestoreModule.doc(firestore, `users/${invitee}/notifications/gameInvite_${game.id}`), {
    kind: 'gameInvite',
    actorUid: game.organizerId,
    targetId: game.id,
    createdAt: firestoreModule.serverTimestamp(),
    readAt: null,
  });
}

/** A correction keeps its history and tells every confirmed player once. */
function addCorrectionWrites(batch: WriteBatch, firestore: Firestore, game: Game, fields: GameCorrectionField[], memberIds: string[]) {
  batch.set(firestoreModule.doc(firestore, 'games', game.id, 'revisions', String(game.revision)), {
    revision: game.revision,
    correctedAt: firestoreModule.serverTimestamp(),
    correctedByUid: game.organizerId,
    fields,
  });
  const recipients = new Set(game.participants
    .filter((participant) => participant.response === 'accepted' && participant.userId && participant.userId !== game.organizerId && memberIds.includes(participant.userId))
    .map((participant) => participant.userId as string));
  for (const uid of recipients) {
    batch.set(firestoreModule.doc(firestore, `users/${uid}/notifications/gameUpdated_${game.id}_${game.revision}`), {
      kind: 'gameUpdated',
      actorUid: game.organizerId,
      targetId: game.id,
      createdAt: firestoreModule.serverTimestamp(),
      readAt: null,
    });
  }
}

export async function createRemoteGame(game: Game): Promise<void> {
  const firestore = await getAuthenticatedFirestore(game.organizerId);
  const gameRef = firestoreModule.doc(firestore, 'games', game.id);
  const memberIds = memberIdsFor(game);
  const batch = firestoreModule.writeBatch(firestore);
  batch.set(gameRef, {
    ...gameDocument(game),
    createdAt: firestoreModule.serverTimestamp(),
    organizerId: game.organizerId,
    memberIds,
    ratingCount: 0,
    ratingSum: 0,
  });
  for (const participant of game.participants) {
    batch.set(firestoreModule.doc(firestore, 'games', game.id, 'participants', participant.id), participant);
  }
  for (const invitee of memberIds.slice(1)) addInviteNotice(batch, firestore, game, invitee);
  await batch.commit();
}

/** A delayed counter tap must never restore a stale status, timer or result. */
export async function updateRemoteTracker(game: Game): Promise<void> {
  if (game.status !== 'live' && game.status !== 'paused') return;
  const firestore = await getAuthenticatedFirestore(game.organizerId);
  await firestoreModule.updateDoc(firestoreModule.doc(firestore, 'games', game.id), {
    tracker: game.tracker,
    updatedAt: game.updatedAt,
  });
}

/**
 * Pause/resume and results. `correctedFields` is set when a completed
 * game's result changes, which bumps its revision.
 */
export async function updateRemoteGame(game: Game, correctedFields?: GameCorrectionField[]): Promise<void> {
  const firestore = await getAuthenticatedFirestore(game.organizerId);
  const batch = firestoreModule.writeBatch(firestore);
  batch.update(firestoreModule.doc(firestore, 'games', game.id), {
    status: game.status,
    startedAt: game.startedAt,
    activeSegmentStartedAt: game.activeSegmentStartedAt,
    endedAt: game.endedAt,
    accumulatedDurationMs: game.accumulatedDurationMs,
    tracker: game.tracker,
    result: game.result,
    revision: game.revision,
    ...(correctedFields ? { lastCorrectionFields: correctedFields } : {}),
    updatedAt: game.updatedAt,
  });
  if (correctedFields) addCorrectionWrites(batch, firestore, game, correctedFields, memberIdsFor(game));
  await batch.commit();
}

export async function replaceRemoteGame(previous: Game, game: Game): Promise<void> {
  const firestore = await getAuthenticatedFirestore(game.organizerId);
  const gameRef = firestoreModule.doc(firestore, 'games', game.id);
  const memberIds = memberIdsFor(game);
  const fields = game.corrections?.[0]?.fields ?? [];
  const batch = firestoreModule.writeBatch(firestore);
  batch.update(gameRef, {
    ...gameDocument(game),
    memberIds,
    lastCorrectionFields: fields,
  });
  const previousIds = new Set(previous.participants.map((participant) => participant.id));
  for (const participant of game.participants) {
    const participantRef = firestoreModule.doc(firestore, 'games', game.id, 'participants', participant.id);
    // Only the invitee answers an invitation: existing seats keep their account and response.
    if (previousIds.has(participant.id)) {
      // A localized "Deleted player" label belongs to the reader, never
      // persist it or a stale pre-deletion name back into a redacted seat.
      const redacted = participant.userId == null && participant.response === 'detached';
      batch.update(participantRef, { ...(redacted ? {} : { displayName: participant.displayName }), seat: participant.seat, commanders: participant.commanders });
    } else {
      batch.set(participantRef, participant);
      if (participant.userId && participant.response === 'pending') addInviteNotice(batch, firestore, game, participant.userId);
    }
  }
  const currentIds = new Set(game.participants.map((participant) => participant.id));
  for (const participant of previous.participants) {
    if (!currentIds.has(participant.id)) batch.delete(firestoreModule.doc(firestore, 'games', game.id, 'participants', participant.id));
  }
  if (game.revision > previous.revision) addCorrectionWrites(batch, firestore, game, fields, memberIds);
  await batch.commit();
}

export async function saveRemoteGuest(uid: string, guest: GuestPlayer): Promise<void> {
  requireFirebase();
  const { firestoreModule, firestore } = await modules();
  await firestoreModule.setDoc(firestoreModule.doc(firestore, `users/${uid}/guests/${guest.id}`), { ...guest, ownerId: uid });
}

export async function deleteRemoteGuest(uid: string, guestId: string): Promise<void> {
  const firestore = await getAuthenticatedFirestore(uid);
  await firestoreModule.deleteDoc(firestoreModule.doc(firestore, 'users', uid, 'guests', guestId));
}

export async function markRemoteNotificationsRead(uid: string, notificationIds: string[]): Promise<void> {
  requireFirebase();
  if (notificationIds.length === 0) return;
  const { firestore } = await modules();
  await commitInChunks(firestore, notificationIds.map((notificationId) => (batch: WriteBatch) => {
    batch.update(firestoreModule.doc(firestore, `users/${uid}/notifications/${notificationId}`), { readAt: firestoreModule.serverTimestamp() });
  }));
}

export async function detachRemoteGame(gameId: string): Promise<void> {
  requireFirebase();
  const { firestore, auth } = await modules();
  const uid = requireUser(auth).uid;
  const batch = firestoreModule.writeBatch(firestore);
  batch.update(firestoreModule.doc(firestore, 'games', gameId, 'participants', `${gameId}-${uid}`), {
    response: 'detached',
    respondedAt: firestoreModule.serverTimestamp(),
  });
  batch.update(firestoreModule.doc(firestore, 'games', gameId), { memberIds: firestoreModule.arrayRemove(uid), updatedAt: Date.now() });
  await batch.commit();
}

type GameData = Record<string, unknown>;

function gameFromSnapshot(id: string, data: GameData, participants: GameParticipant[], uid: string, ownScore: number | undefined): Game {
  const count = Number(data.ratingCount ?? 0);
  const average = averageOf(count, Number(data.ratingSum ?? 0));
  const gameWithoutTracker: Omit<Game, 'tracker'> = {
    id,
    organizerId: String(data.organizerId),
    format: data.format as Game['format'],
    customFormatName: typeof data.customFormatName === 'string' ? data.customFormatName : null,
    status: data.status as Game['status'],
    participants,
    playedAt: timestampMillis(data.playedAt, Date.now()) ?? Date.now(),
    startedAt: timestampMillis(data.startedAt, null),
    activeSegmentStartedAt: timestampMillis(data.activeSegmentStartedAt, null),
    endedAt: timestampMillis(data.endedAt, null),
    accumulatedDurationMs: Number(data.accumulatedDurationMs ?? 0),
    result: (data.result ?? null) as Game['result'],
    rating: { count, average, visible: average !== null },
    ratingsByUser: ownScore === undefined ? {} : { [uid]: ownScore },
    corrections: [],
    revision: Number(data.revision ?? 1),
    updatedAt: timestampMillis(data.updatedAt, Date.now()) ?? Date.now(),
  };
  return { ...gameWithoutTracker, tracker: normalizeGameTracker({ ...gameWithoutTracker, tracker: data.tracker as Game['tracker'] }) };
}

/** Only a manual retry needs this read. Never replay a set over a queued creation. */
export async function findRemoteCreation(local: Game): Promise<Game | null> {
  const { id, organizerId: uid } = local;
  const firestore = await getAuthenticatedFirestore(uid);
  // A direct get of a missing document is denied by the membership rule.
  // Bound the normal member query to one id, including both endpoints.
  const lookup = firestoreModule.query(
    firestoreModule.collection(firestore, 'games'),
    firestoreModule.where('memberIds', 'array-contains', uid),
    firestoreModule.orderBy(firestoreModule.documentId()),
    firestoreModule.startAt(id),
    firestoreModule.endAt(id),
  );
  let snapshot = await firestoreModule.getDocsFromServer(lookup);
  if (snapshot.metadata.hasPendingWrites) {
    await firestoreModule.waitForPendingWrites(firestore);
    snapshot = await firestoreModule.getDocsFromServer(lookup);
  }
  if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
    throw codedError('unavailable', 'Game creation has not been confirmed.');
  }
  const document = snapshot.docs[0];
  return document ? gameFromSnapshot(id, document.data(), local.participants, uid, local.ratingsByUser[uid]) : null;
}

/** How long the list waits for a game's seats before showing the games that have them. */
const SEAT_WAIT_MS = 3000;
type SubscriptionError = (error: unknown) => void;

function listenerFailed(name: string, onError?: SubscriptionError) {
  return (error: unknown) => {
    reportError(`sync ${name}`, error);
    // A failed Firestore listener is terminal. The UI can now offer Retry
    // without silently replacing a valid local copy with an empty list.
    onError?.(error);
  };
}

/**
 * Games the player can read. Seats of a game that can still change on their own (live,
 * paused, or with an unanswered invitation) are listened to; a settled completed game only
 * changes seats together with its revision, organizer or memberIds, so its seats are read
 * once and again only when one of those changes. This keeps the cold start and the daily
 * reads small on the Spark quota.
 */
export async function subscribeRemoteGames(
  uid: string,
  onGames: (games: Game[]) => void,
  onError?: SubscriptionError,
  onConfirmed?: (game: Pick<Game, 'id' | 'organizerId' | 'revision' | 'status' | 'updatedAt'>) => void,
): Promise<() => void> {
  requireFirebase();
  const { firestore } = await modules();
  const gamesQuery = firestoreModule.query(
    firestoreModule.collection(firestore, 'games'),
    firestoreModule.where('memberIds', 'array-contains', uid),
  );
  const games = new Map<string, GameData>();
  // Keep object identity and the normalized tracker until one of this game's
  // inputs changes. Live counters should not rebuild every settled game.
  const rendered = new Map<string, Game>();
  const fail = listenerFailed('games', onError);
  const retryCounts = new Map<string, number>();
  const seats = new Map<string, GameParticipant[]>();
  const seatListeners = new Map<string, () => void>();
  // The document fields a settled game's seats were last read for.
  const seatSignatures = new Map<string, string>();
  const seatReads = new Set<string>();
  const ownScores = new Map<string, number | null>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  let waitingSince: number | null = null;
  let wakeScheduled = false;
  let stopped = false;

  const later = (delayMs: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!stopped) run();
    }, delayMs);
    timers.add(timer);
  };

  const retrySeats = (gameId: string, error: unknown, retry: () => void) => {
    if (stopped || !games.has(gameId)) return;
    const count = retryCounts.get(gameId) ?? 0;
    if (count >= 3) {
      fail(error);
      return;
    }
    retryCounts.set(gameId, count + 1);
    later(1500 * (2 ** count), () => { if (games.has(gameId) && !seatListeners.has(gameId)) retry(); });
  };

  const emitNow = () => {
    emitTimer = null;
    if (stopped) return;
    // Wait briefly for every game's seats, so a game does not flicker out of the list, but
    // never let one slow game hide all the others.
    if ([...games.keys()].some((gameId) => !seats.has(gameId))) {
      waitingSince ??= Date.now();
      const remaining = SEAT_WAIT_MS - (Date.now() - waitingSince);
      if (remaining > 0) {
        if (!wakeScheduled) {
          wakeScheduled = true;
          later(remaining, () => { wakeScheduled = false; scheduleEmit(); });
        }
        return;
      }
    } else {
      waitingSince = null;
    }
    const list: Game[] = [];
    for (const [gameId, data] of games) {
      let item = rendered.get(gameId);
      if (!item) {
        const participants = seats.get(gameId);
        if (!participants?.some((participant) => participant.userId === uid)) continue;
        item = gameFromSnapshot(gameId, data, participants, uid, ownScores.get(gameId) ?? undefined);
        rendered.set(gameId, item);
      }
      list.push(item);
    }
    onGames(list.sort((a, b) => b.playedAt - a.playedAt));
  };

  // Snapshots arrive in bursts at start-up: one list per burst, not one per document.
  function scheduleEmit() {
    if (stopped || emitTimer) return;
    emitTimer = setTimeout(emitNow, 16);
  }

  const seatSignature = (data: GameData) => JSON.stringify([
    data.revision ?? 1, data.organizerId ?? null, data.memberIds ?? [], data.privacyRevision ?? 0,
  ]);
  const isSettled = (gameId: string) => games.get(gameId)?.status === 'completed'
    && seats.has(gameId)
    && !(seats.get(gameId) ?? []).some((participant) => participant.response === 'pending'
      || (participant.userId && (participant.response === 'declined' || participant.response === 'detached')));

  const storeSeats = (gameId: string, documents: Array<{ id: string; data: () => unknown }>) => {
    rendered.delete(gameId);
    retryCounts.delete(gameId);
    seats.set(gameId, documents
      .map((document) => participantSnapshot(document.id, document.data()))
      .sort((a, b) => a.seat - b.seat));
  };

  const stopListening = (gameId: string) => {
    seatListeners.get(gameId)?.();
    seatListeners.delete(gameId);
  };

  const listenToSeats = (gameId: string) => {
    if (stopped || seatListeners.has(gameId)) return;
    seatListeners.set(gameId, firestoreModule.onSnapshot(
      firestoreModule.collection(firestore, 'games', gameId, 'participants'),
      (seatSnapshot) => {
        if (!seatSnapshot || stopped) return;
        storeSeats(gameId, seatSnapshot.docs);
        const data = games.get(gameId);
        if (data && isSettled(gameId)) {
          seatSignatures.set(gameId, seatSignature(data));
          stopListening(gameId);
        }
        scheduleEmit();
      },
      // A listener opened on a game that was just created offline is refused until the
      // server has the game; one on a game just left is refused for good. Retry while
      // the game is still listed, keeping its last known seats.
      (error) => {
        seatListeners.delete(gameId);
        retrySeats(gameId, error, () => listenToSeats(gameId));
      },
    ));
  };

  const readSeats = (gameId: string) => {
    const data = games.get(gameId);
    if (!data || seatReads.has(gameId)) return;
    seatReads.add(gameId);
    seatSignatures.set(gameId, seatSignature(data));
    void firestoreModule.getDocs(firestoreModule.collection(firestore, 'games', gameId, 'participants')).then((seatSnapshot) => {
      seatReads.delete(gameId);
      if (stopped || !games.has(gameId)) return;
      storeSeats(gameId, seatSnapshot.docs);
      // An unanswered invitation can be accepted at any time: listen until it is answered.
      if (!isSettled(gameId)) listenToSeats(gameId);
      else {
        // A correction or a new member that arrived while this read was in flight was skipped:
        // read again so the seats match the latest game.
        const latest = games.get(gameId);
        if (latest && seatSignatures.get(gameId) !== seatSignature(latest)) readSeats(gameId);
      }
      scheduleEmit();
    }).catch((error) => {
      seatReads.delete(gameId);
      seatSignatures.delete(gameId);
      retrySeats(gameId, error, () => readSeats(gameId));
    });
  };

  const loadOwnScore = (gameId: string) => {
    ownScores.set(gameId, null);
    void firestoreModule.getDoc(firestoreModule.doc(firestore, 'games', gameId, 'ratings', uid)).then((rating) => {
      if (stopped || !rating.exists() || !games.has(gameId)) return;
      rendered.delete(gameId);
      ownScores.set(gameId, Number(rating.data()?.score));
      scheduleEmit();
    }).catch((error) => {
      ownScores.delete(gameId);
      if (!stopped && games.has(gameId)) fail(error);
    });
  };

  let needsServerConfirmation = true;
  const unsubscribeGames = firestoreModule.onSnapshot(gamesQuery, { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot || stopped) return;
    // A local write (or a cold, cached snapshot) must not clear a pending
    // creation. Acknowledgments may change only metadata, with no new data.
    if (snapshot.metadata.fromCache) needsServerConfirmation = true;
    else if (onConfirmed) {
      const documents = needsServerConfirmation
        ? snapshot.docs
        : snapshot.docChanges({ includeMetadataChanges: true }).filter(({ type }) => type !== 'removed').map(({ doc }) => doc);
      for (const document of documents) {
        if (document.metadata.hasPendingWrites || document.metadata.fromCache) continue;
        const data = document.data();
        onConfirmed({
          id: document.id, organizerId: String(data.organizerId), revision: Number(data.revision),
          status: data.status as Game['status'], updatedAt: timestampMillis(data.updatedAt, 0) ?? 0,
        });
      }
      needsServerConfirmation = false;
    }
    const changes = snapshot.docChanges();
    if (!changes.length && (!snapshot.empty || snapshot.metadata.fromCache)) return;
    for (const { type, doc: gameSnapshot } of changes) {
      const gameId = gameSnapshot.id;
      rendered.delete(gameId);
      if (type === 'removed') {
        games.delete(gameId);
        seats.delete(gameId);
        seatSignatures.delete(gameId);
        ownScores.delete(gameId);
        retryCounts.delete(gameId);
        stopListening(gameId);
        continue;
      }
      const data = gameSnapshot.data() as GameData;
      const previous = games.get(gameId);
      games.set(gameId, data);
      if (data.status === 'completed' && Number(data.ratingCount) > 0
        && (!ownScores.has(gameId) || (!ownScores.get(gameId) && previous?.ratingCount !== data.ratingCount))) {
        loadOwnScore(gameId);
      }
      if (seatListeners.has(gameId)) {
        // A game that just ended with every seat answered no longer needs its listener: no
        // seat change would come to close it, so it would stay open for the whole session.
        if (isSettled(gameId)) {
          seatSignatures.set(gameId, seatSignature(data));
          stopListening(gameId);
        }
        // Otherwise the live listener already keeps these seats current.
        continue;
      }
      if (data.status !== 'completed') listenToSeats(gameId);
      else if (!seats.has(gameId) || seatSignatures.get(gameId) !== seatSignature(data)) readSeats(gameId);
    }
    scheduleEmit();
  }, (error) => { if (!stopped) fail(error); });

  return () => {
    stopped = true;
    unsubscribeGames();
    if (emitTimer) clearTimeout(emitTimer);
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
    seatListeners.forEach((unsubscribe) => unsubscribe());
    seatListeners.clear();
  };
}

export async function subscribeRemoteGameCorrections(gameId: string, onCorrections: (corrections: GameCorrection[]) => void, onError?: SubscriptionError): Promise<() => void> {
  requireFirebase();
  const { firestoreModule, firestore } = await modules();
  const revisionsQuery = firestoreModule.query(
    firestoreModule.collection(firestore, 'games', gameId, 'revisions'),
    firestoreModule.orderBy('revision', 'desc'),
  );
  return firestoreModule.onSnapshot(revisionsQuery, (snapshot) => {
    // Keep the last usable data when a listener reports an error.
    if (!snapshot) return;
    onCorrections(snapshot.docs
      .map((document) => correctionSnapshot(document.id, document.data()))
      .filter((correction): correction is GameCorrection => correction !== null));
  }, listenerFailed('corrections', onError));
}

export async function subscribeRemoteGuests(uid: string, onGuests: (guests: GuestPlayer[]) => void, onError?: SubscriptionError): Promise<() => void> {
  requireFirebase();
  const { firestoreModule, firestore } = await modules();
  return firestoreModule.onSnapshot(firestoreModule.collection(firestore, `users/${uid}/guests`), (snapshot) => {
    // RNFirebase may deliver a null snapshot alongside a transient listener error.
    if (!snapshot) return;
    onGuests(snapshot.docs.map((document) => {
      const data = document.data();
      return { id: document.id, displayName: String(data.displayName ?? ''), createdAt: timestampMillis(data.createdAt, Date.now()) ?? Date.now() };
    }));
  }, listenerFailed('guests', onError));
}

const NOTIFICATION_KINDS: readonly Notification['kind'][] = ['friendRequest', 'gameInvite', 'ratingReminder', 'gameUpdated'];

export async function subscribeRemoteNotifications(uid: string, locale: AppLocale, onNotifications: (notifications: Notification[]) => void, onError?: SubscriptionError): Promise<() => void> {
  requireFirebase();
  const { firestoreModule, firestore } = await modules();
  // Notices carry only their kind (firestore.rules refuses a title or body): the text is the reader's.
  const translate = i18n.getFixedT(locale);
  return firestoreModule.onSnapshot(firestoreModule.collection(firestore, `users/${uid}/notifications`), (snapshot) => {
    if (!snapshot) return;
    onNotifications(snapshot.docs.map((document) => {
      const data = document.data();
      const kind = data.kind as Notification['kind'];
      return {
        id: document.id,
        kind,
        title: typeof data.title === 'string' ? data.title : 'RoundTale',
        body: typeof data.body === 'string' ? data.body : NOTIFICATION_KINDS.includes(kind) ? translate(`notifications.kinds.${kind}`) : '',
        createdAt: timestampMillis(data.createdAt, Date.now()) ?? Date.now(),
        readAt: timestampMillis(data.readAt, null),
        targetId: typeof data.targetId === 'string' ? data.targetId : null,
      };
    }).sort((a, b) => b.createdAt - a.createdAt));
  }, listenerFailed('notifications', onError));
}

type PublicProfile = Pick<Friend, 'handle' | 'displayName' | 'photoUrl'>;
const PROFILE_CACHE_MS = 10 * 60 * 1000;

export async function subscribeRemoteFriends(uid: string, onFriends: (friends: Friend[]) => void, onError?: SubscriptionError): Promise<() => void> {
  requireFirebase();
  const { firestoreModule, firestore } = await modules();
  const lists: Record<'accepted' | 'incoming' | 'outgoing', Friend[]> = { accepted: [], incoming: [], outgoing: [] };
  // Each snapshot resolves its profiles asynchronously: only the latest one may land.
  const versions = { accepted: 0, incoming: 0, outgoing: 0 };
  const profiles = new Map<string, { at: number; profile: Promise<PublicProfile> }>();
  let stopped = false;

  const emit = () => {
    if (stopped) return;
    // A friend is listed once; an accepted friendship wins over a stale pending request.
    const seen = new Set<string>();
    onFriends([...lists.accepted, ...lists.incoming, ...lists.outgoing].filter((friend) => {
      if (seen.has(friend.uid)) return false;
      seen.add(friend.uid);
      return true;
    }));
  };

  const unavailable = (): PublicProfile => ({ handle: '', displayName: i18n.t('games.player'), photoUrl: null });
  const profileFor = (friendUid: string): Promise<PublicProfile> => {
    const cached = profiles.get(friendUid);
    if (cached && Date.now() - cached.at < PROFILE_CACHE_MS) return cached.profile;
    const profile = firestoreModule.getDoc(firestoreModule.doc(firestore, 'profiles', friendUid)).then((snapshot) => {
      const data = snapshot.data();
      if (!data?.handle || !data.displayName || data.displayName === friendUid) return unavailable();
      return { handle: String(data.handle), displayName: String(data.displayName), photoUrl: null };
    }).catch(() => {
      // One unreadable profile must not hide the whole list; it is read again next time.
      profiles.delete(friendUid);
      return unavailable();
    });
    profiles.set(friendUid, { at: Date.now(), profile });
    return profile;
  };

  type FriendDocument = { id: string; data: () => Record<string, unknown> };
  const watch = (key: keyof typeof lists, source: ReturnType<typeof firestoreModule.query>, toFriend: (document: FriendDocument) => Promise<Friend>) => (
    firestoreModule.onSnapshot(source, (snapshot) => {
      // RNFirebase may deliver a null snapshot alongside a transient listener error.
      if (!snapshot || stopped) return;
      const version = ++versions[key];
      void Promise.all(snapshot.docs.map((document) => toFriend(document as FriendDocument))).then((friends) => {
        if (stopped || version !== versions[key]) return;
        lists[key] = friends;
        emit();
      });
    }, listenerFailed(`friends (${key})`, onError))
  );

  const unsubscribeAccepted = watch('accepted', firestoreModule.query(firestoreModule.collection(firestore, `users/${uid}/friends`)), async (document) => (
    { uid: document.id, ...(await profileFor(document.id)), status: 'accepted' as const }
  ));
  const unsubscribeIncoming = watch('incoming', firestoreModule.query(firestoreModule.collection(firestore, 'friendRequests'), firestoreModule.where('toUid', '==', uid), firestoreModule.where('status', '==', 'pending')), async (document) => {
    const otherUid = String(document.data().fromUid);
    return { uid: otherUid, ...(await profileFor(otherUid)), status: 'pending' as const, direction: 'incoming' as const, requestId: document.id };
  });
  const unsubscribeOutgoing = watch('outgoing', firestoreModule.query(firestoreModule.collection(firestore, 'friendRequests'), firestoreModule.where('fromUid', '==', uid), firestoreModule.where('status', '==', 'pending')), async (document) => {
    const otherUid = String(document.data().toUid);
    return { uid: otherUid, ...(await profileFor(otherUid)), status: 'pending' as const, direction: 'outgoing' as const, requestId: document.id };
  });
  return () => {
    stopped = true;
    unsubscribeAccepted();
    unsubscribeIncoming();
    unsubscribeOutgoing();
  };
}

/**
 * Reports the Firebase session: `null` when signed out, revoked or deleted.
 * The first call happens once Firebase has restored any persisted session.
 */
export async function subscribeFirebaseSession(onSession: (uid: string | null) => void): Promise<() => void> {
  requireFirebase();
  const { authModule, auth } = await modules();
  return authModule.onAuthStateChanged(auth, (user) => onSession(user?.uid ?? null));
}

export async function currentFirebaseUid(): Promise<string | null> {
  if (!firebaseEnabled) return null;
  const { auth } = await modules();
  return auth.currentUser?.uid ?? null;
}

/** The signed-in account, read from Firebase Auth rather than from navigation params. */
export async function currentFirebaseIdentity(): Promise<FirebaseIdentity | null> {
  if (!firebaseEnabled) return null;
  const { auth } = await modules();
  return auth.currentUser ? identityFromUser(auth.currentUser) : null;
}

/**
 * Asks Firebase whether the restored session still exists. A deleted or
 * disabled account signs out locally, which `subscribeFirebaseSession` reports.
 */
export async function verifyFirebaseSession(): Promise<void> {
  if (!firebaseEnabled) return;
  const { authModule, auth } = await modules();
  const user = auth.currentUser;
  if (!user) return;
  try {
    await authModule.reload(user);
  } catch (error) {
    // A failed refresh for a previous session must not sign out the new one.
    if (auth.currentUser?.uid !== user.uid) return;
    const code = (error as { code?: unknown })?.code;
    if (code === 'auth/user-not-found' || code === 'auth/user-disabled' || code === 'auth/user-token-expired' || code === 'auth/invalid-user-token') {
      await authModule.signOut(auth).catch(() => undefined);
    }
  }
}

export async function signOutFirebase(): Promise<void> {
  if (!firebaseEnabled) return;
  const { authModule, auth } = await modules();
  if (!auth.currentUser) return;
  await authModule.signOut(auth);
}

/** Asks the person for their password before an account deletion; `null` cancels. */
export type PasswordPrompt = () => Promise<string | null>;

/**
 * Firebase only deletes an account after a recent sign-in, so deletion starts with one.
 * Returns the Apple authorization code, which revokes the Sign in with Apple token.
 */
async function reauthenticateForDeletion(askPassword: PasswordPrompt): Promise<string | null> {
  const { auth } = await modules();
  const user = requireUser(auth);
  // An anonymous account has nothing to sign in again with.
  if (user.isAnonymous) return null;
  const providers = user.providerData.map((provider) => provider.providerId);
  if (providers.includes('apple.com') && Platform.OS === 'ios') {
    const authorization = await appleAuthorization();
    await authModule.reauthenticateWithCredential(user, authorization.credential);
    return authorization.authorizationCode;
  }
  if (providers.includes('google.com')) {
    await authModule.reauthenticateWithCredential(user, await googleCredential());
    return null;
  }
  const password = await askPassword();
  if (password === null) throw new AuthCancelledError();
  await authModule.reauthenticateWithCredential(user, authModule.EmailAuthProvider.credential(user.email ?? '', password));
  return null;
}

async function commitInChunks(firestore: Firestore, writes: Array<(batch: WriteBatch) => void>): Promise<void> {
  for (let index = 0; index < writes.length; index += BATCH_LIMIT) {
    const batch = firestoreModule.writeBatch(firestore);
    writes.slice(index, index + BATCH_LIMIT).forEach((write) => write(batch));
    await batch.commit();
  }
}

function erasedSeat() {
  return {
    userId: null, kind: 'guest', displayName: '', response: 'detached',
    anonymizedAt: firestoreModule.serverTimestamp(),
  };
}

// The old clients removed the UID from memberIds on refusal or detachment.
// Those seats, ratings and corrections may also outlive their game. Only the
// deleting account can enumerate its own remaining records. The server must
// confirm an empty result: an empty local cache is not evidence of erasure.
async function eraseRemainingContributions(firestore: Firestore, uid: string): Promise<void> {
  for (const [group, field] of [
    ['participants', 'userId'], ['ratings', 'uid'], ['revisions', 'correctedByUid'],
  ] as const) {
    const ownRecords = firestoreModule.query(
      firestoreModule.collectionGroup(firestore, group),
      firestoreModule.where(field, '==', uid),
      firestoreModule.limit(BATCH_LIMIT),
    );
    // Each commit removes its page from the query, including on a retry.
    while (true) {
      const records = await firestoreModule.getDocsFromServer(ownRecords);
      if (records.empty) break;
      const batch = firestoreModule.writeBatch(firestore);
      for (const record of records.docs) {
        if (group === 'ratings') batch.delete(record.ref);
        else if (group === 'revisions') batch.update(record.ref, { correctedByUid: null });
        else batch.update(record.ref, erasedSeat());
      }
      await batch.commit();
    }
  }
}

/** Anonymizes, hands over or deletes every game the account can read. */
async function releaseGames(firestore: Firestore, uid: string): Promise<void> {
  const games = await firestoreModule.getDocsFromServer(firestoreModule.query(
    firestoreModule.collection(firestore, 'games'),
    firestoreModule.where('memberIds', 'array-contains', uid),
  ));
  for (const gameSnapshot of games.docs) {
    const game = gameSnapshot.data() as { organizerId?: string; memberIds?: string[] };
    const gameRef = gameSnapshot.ref;
    const ownSeatId = `${gameSnapshot.id}-${uid}`;
    const participants = await firestoreModule.getDocsFromServer(firestoreModule.collection(gameRef, 'participants'));
    const seats = participants.docs.map((document) => ({ ref: document.ref, id: document.id, ...(document.data() as Partial<GameParticipant>) }));
    const ownSeat = seats.find((seat) => seat.id === ownSeatId && seat.userId === uid);
    const anonymize = (batch: WriteBatch) => {
      if (ownSeat) batch.update(ownSeat.ref, erasedSeat());
    };

    if (game.organizerId !== uid) {
      const batch = firestoreModule.writeBatch(firestore);
      anonymize(batch);
      batch.update(gameRef, { memberIds: firestoreModule.arrayRemove(uid), updatedAt: Date.now() });
      await batch.commit();
      continue;
    }

    const successor = seats
      .filter((seat) => seat.response === 'accepted' && typeof seat.userId === 'string' && seat.userId !== uid && game.memberIds?.includes(seat.userId))
      .sort((left, right) => Number(left.seat ?? 0) - Number(right.seat ?? 0))[0];
    if (successor) {
      const batch = firestoreModule.writeBatch(firestore);
      batch.update(gameRef, { organizerId: successor.userId, memberIds: firestoreModule.arrayRemove(uid), updatedAt: Date.now() });
      batch.update(successor.ref, { response: 'organizer' });
      anonymize(batch);
      await batch.commit();
      continue;
    }

    // Nobody else confirmed this game: it leaves with its organizer.
    if ((game.memberIds ?? []).some((member) => member !== uid)) {
      await firestoreModule.updateDoc(gameRef, { memberIds: [uid], updatedAt: Date.now() });
    }
    const revisions = await firestoreModule.getDocsFromServer(firestoreModule.collection(gameRef, 'revisions'));
    await commitInChunks(firestore, [
      ...participants.docs.map((document) => (batch: WriteBatch) => batch.delete(document.ref)),
      ...revisions.docs.map((document) => (batch: WriteBatch) => batch.delete(document.ref)),
    ]);
    await firestoreModule.deleteDoc(gameRef);
  }
}

/**
 * Deletes the signed-in account and its data from the app itself (Spark plan, no
 * server). Every step tolerates a previous interrupted attempt, so it can be retried.
 */
export async function deleteFirebaseAccount(askPassword: PasswordPrompt, onMarked?: () => void, onDataErased?: () => void): Promise<void> {
  requireFirebase();
  const { firestore, auth } = await modules();
  const user = requireUser(auth);
  const uid = user.uid;
  const appleAuthorizationCode = await reauthenticateForDeletion(askPassword);
  if (requireUser(auth).uid !== uid) throw codedError('unauthenticated', 'The active account changed.');

  // Apple requires apps to revoke the Sign in with Apple token of a deleted account. Its
  // authorization code expires within minutes, so it is used before the long clean-up;
  // if it fails, nothing has been deleted yet.
  if (appleAuthorizationCode) await authModule.revokeToken(auth, appleAuthorizationCode);

  // The deletion marker comes first: the rules only let a player anonymize their seats and
  // remove their ratings and refused friend requests once it exists, and it never goes.
  const markerRef = firestoreModule.doc(firestore, 'deletedAccounts', uid);
  const marker = await firestoreModule.getDocFromServer(markerRef);
  if (!marker.exists()) await firestoreModule.setDoc(markerRef, { deletedAt: firestoreModule.serverTimestamp() });

  onMarked?.();

  // Revoke invitations before enumerating games. Blocked and deleting users
  // cannot become friends, so a new game cannot race the final cleanup.
  const [friends, requestsFrom, requestsTo, guests, blocked] = await Promise.all([
    firestoreModule.getDocsFromServer(firestoreModule.collection(firestore, `users/${uid}/friends`)),
    firestoreModule.getDocsFromServer(firestoreModule.query(firestoreModule.collection(firestore, 'friendRequests'), firestoreModule.where('fromUid', '==', uid))),
    firestoreModule.getDocsFromServer(firestoreModule.query(firestoreModule.collection(firestore, 'friendRequests'), firestoreModule.where('toUid', '==', uid))),
    firestoreModule.getDocsFromServer(firestoreModule.collection(firestore, `users/${uid}/guests`)),
    firestoreModule.getDocsFromServer(firestoreModule.collection(firestore, `users/${uid}/blocked`)),
  ]);
  await commitInChunks(firestore, [
    ...friends.docs.flatMap((friend) => [
      (batch: WriteBatch) => batch.delete(friend.ref),
      (batch: WriteBatch) => batch.delete(firestoreModule.doc(firestore, `users/${friend.id}/friends/${uid}`)),
    ]),
    ...[...requestsFrom.docs, ...requestsTo.docs].map((request) => (batch: WriteBatch) => batch.delete(request.ref)),
    ...guests.docs.map((guest) => (batch: WriteBatch) => batch.delete(guest.ref)),
    ...blocked.docs.map((entry) => (batch: WriteBatch) => batch.delete(entry.ref)),
  ]);

  await releaseGames(firestore, uid);
  await eraseRemainingContributions(firestore, uid);
  const notifications = await firestoreModule.getDocsFromServer(firestoreModule.collection(firestore, `users/${uid}/notifications`));
  await commitInChunks(firestore, notifications.docs.map((notice) => (batch: WriteBatch) => batch.delete(notice.ref)));

  // The public profile and its handle go last: an interrupted deletion leaves a working
  // profile behind, and trying again picks up where it stopped.
  const profileRef = firestoreModule.doc(firestore, 'profiles', uid);
  const profile = await firestoreModule.getDocFromServer(profileRef);
  const handle = profile.data()?.handle;
  const profileBatch = firestoreModule.writeBatch(firestore);
  if (typeof handle === 'string' && handle) {
    const handleRef = firestoreModule.doc(firestore, 'handles', handle);
    const handleDoc = await firestoreModule.getDocFromServer(handleRef);
    if (handleDoc.data()?.uid === uid) profileBatch.delete(handleRef);
  }
  if (profile.exists()) profileBatch.delete(profileRef);
  if (profile.exists() || handle) await profileBatch.commit();

  // Never claim deletion succeeded while an Auth record still exists, even
  // for anonymous accounts. Keep the session available for a retry.
  if (requireUser(auth).uid !== uid) throw codedError('unauthenticated', 'The active account changed.');
  onDataErased?.();
  await authModule.deleteUser(user);
}
