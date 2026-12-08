import { Platform } from 'react-native';
import {
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  isUserCancelledError,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases as restoreStorePurchases,
  type Purchase,
} from 'expo-iap';

import { useMonetizationStore } from '@/store/useMonetizationStore';

/** Non-consumable product to create in App Store Connect with exactly this id. */
export const REMOVE_ADS_PRODUCT_ID = 'ch.joey.roundtale.removeads';

export type PurchaseOutcome = 'purchased' | 'cancelled' | 'failed';

let connecting: Promise<boolean> | null = null;
let pending: ((outcome: PurchaseOutcome) => void) | null = null;

function settle(outcome: PurchaseOutcome) {
  pending?.(outcome);
  pending = null;
}

async function grant(purchase: Purchase) {
  if (purchase.productId !== REMOVE_ADS_PRODUCT_ID) return;
  useMonetizationStore.getState().setAdsRemoved(true);
  useMonetizationStore.getState().setAdsReady(false);
  // StoreKit replays unfinished transactions on every launch until they are finished.
  await finishTransaction({ purchase, isConsumable: false }).catch(() => undefined);
  settle('purchased');
}

function connect(): Promise<boolean> {
  if (Platform.OS !== 'ios') return Promise.resolve(false);
  if (connecting) return connecting;
  connecting = (async () => {
    await initConnection();
    purchaseUpdatedListener((purchase) => { void grant(purchase); });
    purchaseErrorListener((error) => settle(isUserCancelledError(error) ? 'cancelled' : 'failed'));
    return true;
  })().catch(() => {
    connecting = null;
    return false;
  });
  return connecting;
}

/** Reads what the App Store says this Apple ID owns; a failure keeps the last known state. */
async function syncEntitlement(): Promise<void> {
  const purchases = await getAvailablePurchases();
  const owned = purchases.some((purchase) => purchase.productId === REMOVE_ADS_PRODUCT_ID);
  // A refund or a different Apple ID removes the entitlement.
  useMonetizationStore.getState().setAdsRemoved(owned);
  if (owned) useMonetizationStore.getState().setAdsReady(false);
}

/** At launch: connect, confirm the entitlement and fetch the localized price. */
export async function startPurchases(): Promise<void> {
  if (!(await connect())) return;
  await syncEntitlement().catch(() => undefined);
  const products = await fetchProducts({ skus: [REMOVE_ADS_PRODUCT_ID], type: 'in-app' }).catch(() => null);
  const product = products?.find((item) => item.id === REMOVE_ADS_PRODUCT_ID);
  useMonetizationStore.getState().setRemoveAdsPrice(product?.displayPrice ?? null);
}

export async function buyRemoveAds(): Promise<PurchaseOutcome> {
  if (!(await connect())) return 'failed';
  settle('cancelled');
  // Ask to Buy and other deferred purchases never answer right away: release the button.
  const outcome = new Promise<PurchaseOutcome>((resolve) => {
    const timer = setTimeout(() => settle('cancelled'), 3 * 60 * 1000);
    pending = (result) => { clearTimeout(timer); resolve(result); };
  });
  try {
    await requestPurchase({ request: { apple: { sku: REMOVE_ADS_PRODUCT_ID } }, type: 'in-app' });
  } catch (error) {
    settle(isUserCancelledError(error) ? 'cancelled' : 'failed');
  }
  return outcome;
}

/** Apple requires a visible way to restore a non-consumable purchase. */
export async function restoreRemoveAds(): Promise<boolean> {
  if (!(await connect())) return false;
  await restoreStorePurchases();
  await syncEntitlement();
  return useMonetizationStore.getState().adsRemoved;
}
