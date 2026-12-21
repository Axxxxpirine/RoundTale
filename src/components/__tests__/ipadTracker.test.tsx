import { router, Stack } from 'expo-router';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useAppStore } from '@/store/useAppStore';
import { GameDetail } from '../game/GameDetail';
import { LiveGameTracker } from '../game/LiveGameTracker';
import * as surfaces from '../game/TableSurface';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-community/netinfo', () => ({}));
jest.mock('@/services/firebase/client', () => ({ firebaseEnabled: false }));
jest.mock('@/services/firebase/blocks', () => ({}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-router', () => ({ useIsFocused: () => true, Stack: { Screen: jest.fn(() => null) }, router: { push: jest.fn() } }));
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

const resize = (width: number) => fireEvent(screen.getByTestId('tracker-grid'), 'layout', { nativeEvent: { layout: { width, height: 760 } } });
const rotate = (player: string) => screen.getByRole('button', { name: 'tracker.rotateCard ' + player });

function startGame(count: number) {
  return useAppStore.getState().createGame({
    format: 'commander', customFormatName: null, captureMode: 'live', friendIds: [],
    guestNames: ['Léa', 'Nora', 'Joey', 'Anita', 'Mike', 'Tina', 'Miguel'].slice(0, count - 1),
    commanders: [], manualPlayedAt: Date.now(), manualDurationMs: 0, pastResult: null,
  });
}

test('finishing a multiplayer game restores the iOS back gesture on the same screen', async () => {
  const id = startGame(4);
  await render(<GameDetail id={id} />);
  const lastOptions = () => jest.mocked(Stack.Screen).mock.calls.at(-1)?.[0].options;
  expect(lastOptions()).toMatchObject({ gestureEnabled: false });
  await act(async () => {
    await useAppStore.getState().finishGame(id, { type: 'draw', winnerParticipantId: null });
  });
  expect(lastOptions()).toMatchObject({ gestureEnabled: true });
});

test.each([3, 4, 5, 6, 7, 8])('all %i seats fit in two rows with one central toolbar', async (count) => {
  await render(<GameDetail id={startGame(count)} />);
  await resize(390);
  const top = within(screen.getByTestId('row-top'));
  const bottom = within(screen.getByTestId('row-bottom'));
  expect(top.getAllByLabelText(/tracker.rotateCard/)).toHaveLength(Math.ceil(count / 2));
  expect(bottom.getAllByLabelText(/tracker.rotateCard/)).toHaveLength(Math.floor(count / 2));
  expect(top.getAllByLabelText(/tracker.rotateCard/).every((node) => node.props.accessibilityState.selected)).toBe(true);
  expect(bottom.getByText('Alex')).toBeTruthy();
  expect(screen.getByText('live.finish')).toBeTruthy();
  expect(screen.queryByText('live.pause')).toBeNull();
});

test('turning and aligning cards preserves life and undo across window changes', async () => {
  await render(<GameDetail id={startGame(6)} />);
  await resize(1069);
  await fireEvent.press(rotate('Léa'));
  expect(rotate('Léa').props.accessibilityState.selected).toBe(true);
  expect(rotate('Alex').props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByLabelText('Léa, tracker.decreaseLife'));
  await resize(352);
  expect(rotate('Léa').props.accessibilityState.selected).toBe(true);
  expect(screen.getByText('39')).toBeTruthy();
  const menu = () => fireEvent.press(screen.getByLabelText('tracker.gameOptions'));
  await menu();
  await fireEvent.press(screen.getByText('tracker.alignCards'));
  expect(screen.getAllByLabelText(/tracker.rotateCard/).every((node) => !node.props.accessibilityState.selected)).toBe(true);
  await menu();
  await fireEvent.press(screen.getByText('tracker.faceToFace'));
  expect(rotate('Léa').props.accessibilityState.selected).toBe(false);
  expect(rotate('Joey').props.accessibilityState.selected).toBe(true);
  await resize(680);
  await menu();
  await fireEvent.press(screen.getByText('tracker.undoLast'));
  expect(screen.getAllByText('40')).toHaveLength(6);
});

test('a spectator can turn a seat towards them without changing its life', async () => {
  startGame(4);
  await render(<Table editable={false} />);
  await resize(1069);
  await fireEvent.press(rotate('Alex'));
  expect(rotate('Alex').props.accessibilityState.selected).toBe(true);
  const increase = screen.getByRole('button', { name: 'Alex, tracker.increaseLife' });
  expect(increase.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(increase);
  expect(screen.getAllByText('40')).toHaveLength(4);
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

test('an open counter sheet follows the table when an iPad window changes size', async () => {
  const surface = jest.spyOn(surfaces, 'TableSurface');
  try {
    await render(<GameDetail id={startGame(8)} />);
    await resize(375);
    await fireEvent.press(screen.getByLabelText('tracker.openCounters Miguel'));
    const sheet = () => surface.mock.calls.filter(([props]) => props.flipped).at(-1)?.[0];
    expect(sheet()?.sideways).toBe(true);
    await resize(1032);
    expect(sheet()?.sideways).toBe(false);
    expect(screen.getByLabelText('common.close')).toBeTruthy();
  } finally { surface.mockRestore(); }
});

test('an accessibility press still works after a long press', async () => {
  await render(<GameDetail id={startGame(4)} />);
  const minus = screen.getByLabelText('Alex, tracker.decreaseLife');
  await fireEvent(minus, 'longPress');
  expect(screen.getByText('30')).toBeTruthy();
  await fireEvent.press(minus);
  expect(screen.getByText('29')).toBeTruthy();
});

test('duel counters update the correct seat and stay read-only for spectators', async () => {
  const game = useAppStore.getState().games[0]!;
  const view = await render(<GameDetail id={game.id} />);
  await fireEvent.press(screen.getByLabelText('tracker.openCounters Léa'));
  await fireEvent.press(screen.getAllByLabelText('Léa, tracker.increaseCounter')[0]!);
  await fireEvent.press(screen.getByLabelText('common.close'));
  expect(within(screen.getByTestId('duel-top')).getByText(/tracker.poison 1/)).toBeTruthy();
  const updated = useAppStore.getState().games[0]!;
  await view.rerender(<LiveGameTracker game={updated} editable={false} />);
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

describe('temporary life change', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });
  const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

  test.each([2, 8])('nets repeated presses independently and expires after the last tap (%i players)', async (count) => {
    await render(<GameDetail id={startGame(count)} />);
    const minus = screen.getByLabelText('Léa, tracker.decreaseLife');
    await fireEvent.press(minus);
    await fireEvent.press(minus);
    await advance(1200);
    await fireEvent.press(minus);
    expect(screen.getByText('37')).toBeTruthy();
    expect(screen.getByText('(−3)')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Léa, tracker.increaseLife'));
    await advance(900);
    expect(screen.getByText('(−2)')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Alex, tracker.increaseLife'));
    await advance(1099);
    expect(screen.getByText('(−2)')).toBeTruthy();
    await advance(1);
    expect(screen.queryByText('(−2)')).toBeNull();
    expect(screen.getByText('(+1)')).toBeTruthy();
    await advance(900);
    expect(screen.queryByText('(+1)')).toBeNull();
    expect(screen.getByText('38')).toBeTruthy();
    await fireEvent.press(minus);
    expect(screen.getByText('(−1)')).toBeTruthy();
  });

  test('shows only applied changes at a life limit and clears stale feedback on undo', async () => {
    const state = useAppStore.getState();
    const game = state.games[0]!;
    state.setLife(game.id, game.participants[0]!.id, 9997);
    await render(<GameDetail id={game.id} />);
    await fireEvent(screen.getByLabelText('Alex, tracker.increaseLife'), 'longPress');
    expect(screen.getByText('(+2)')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('tracker.gameOptions'));
    await fireEvent.press(screen.getByText('tracker.undoLast'));
    expect(screen.queryByText('(+2)')).toBeNull();
    expect(screen.getByText('9997')).toBeTruthy();
  });
});
