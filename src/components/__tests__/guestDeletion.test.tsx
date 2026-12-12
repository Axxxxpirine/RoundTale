import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import SettingsScreen from '../../../app/settings';
import { deleteFirebaseAccount } from '@/services/firebase/client';
import { useAppStore } from '@/store/useAppStore';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, router: { replace: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/ui/Screen', () => ({ Screen: require('react-native').View }));
jest.mock('@/components/ui/AppIcon', () => ({}));
jest.mock('@/theme/useTheme', () => ({ useTheme: () => require('@/theme/tokens').makeTheme('light') }));
jest.mock('@/services/ads', () => ({}));
jest.mock('@/services/purchases', () => ({}));
jest.mock('@/services/firebase/client', () => ({ firebaseEnabled: true, deleteFirebaseAccount: jest.fn() }));
jest.mock('@/store/useMonetizationStore', () => ({ useMonetizationStore: () => false }));
jest.mock('@/store/useAppStore', () => ({
  useAppStore: require('zustand').create(() => ({
    user: { uid: 'guest', guest: true }, sessionGeneration: 5, deletionPending: true,
    pendingGames: {}, signOut: jest.fn(), clearSession: jest.fn(),
  })),
}));

test('a guest can exit only after erasure and explicit confirmation of lost access', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const confirm = async () => {
    const buttons = alert.mock.calls.at(-1)?.[2];
    expect(buttons?.[0]?.style).toBe('cancel');
    expect(buttons?.[1]?.style).toBe('destructive');
    await act(async () => { buttons?.[1]?.onPress?.(); });
  };
  const state = useAppStore.getState();
  const remove = jest.mocked(deleteFirebaseAccount);
  remove.mockRejectedValueOnce(new Error('Firestore cleanup interrupted'));
  remove.mockImplementationOnce(async (_, marked, erased) => {
    marked?.();
    erased?.();
    throw new Error('Auth deletion interrupted');
  });
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByTestId('resume-deletion'));
  await confirm();
  expect(screen.queryByTestId('deletion-sign-out')).toBeNull();
  await fireEvent.press(screen.getByTestId('resume-deletion'));
  await confirm();
  expect(screen.getByText('settings.deleteError')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('deletion-sign-out'));
  expect(alert.mock.calls.at(-1)?.[1]).toBe('settings.guestDeletionSignOut');
  expect(state.clearSession).not.toHaveBeenCalled();
  expect(state.signOut).not.toHaveBeenCalled();
  await confirm();
  expect(state.signOut).toHaveBeenCalledTimes(1);
  alert.mockRestore();
});
