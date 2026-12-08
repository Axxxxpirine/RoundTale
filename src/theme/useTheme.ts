import { createContext, createElement, type PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';

import { makeTheme, type Theme } from './tokens';

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const colorScheme = useColorScheme();
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isHighTextContrastEnabled?.().then(setHighContrast);
    const subscription = AccessibilityInfo.addEventListener('highTextContrastChanged', setHighContrast);
    return () => subscription.remove();
  }, []);

  const theme = useMemo(() => makeTheme(colorScheme, highContrast), [colorScheme, highContrast]);
  return createElement(ThemeContext.Provider, { value: theme }, children);
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used within ThemeProvider');
  return theme;
}
