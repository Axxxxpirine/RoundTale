import { Platform } from 'react-native';
import mobileAds, { AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, TestIds, type AdsConsentInfo } from 'react-native-google-mobile-ads';

import { useMonetizationStore } from '@/store/useMonetizationStore';

/** AdMob banner unit "RoundTale Bannière onglets" (public: it ships inside the app anyway). */
const RELEASE_BANNER_UNIT_ID = 'ca-app-pub-5297935931057062/5084752705';

/**
 * Development builds always use Google's test unit: tapping or loading real ads from
 * a development build can get the AdMob account suspended.
 */
export const BANNER_UNIT_ID: string | null = __DEV__ ? TestIds.ADAPTIVE_BANNER : RELEASE_BANNER_UNIT_ID;

/**
 * RoundTale only asks for non-personalized ads: no App Tracking Transparency prompt,
 * no advertising identifier, and a simpler privacy story for a free fan project.
 */
export const AD_REQUEST_OPTIONS = { requestNonPersonalizedAdsOnly: true } as const;

let starting: Promise<void> | null = null;
let initialized = false;
let consentUpdated = false;

function applyConsent(info: AdsConsentInfo) {
  useMonetizationStore.getState().setPrivacyOptionsRequired(
    info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
  );
  return info.canRequestAds;
}

/**
 * Devices that always get Google test ads, even with the release unit: the developer's own
 * iPhone, so testing never clicks on real ads. Ids are printed by the SDK in the device log
 * ("To get test ads on this device") and can change after reinstalling the app.
 */
const TEST_DEVICE_IDS = [
  ...(process.env.EXPO_PUBLIC_ADMOB_TEST_DEVICE_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean),
  'db9f2d0724994c09fa7600aba8046b41', // Joey's iPhone 15 Pro Max, TestFlight install
  '3a88a21d09b0aa4925896798c9e14c71', // Same iPhone, development-signed install from Xcode
  '0c8c52520be9d96fc5eb2456f3fbc9e3', // Same iPhone, App Store install (1.0.1)
];

async function initializeSdk() {
  if (!initialized) {
    await mobileAds().setRequestConfiguration({ testDeviceIdentifiers: TEST_DEVICE_IDS });
    await mobileAds().initialize();
    initialized = true;
  }
  if (!useMonetizationStore.getState().adsRemoved) useMonetizationStore.getState().setAdsReady(true);
}

/**
 * Gathers UMP consent (shown only where the law requires it), then starts the
 * Mobile Ads SDK. Nothing happens once "Remove ads" is owned.
 */
export function startAds(): Promise<void> {
  if (Platform.OS !== 'ios' || !BANNER_UNIT_ID) return Promise.resolve();
  if (useMonetizationStore.getState().adsReady) return Promise.resolve();
  if (useMonetizationStore.getState().adsRemoved) {
    return AdsConsent.getConsentInfo().then((info) => { applyConsent(info); }).catch(() => undefined);
  }
  if (starting) return starting;
  starting = (async () => {
    let canRequestAds = false;
    try {
      canRequestAds = applyConsent(await AdsConsent.gatherConsent());
      consentUpdated = true;
    } catch {
      consentUpdated = false;
      // Offline or form unavailable: a consent given in a previous session still counts.
      const previous = await AdsConsent.getConsentInfo().catch(() => null);
      canRequestAds = previous ? applyConsent(previous) : false;
    }
    if (canRequestAds && !useMonetizationStore.getState().adsRemoved) await initializeSdk();
  })().catch(() => undefined).finally(() => { starting = null; });
  return starting;
}

/** Lets people change their ad privacy choices (required by UMP where consent applies). */
export async function showAdPrivacyOptions(): Promise<void> {
  if (starting) await starting;
  // A purchase or an offline start can leave only cached consent this session.
  if (!consentUpdated) {
    await AdsConsent.requestInfoUpdate();
    consentUpdated = true;
  }
  const info = await AdsConsent.showPrivacyOptionsForm();
  // React may batch false -> true. Force the next banner to request a new ad.
  useMonetizationStore.setState((state) => ({ adsReady: false, consentVersion: state.consentVersion + 1 }));
  if (applyConsent(info) && !useMonetizationStore.getState().adsRemoved) await initializeSdk();
}
