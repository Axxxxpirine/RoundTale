import type { Href } from 'expo-router';

export interface BackNavigator {
  back: () => void;
  canGoBack: () => boolean;
  replace: (href: Href) => void;
}

export function goBackOrFallback(navigator: BackNavigator, fallback: Href) {
  if (navigator.canGoBack()) {
    navigator.back();
    return;
  }
  navigator.replace(fallback);
}
