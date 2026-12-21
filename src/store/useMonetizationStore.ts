import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Ads and the "Remove ads" purchase belong to the Apple ID, not to a RoundTale account:
 * this store survives sign-out and account deletion, unlike `useAppStore`'s session.
 */
interface MonetizationState {
  /** The "Remove ads" purchase is owned (persisted; confirmed again by the App Store at launch). */
  adsRemoved: boolean;
  /** Consent gathered and the Mobile Ads SDK initialized: banners may load. */
  adsReady: boolean;
  consentVersion: number;
  /** The UMP consent rules require a way to change ad privacy choices (Europe, UK, Switzerland). */
  privacyOptionsRequired: boolean;
  /** Localized App Store price of the purchase, once fetched. */
  removeAdsPrice: string | null;
  setAdsRemoved: (adsRemoved: boolean) => void;
  setAdsReady: (adsReady: boolean) => void;
  setPrivacyOptionsRequired: (required: boolean) => void;
  setRemoveAdsPrice: (price: string | null) => void;
}

export const useMonetizationStore = create<MonetizationState>()(
  persist(
    (set) => ({
      adsRemoved: false,
      adsReady: false,
      consentVersion: 0,
      privacyOptionsRequired: false,
      removeAdsPrice: null,
      setAdsRemoved: (adsRemoved) => set({ adsRemoved }),
      setAdsReady: (adsReady) => set({ adsReady }),
      setPrivacyOptionsRequired: (privacyOptionsRequired) => set({ privacyOptionsRequired }),
      setRemoveAdsPrice: (removeAdsPrice) => set({ removeAdsPrice }),
    }),
    {
      name: '@roundtale/monetization-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ adsRemoved: state.adsRemoved }),
    },
  ),
);
