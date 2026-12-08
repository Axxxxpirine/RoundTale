import type { Href } from 'expo-router';

import { goBackOrFallback, type BackNavigator } from '@/navigation/safeNavigation';

function makeNavigator(canGoBack: boolean) {
  const back = jest.fn();
  const replace = jest.fn<void, [Href]>();
  const navigator: BackNavigator = { back, replace, canGoBack: () => canGoBack };
  return { back, navigator, replace };
}

describe('goBackOrFallback', () => {
  it('preserves the real navigation history when one exists', () => {
    const { back, navigator, replace } = makeNavigator(true);

    goBackOrFallback(navigator, '/(tabs)/games');

    expect(back).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('replaces a root detail screen with its safe destination', () => {
    const { back, navigator, replace } = makeNavigator(false);

    goBackOrFallback(navigator, '/(tabs)/games');

    expect(back).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/(tabs)/games');
  });
});
