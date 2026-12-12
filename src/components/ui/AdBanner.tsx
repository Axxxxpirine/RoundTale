import { useEffect, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';

import { AD_REQUEST_OPTIONS, BANNER_UNIT_ID } from '@/services/ads';
import { useMonetizationStore } from '@/store/useMonetizationStore';
import { useTheme } from '@/theme/useTheme';
import { bannerLayout } from './layout';

export function useBannerSlot() {
  const { width, height } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const enabled = useMonetizationStore((state) => state.adsReady && !state.adsRemoved);
  const layout = enabled && BANNER_UNIT_ID ? bannerLayout(width - left - right, height) : null;
  const [failedWidth, setFailedWidth] = useState<number | null>(null);
  // No fill: give the space back. Retry on a new window size or the next foreground.
  useEffect(() => {
    if (failedWidth === null) return;
    if (failedWidth !== layout?.width) {
      setFailedWidth(null);
      return;
    }
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setFailedWidth(null);
    });
    return () => listener.remove();
  }, [failedWidth, layout?.width]);
  return layout && layout.width !== failedWidth ? { ...layout, onFailure: () => setFailedWidth(layout.width) } : null;
}

/** Outside the navigator, always below the tabs and separated by a non-interactive gutter. */
export function AdBanner({ width, minHeight, onFailure }: NonNullable<ReturnType<typeof useBannerSlot>>) {
  const theme = useTheme();
  const { left, right, bottom } = useSafeAreaInsets();
  const [settledWidth, setSettledWidth] = useState<number | null>(null);
  // Never crop an old creative into a smaller window. Request only the settled width.
  useEffect(() => {
    setSettledWidth(null);
    const timer = setTimeout(() => setSettledWidth(width), 350);
    return () => clearTimeout(timer);
  }, [width]);

  if (!BANNER_UNIT_ID) return null;
  return (
    <View
      testID="ad-banner"
      pointerEvents="box-none"
      style={[styles.slot, {
        backgroundColor: theme.colors.background,
        borderTopColor: theme.colors.line,
        paddingLeft: left,
        paddingRight: right,
        paddingBottom: Math.max(bottom, 8),
      }]}
    >
      <View pointerEvents="box-none" style={[styles.creative, { minHeight }]}>
        {width === settledWidth && (
          <BannerAd
            width={width}
            unitId={BANNER_UNIT_ID}
            size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
            requestOptions={AD_REQUEST_OPTIONS}
            onAdFailedToLoad={onFailure}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  creative: { alignItems: 'center', justifyContent: 'center' },
});
