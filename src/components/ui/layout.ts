import { Dimensions, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Maxima include the gutters. A sheet can be narrower than the app window.
export const pageWidths = { auth: 500, reading: 720, dashboard: 1120, table: 1440 };

export function centeredColumn(maxWidth: number) {
  return { alignSelf: 'center', width: '100%', maxWidth } as const;
}

export function usePageLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, left, right } = useSafeAreaInsets();
  const available = width - left - right;
  // iPadOS places window controls over the first row on screens without
  // a navigation bar. Compare areas so rotation alone adds no extra padding.
  const screen = Dimensions.get('screen');
  const windowed = Platform.OS === 'ios' && Platform.isPad && width * height < screen.width * screen.height;
  const windowTop = windowed ? Math.max(0, 56 - top) : 0;
  return { ...pageLayout(available, height, fontScale), windowTop };
}

export function pageLayout(available: number, height: number, fontScale: number) {
  const wide = available >= 700;
  const landscape = available > height;
  // Keep the list and detail usable *after* the navigation rail takes its share.
  const sidebar = landscape && available >= 1180 && height >= 500 && fontScale < 1.35;
  const sidebarWidth = sidebar ? 208 : 0;
  const contentWidth = available - sidebarWidth;
  const twoColumns = contentWidth >= 820 && height >= 500 && fontScale < 1.35;
  return {
    wide,
    sidebar,
    sidebarWidth,
    gutter: wide ? 32 : 20,
    twoColumns,
    compactDashboard: twoColumns && height < 850,
    splitHistory: landscape && contentWidth >= 960 && height >= 500 && fontScale < 1.35,
  };
}

/** Reserve the anchored slot before the native view reports its exact size. */
export function bannerLayout(width: number, height: number) {
  if (width < 320 || height < 500) return null;
  return { width: Math.floor(width), minHeight: Math.min(90, Math.max(50, Math.round(width / 6.4))) };
}
