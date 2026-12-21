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

export type PurchaseOutcome = 'purchased' | 'cancelled' | 'failed' | 'pending';

let connecting: Promise<boolean> | null = null;
let listening = false;
let pending: ((outcome: PurchaseOutcome) => void) | null = null;

function settle(outcome: PurchaseOutcome) {
  pending?.(outcome);
  pending = null;
}

function failureOutcome(error: unknown): PurchaseOutcome {
  if ((error as { code?: string } | null)?.code === 'deferred-payment') return 'pending';
  return isUserCancelledError(error) ? 'cancelled' : 'failed';
}

function isOwned(purchase: Purchase) {
  return purchase.productId === REMOVE_ADS_PRODUCT_ID && purchase.purchaseState === 'purchased'
    && !('revocationDateIOS' in purchase && purchase.revocationDateIOS != null);
}

let entitlementVersion = 0;
function grant(purchase: Purchase) {
  if (purchase.productId !== REMOVE_ADS_PRODUCT_ID) return;
  if (!isOwned(purchase)) {
    settle(purchase.purchaseState === 'pending' ? 'pending' : 'failed');
    return;
  }
  entitlementVersion++;
  useMonetizationStore.getState().setAdsRemoved(true);
  useMonetizationStore.getState().setAdsReady(false);
  settle('purchased');
  // Only the update listener finishes transactions. StoreKit replays failures.
  void finishTransaction({ purchase, isConsumable: false }).catch(() => undefined);
}

function connect(): Promise<boolean> {
  if (Platform.OS !== 'ios') return Promise.resolve(false);
  if (connecting) return connecting;
  connecting = (async () => {
    // StoreKit can deliver a previously approved purchase during connection.
    if (!listening) {
      purchaseUpdatedListener(grant);
      purchaseErrorListener((error) => settle(failureOutcome(error)));
      listening = true;
    }
    if (!(await initConnection())) throw new Error('StoreKit unavailable');
    return true;
  })().catch(() => {
    connecting = null;
    return false;
  });
  return connecting;
}

/** Reads what the App Store says this Apple ID owns; a failure keeps the last known state. */
async function syncEntitlement(): Promise<void> {
  const version = ++entitlementVersion;
  const purchases = await getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
  if (version !== entitlementVersion) return;
  const owned = purchases.some(isOwned);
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
  if (product) useMonetizationStore.getState().setRemoveAdsPrice(product.displayPrice);
}

export async function buyRemoveAds(): Promise<PurchaseOutcome> {
  if (!(await connect())) return 'failed';
  if (pending) return 'pending';
  return new Promise<PurchaseOutcome>((resolve) => {
    const complete = (result: PurchaseOutcome) => {
      clearTimeout(timer);
      resolve(result);
    };
    // StoreKit may complete later (Ask to Buy). Keep listening after closing the spinner.
    const timer = setTimeout(() => settle('pending'), 90_000);
    pending = complete;
    void requestPurchase({ request: { apple: { sku: REMOVE_ADS_PRODUCT_ID } }, type: 'in-app' })
      .then((result) => {
        if (pending !== complete) return;
        const item = Array.isArray(result) ? result.find((p) => p.productId === REMOVE_ADS_PRODUCT_ID) : result;
        if (!item || item.purchaseState === 'pending') settle('pending');
        else if (!isOwned(item)) settle('failed');
        else {
          // The event may arrive after the direct return value.
          entitlementVersion++;
          useMonetizationStore.getState().setAdsRemoved(true);
          useMonetizationStore.getState().setAdsReady(false);
          settle('purchased');
        }
      })
      .catch((error) => { if (pending === complete) settle(failureOutcome(error)); });
  });
}

/** Apple requires a visible way to restore a non-consumable purchase. */
export async function restoreRemoveAds(): Promise<boolean> {
  if (!(await connect())) throw new Error('StoreKit unavailable');
  await restoreStorePurchases();
  await syncEntitlement();
  return useMonetizationStore.getState().adsRemoved;
}
