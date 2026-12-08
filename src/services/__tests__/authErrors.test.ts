import { authErrorKey, friendRequestFailure, isAuthCancellation } from '@/services/firebase/authErrors';

describe('authErrorKey', () => {
  test.each([
    ['auth/wrong-password', 'auth.errors.wrongCredentials'],
    ['auth/invalid-credential', 'auth.errors.wrongCredentials'],
    ['auth/user-not-found', 'auth.errors.wrongCredentials'],
    ['auth/email-already-in-use', 'auth.errors.emailInUse'],
    ['auth/weak-password', 'auth.errors.weakPassword'],
    ['auth/invalid-email', 'auth.errors.invalidEmail'],
    ['auth/network-request-failed', 'auth.errors.network'],
    ['auth/too-many-requests', 'auth.errors.tooManyRequests'],
    ['auth/user-disabled', 'auth.errors.userDisabled'],
    ['auth/account-exists-with-different-credential', 'auth.errors.otherProvider'],
    ['auth/credential-already-in-use', 'auth.errors.alreadyLinked'],
    ['auth/provider-already-linked', 'auth.errors.alreadyLinked'],
    ['auth/operation-not-allowed', 'auth.errors.providerDisabled'],
  ])('maps %s', (code, key) => {
    expect(authErrorKey({ code })).toBe(key);
  });

  test('falls back to the generic message', () => {
    expect(authErrorKey(new Error('boom'))).toBe('auth.error');
    expect(authErrorKey(null)).toBe('auth.error');
  });
});

describe('isAuthCancellation', () => {
  test('recognizes Apple and Google cancellations', () => {
    expect(isAuthCancellation({ code: 'ERR_REQUEST_CANCELED' })).toBe(true);
    expect(isAuthCancellation({ code: 'SIGN_IN_CANCELLED' })).toBe(true);
    const cancelled = new Error('Sign-in cancelled.');
    cancelled.name = 'AuthCancelledError';
    expect(isAuthCancellation(cancelled)).toBe(true);
  });

  test('does not hide real failures', () => {
    expect(isAuthCancellation({ code: 'auth/network-request-failed' })).toBe(false);
    expect(isAuthCancellation(new Error('boom'))).toBe(false);
  });
});

describe('friendRequestFailure', () => {
  test('maps callable error codes with or without the functions prefix', () => {
    expect(friendRequestFailure({ code: 'functions/not-found' })).toBe('notFound');
    expect(friendRequestFailure({ code: 'not-found' })).toBe('notFound');
    expect(friendRequestFailure({ code: 'functions/failed-precondition' })).toBe('self');
    expect(friendRequestFailure({ code: 'functions/unavailable' })).toBe('network');
    expect(friendRequestFailure({ code: 'functions/internal' })).toBe('failed');
  });
});
