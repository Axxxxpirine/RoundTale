jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ left: 0, right: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-google-mobile-ads', () => {
  const sdk = { initialize: jest.fn(), setRequestConfiguration: jest.fn() };
  const info = { canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' };
  return {
    __esModule: true,
    default: () => sdk,
    TestIds: { ADAPTIVE_BANNER: 'test' },
    AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
    AdsConsent: {
      requestInfoUpdate: jest.fn(async () => info),
      getConsentInfo: jest.fn(async () => info),
      gatherConsent: jest.fn(async () => info),
      showPrivacyOptionsForm: jest.fn(async () => info),
    },
  };
});

import { act, renderHook } from '@testing-library/react-native';
import { useBannerSlot } from '@/components/ui/AdBanner';
import mobileAds, { AdsConsent } from 'react-native-google-mobile-ads';
import { useMonetizationStore } from '@/store/useMonetizationStore';
import { showAdPrivacyOptions, startAds } from '../ads';

const state = useMonetizationStore.getState;
beforeEach(() => {
  jest.clearAllMocks();
  useMonetizationStore.setState({ adsRemoved: false, adsReady: false, consentVersion: 0 });
});

test('paid users can reopen privacy choices without initializing ads', async () => {
  state().setAdsRemoved(true);
  await startAds();
  expect(state().privacyOptionsRequired).toBe(true);
  await showAdPrivacyOptions();
  expect(jest.mocked(AdsConsent.requestInfoUpdate).mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(AdsConsent.showPrivacyOptionsForm).mock.invocationCallOrder[0]!,
  );
  expect(AdsConsent.gatherConsent).not.toHaveBeenCalled();
  expect(mobileAds().initialize).not.toHaveBeenCalled();
  expect(state().adsReady).toBe(false);
});

test('reopening cached choices after an offline start refreshes UMP first', async () => {
  jest.mocked(AdsConsent.gatherConsent).mockRejectedValueOnce(new Error('offline'));
  await startAds();
  expect(state().adsReady).toBe(true);
  await showAdPrivacyOptions();
  expect(jest.mocked(AdsConsent.requestInfoUpdate).mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(AdsConsent.showPrivacyOptionsForm).mock.invocationCallOrder[0]!,
  );
});

test('a failed consent request can be retried and changed options invalidate the old banner', async () => {
  jest.mocked(AdsConsent.gatherConsent).mockRejectedValueOnce(new Error('offline'));
  jest.mocked(AdsConsent.getConsentInfo).mockRejectedValueOnce(new Error('no cache'));
  await startAds();
  expect(state().adsReady).toBe(false);
  await startAds();
  expect(state().adsReady).toBe(true);
  await showAdPrivacyOptions();
  expect(state().consentVersion).toBe(1);
  expect(state().adsReady).toBe(true);
});

test('a consent change retries an unfilled banner at the same width', async () => {
  await startAds();
  const { result, unmount } = await renderHook(useBannerSlot);
  expect(result.current).toBeTruthy();
  await act(async () => { result.current!.onFailure(); });
  expect(result.current).toBeNull();
  await act(async () => { await showAdPrivacyOptions(); });
  expect(result.current).toBeTruthy();
  await unmount();
});
