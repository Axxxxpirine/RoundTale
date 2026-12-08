/** Codes of failures that only mean "offline" or "try later": not worth a report. */
const EXPECTED_CODES = ['unavailable', 'network-request-failed', 'deadline-exceeded', 'cancelled'];

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : '';
}

/**
 * Reports an error the app recovered from (a sync that failed, a rejected write) as a
 * Crashlytics non-fatal in release builds, so silent failures show up in the console.
 * Development builds only log it.
 */
export function reportError(action: string, error: unknown): void {
  if (__DEV__) {
    console.warn(`[RoundTale] ${action} failed`, error);
    return;
  }
  if (EXPECTED_CODES.some((code) => errorCode(error).endsWith(code))) return;
  try {
    // Loaded lazily: the native module is only needed when something actually went wrong.
    const { getCrashlytics, log, recordError } = require('@react-native-firebase/crashlytics') as typeof import('@react-native-firebase/crashlytics');
    const crashlytics = getCrashlytics();
    log(crashlytics, `${action} failed${errorCode(error) ? ` (${errorCode(error)})` : ''}`);
    recordError(crashlytics, error instanceof Error ? error : new Error(String(error)), action);
  } catch {
    // Reporting must never break the app.
  }
}
