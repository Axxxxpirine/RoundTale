import { fireEvent, render, screen } from '@testing-library/react-native';
import { useAppStore } from '@/store/useAppStore';
import { LiveGameTracker } from '../game/LiveGameTracker';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-community/netinfo', () => ({}));
jest.mock('@/services/firebase/client', () => ({ firebaseEnabled: false }));
jest.mock('@/services/firebase/blocks', () => ({}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/components/ui/AppIcon', () => ({ AppIcon: () => null }));
jest.mock('@/theme/useTheme', () => ({ useTheme: () => require('@/theme/tokens').makeTheme('light') }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, args?: { name?: string }) => args?.name ? key + ' ' + args.name : key,
    i18n: { language: 'fr-FR' },
  }),
}));

function Table({ editable }: { editable: boolean }) {
  const game = useAppStore((state) => state.games[0]!);
  return <LiveGameTracker game={game} editable={editable} />;
}

beforeEach(() => {
  const state = useAppStore.getState();
  state.clearSession();
  state.setAuthenticatedUser({ uid: 'test', displayName: 'Alex', handle: 'alex', locale: 'fr-FR', email: '', photoUrl: null });
  state.createGame({
    format: 'commander', customFormatName: null, captureMode: 'live', friendIds: [], guestNames: ['Léa'],
    commanders: [], manualPlayedAt: Date.now(), manualDurationMs: 0, pastResult: null,
  });
});

const resize = (width: number) => fireEvent(screen.getByTestId('tracker-grid'), 'layout', { nativeEvent: { layout: { width } } });
const rotate = (player: string) => screen.getByRole('button', { name: 'tracker.rotateCard ' + player });

test('a rotated seat stays attached to its player across narrow and wide windows, including undo', async () => {
  await render(<Table editable />);
  await resize(1069);
  await fireEvent.press(rotate('Léa'));
  expect(rotate('Léa').props.accessibilityState.selected).toBe(true);
  expect(rotate('Alex').props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Léa, tracker.decreaseLife' }));
  await resize(352);
  expect(screen.queryByLabelText('tracker.rotateCard Léa')).toBeNull();
  expect(screen.getByText('39')).toBeTruthy();
  await resize(680);
  expect(rotate('Léa').props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'tracker.undo' }));
  expect(screen.getAllByText('40')).toHaveLength(2);
});

test('a spectator can turn a seat towards them without changing its life', async () => {
  await render(<Table editable={false} />);
  await resize(1069);
  await fireEvent.press(rotate('Alex'));
  expect(rotate('Alex').props.accessibilityState.selected).toBe(true);
  const increase = screen.getByRole('button', { name: 'Alex, tracker.increaseLife' });
  expect(increase.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(increase);
  expect(screen.getAllByText('40')).toHaveLength(2);
});
