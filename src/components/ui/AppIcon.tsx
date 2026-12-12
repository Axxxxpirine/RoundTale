import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

const symbols = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  games: { ios: 'rectangle.stack.fill', android: 'stacks', web: 'stacks' },
  friends: { ios: 'person.2.fill', android: 'groups', web: 'groups' },
  profile: { ios: 'person.crop.circle.fill', android: 'account_circle', web: 'account_circle' },
  notifications: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  notificationsOff: { ios: 'bell.slash', android: 'notifications_off', web: 'notifications_off' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  addCircle: { ios: 'plus.circle', android: 'add_circle', web: 'add_circle' },
  settings: { ios: 'gearshape.fill', android: 'settings', web: 'settings' },
  time: { ios: 'clock.fill', android: 'schedule', web: 'schedule' },
  timer: { ios: 'stopwatch.fill', android: 'timer', web: 'timer' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  send: { ios: 'arrow.right.circle.fill', android: 'arrow_circle_right', web: 'arrow_circle_right' },
  navigate: { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' },
  back: { ios: 'chevron.backward', android: 'arrow_back', web: 'arrow_back' },
  person: { ios: 'person.fill', android: 'person', web: 'person' },
  personAdd: { ios: 'person.badge.plus', android: 'person_add', web: 'person_add' },
  personRemove: { ios: 'person.badge.minus', android: 'person_remove', web: 'person_remove' },
  more: { ios: 'ellipsis.circle', android: 'more_horiz', web: 'more_horiz' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  closeCircle: { ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  selected: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  pending: { ios: 'clock', android: 'schedule', web: 'schedule' },
  archive: { ios: 'archivebox.fill', android: 'archive', web: 'archive' },
  flag: { ios: 'flag.fill', android: 'flag', web: 'flag' },
  circle: { ios: 'circle', android: 'circle', web: 'circle' },
  draw: { ios: 'arrow.left.arrow.right', android: 'compare_arrows', web: 'compare_arrows' },
  noContest: { ios: 'minus.circle', android: 'remove_circle', web: 'remove_circle' },
  star: { ios: 'star.fill', android: 'star', web: 'star' },
  starEmpty: { ios: 'star', android: 'star', web: 'star' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  trash: { ios: 'trash.fill', android: 'delete', web: 'delete' },
  pause: { ios: 'pause.fill', android: 'pause', web: 'pause' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  offline: { ios: 'icloud.slash.fill', android: 'cloud_off', web: 'cloud_off' },
  filter: { ios: 'line.3.horizontal.decrease.circle', android: 'filter_list', web: 'filter_list' },
  subtract: { ios: 'minus', android: 'remove', web: 'remove' },
  undo: { ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' },
  counters: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  crown: { ios: 'crown.fill', android: 'workspace_premium', web: 'workspace_premium' },
  initiative: { ios: 'flag.checkered', android: 'sports_score', web: 'sports_score' },
  day: { ios: 'sun.max.fill', android: 'light_mode', web: 'light_mode' },
  night: { ios: 'moon.fill', android: 'dark_mode', web: 'dark_mode' },
  heart: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  warning: { ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  rotate: { ios: 'rotate.right', android: 'rotate_right', web: 'rotate_right' },
  reset: { ios: 'arrow.counterclockwise', android: 'restart_alt', web: 'restart_alt' },
} satisfies Record<string, SymbolViewProps['name']>;

export type AppIconName = keyof typeof symbols;

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color: ColorValue;
  type?: SymbolViewProps['type'];
}

export function AppIcon({ name, size = 24, color, type = 'monochrome' }: AppIconProps) {
  return (
    <SymbolView
      accessibilityElementsHidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      name={symbols[name]}
      size={size}
      tintColor={color}
      type={type}
    />
  );
}
