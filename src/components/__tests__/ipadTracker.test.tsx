import { router } from 'expo-router';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { useAppStore } from '@/store/useAppStore';
import { GameDetail } from '../game/GameDetail';
import { LiveGameTracker } from '../game/LiveGameTracker';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-community/netinfo', () => ({}));
jest.mock('@/services/firebase/client', () => ({ firebaseEnabled: false }));
jest.mock('@/services/firebase/blocks', () => ({}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-router', () => ({ useIsFocused: () => true, Stack: { Screen: () => null }, router: { push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
}));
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

test('a duel starts face to face, with the organizer at the bottom and the controls in the middle', async () => {
  const game = useAppStore.getState().games[0]!;
  await render(<GameDetail id={game.id} />);
  const top = screen.getByTestId('duel-top');
  expect(top).toHaveStyle({ transform: [{ rotate: '180deg' }] });
  expect(within(top).getByText('Léa')).toBeTruthy();
  expect(within(screen.getByTestId('duel-bottom')).getByText('Alex')).toBeTruthy();
  expect(screen.queryByText('live.pause')).toBeNull();
  expect(screen.queryByText('tracker.lifeHint')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Léa, tracker.decreaseLife' }));
  await fireEvent.press(rotate('Léa'));
  expect(rotate('Léa').props.accessibilityState.selected).toBe(false);
  expect(within(top).getByText('39')).toBeTruthy();
  const menu = () => fireEvent.press(screen.getByLabelText('tracker.gameOptions'));
  await menu();
  await fireEvent.press(screen.getByText('tracker.undoLast'));
  expect(screen.getAllByText('40')).toHaveLength(2);
  await menu();
  await fireEvent.press(screen.getByText('live.pause'));
  expect(useAppStore.getState().games[0]?.status).toBe('paused');
  await menu();
  await fireEvent.press(screen.getByText('live.resume'));
  expect(useAppStore.getState().games[0]?.status).toBe('live');
  expect(rotate('Léa').props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByText('live.finish'));
  expect(router.push).toHaveBeenCalledWith('/game/' + game.id + '/finish');
  expect(useAppStore.getState().games[0]?.result).toBeNull();
});

test('duel counters update the correct seat and stay read-only for spectators', async () => {
  const game = useAppStore.getState().games[0]!;
  const view = await render(<GameDetail id={game.id} />);
  await fireEvent.press(screen.getByLabelText('tracker.openCounters Léa'));
  await fireEvent.press(screen.getAllByLabelText('Léa, tracker.increaseCounter')[0]!);
  await fireEvent.press(screen.getByLabelText('common.close'));
  expect(within(screen.getByTestId('duel-top')).getByText(/tracker.poison 1/)).toBeTruthy();
  const updated = useAppStore.getState().games[0]!;
  await view.rerender(<LiveGameTracker game={updated} editable={false} duel />);
  expect(screen.queryByText('live.finish')).toBeNull();
  expect(screen.queryByLabelText('tracker.gameOptions')).toBeNull();
  expect(screen.getByLabelText('Alex, tracker.increaseLife')).toBeDisabled();
  await fireEvent.press(rotate('Léa'));
  expect(rotate('Léa').props.accessibilityState.selected).toBe(false);
});

test('a Standard duel has no commander damage and keeps the format starting life', async () => {
  const state = useAppStore.getState();
  const id = state.createGame({
    format: 'standard', customFormatName: null, captureMode: 'live', friendIds: [], guestNames: ['Nora'],
    commanders: [], manualPlayedAt: Date.now(), manualDurationMs: 0, pastResult: null,
  });
  await render(<GameDetail id={id} />);
  expect(screen.getAllByText('20')).toHaveLength(2);
  expect(screen.queryByText(/tracker.damageLabel/)).toBeNull();
  expect(screen.getAllByText('tracker.poison 0')).toHaveLength(2);
});

test('three players still open the regular tracker with its controls', async () => {
  const id = useAppStore.getState().createGame({
    format: 'brawl', customFormatName: null, captureMode: 'live', friendIds: [], guestNames: ['Nora', 'Léa'],
    commanders: [], manualPlayedAt: Date.now(), manualDurationMs: 0, pastResult: null,
  });
  await render(<GameDetail id={id} />);
  expect(screen.queryByTestId('duel-top')).toBeNull();
  expect(screen.getByTestId('tracker-grid')).toBeTruthy();
  expect(screen.getAllByText('30')).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'live.pause' })).toBeTruthy();
});
