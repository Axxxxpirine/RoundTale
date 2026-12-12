import { createContext, createElement, type PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';

import { makeTheme, type Theme } from './tokens';

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const colorScheme = useColorScheme();
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    // A change while the initial read is in flight takes precedence over that read.
    let waiting = true;
    const subscription = AccessibilityInfo.addEventListener(
      ios ? 'darkerSystemColorsChanged' : 'highTextContrastChanged',
      (enabled) => {
        waiting = false;
        setHighContrast(enabled);
      },
    );
    const initial = ios ? AccessibilityInfo.isDarkerSystemColorsEnabled() : AccessibilityInfo.isHighTextContrastEnabled();
    void initial.then((enabled) => { if (waiting) setHighContrast(enabled); }).catch(() => undefined);
    return () => {
      waiting = false;
      subscription.remove();
    };
  }, []);

  const theme = useMemo(() => makeTheme(colorScheme, highContrast), [colorScheme, highContrast]);
  return createElement(ThemeContext.Provider, { value: theme }, children);
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used within ThemeProvider');
  return theme;
}
