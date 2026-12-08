/**
 * Maps Firebase Auth and callable-function failures to translation keys.
 * Kept free of native imports so it can be unit tested.
 */

export type AuthErrorKey =
  | 'auth.errors.wrongCredentials'
  | 'auth.errors.emailInUse'
  | 'auth.errors.weakPassword'
  | 'auth.errors.invalidEmail'
  | 'auth.errors.network'
  | 'auth.errors.tooManyRequests'
  | 'auth.errors.userDisabled'
  | 'auth.errors.otherProvider'
  | 'auth.errors.providerDisabled'
  | 'auth.errors.alreadyLinked'
  | 'auth.error';

export type FriendRequestFailure = 'notFound' | 'self' | 'network' | 'failed';

function errorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const { code } = error as { code: unknown };
  return typeof code === 'string' ? code : null;
}

/** True when the person dismissed the Apple or Google sheet themselves. */
export function isAuthCancellation(error: unknown): boolean {
  if (error instanceof Error && error.name === 'AuthCancelledError') return true;
  const code = errorCode(error);
  // expo-apple-authentication and older Google Sign-In versions report cancellation as a code.
  return code === 'ERR_REQUEST_CANCELED' || code === 'SIGN_IN_CANCELLED' || code === '-5' || code === '12501';
}

export function authErrorKey(error: unknown): AuthErrorKey {
  switch (errorCode(error)) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/user-not-found':
      return 'auth.errors.wrongCredentials';
    case 'auth/email-already-in-use':
      return 'auth.errors.emailInUse';
    case 'auth/weak-password':
      return 'auth.errors.weakPassword';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'auth.errors.invalidEmail';
    case 'auth/network-request-failed':
      return 'auth.errors.network';
    case 'auth/too-many-requests':
      return 'auth.errors.tooManyRequests';
    case 'auth/user-disabled':
      return 'auth.errors.userDisabled';
    // The sign-in method is not enabled in the Firebase project.
    case 'auth/operation-not-allowed':
      return 'auth.errors.providerDisabled';
    case 'auth/account-exists-with-different-credential':
      return 'auth.errors.otherProvider';
    // Linking a guest: this Apple, Google or email identity already has its own account.
    case 'auth/credential-already-in-use':
    case 'auth/provider-already-linked':
      return 'auth.errors.alreadyLinked';
    default:
      return 'auth.error';
  }
}

/** Callable errors arrive as `functions/not-found` or plain `not-found` depending on the SDK. */
export function friendRequestFailure(error: unknown): FriendRequestFailure {
  const code = errorCode(error)?.replace(/^functions\//, '');
  switch (code) {
    case 'not-found':
      return 'notFound';
    case 'failed-precondition':
      return 'self';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'network';
    default:
      return 'failed';
  }
}
