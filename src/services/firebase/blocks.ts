import * as db from '@react-native-firebase/firestore';
import { getAuthenticatedFirestore } from './client';

export interface BlockedUser {
  uid: string;
  displayName: string;
}

export async function subscribeBlockedUsers(uid: string, update: (users: BlockedUser[]) => void, onError: (error: unknown) => void) {
  const firestore = await getAuthenticatedFirestore(uid);
  return db.onSnapshot(db.collection(firestore, 'users', uid, 'blocked'), (snapshot) => {
    if (!snapshot) return;
    update(snapshot.docs.map((item) => ({ uid: item.id, displayName: String(item.data().displayName) })));
  }, onError);
}

export async function saveBlock(uid: string, other: BlockedUser) {
  const firestore = await getAuthenticatedFirestore(uid);
  const requests = await Promise.all([uid + '_' + other.uid, other.uid + '_' + uid].map((id) =>
    db.getDoc(db.doc(firestore, 'friendRequests', id))));
  // The rules require both friendship mirrors to disappear atomically with the block.
  const batch = db.writeBatch(firestore);
  batch.set(db.doc(firestore, 'users', uid, 'blocked', other.uid), { ...other, createdAt: db.serverTimestamp() });
  batch.delete(db.doc(firestore, 'users', uid, 'friends', other.uid));
  batch.delete(db.doc(firestore, 'users', other.uid, 'friends', uid));
  requests.forEach((request) => {
    if (!request.exists()) return;
    const data = request.data();
    if (data?.fromUid !== uid || data.status !== 'declined') batch.delete(request.ref);
  });
  await batch.commit();
}

export async function removeBlock(uid: string, otherUid: string) {
  const firestore = await getAuthenticatedFirestore(uid);
  await db.deleteDoc(db.doc(firestore, 'users', uid, 'blocked', otherUid));
}
