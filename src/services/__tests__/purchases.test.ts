jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-iap', () => ({
  initConnection: jest.fn(async () => true),
  purchaseUpdatedListener: jest.fn(),
  purchaseErrorListener: jest.fn(),
  getAvailablePurchases: jest.fn(async () => []),
  fetchProducts: jest.fn(async () => []),
  finishTransaction: jest.fn(async () => undefined),
  isUserCancelledError: jest.fn(() => false),
  requestPurchase: jest.fn(),
  restorePurchases: jest.fn(),
}));

import * as iap from 'expo-iap';
import { buyRemoveAds, restoreRemoveAds, startPurchases, REMOVE_ADS_PRODUCT_ID } from '../purchases';
import { useMonetizationStore } from '@/store/useMonetizationStore';

const item = { productId: REMOVE_ADS_PRODUCT_ID, purchaseState: 'purchased', id: 'purchase' } as iap.Purchase;
const state = useMonetizationStore.getState;

beforeAll(startPurchases);
beforeEach(() => {
  state().setAdsRemoved(false);
  state().setAdsReady(true);
  jest.mocked(iap.finishTransaction).mockClear();
});

test('listeners are in place before connecting and are not duplicated on refresh', async () => {
  await startPurchases();
  const connected = jest.mocked(iap.initConnection).mock.invocationCallOrder[0]!;
  for (const listener of [iap.purchaseUpdatedListener, iap.purchaseErrorListener]) {
    expect(listener).toHaveBeenCalledTimes(1);
    expect(jest.mocked(listener).mock.invocationCallOrder[0]).toBeLessThan(connected);
  }
});

test('deferred payments do not grant or finish transactions', async () => {
  jest.mocked(iap.requestPurchase).mockRejectedValueOnce({ code: 'deferred-payment' });
  expect(await buyRemoveAds()).toBe('pending');
  expect(state().adsRemoved).toBe(false);
});

test('pending is not paid, later approval finishes the transaction', async () => {
  const listener = jest.mocked(iap.purchaseUpdatedListener).mock.calls[0]![0];
  listener({ ...item, purchaseState: 'pending' });
  expect(state().adsRemoved).toBe(false);
  expect(iap.finishTransaction).not.toHaveBeenCalled();
  listener(item);
  expect(state().adsRemoved).toBe(true);
  expect(state().adsReady).toBe(false);
  expect(iap.finishTransaction).toHaveBeenCalledTimes(1);
});

test('empty request result releases control while awaiting a StoreKit update', async () => {
  jest.mocked(iap.requestPurchase).mockResolvedValueOnce(null);
  expect(await buyRemoveAds()).toBe('pending');
  expect(state().adsRemoved).toBe(false);
}, 1000);

test('restore checks active transactions, not pending or revoked ones', async () => {
  jest.mocked(iap.getAvailablePurchases).mockResolvedValueOnce([
    { ...item, purchaseState: 'pending' }, { ...item, revocationDateIOS: 123 } as iap.Purchase,
  ]);
  expect(await restoreRemoveAds()).toBe(false);
  jest.mocked(iap.getAvailablePurchases).mockResolvedValueOnce([item]);
  expect(await restoreRemoveAds()).toBe(true);
});
