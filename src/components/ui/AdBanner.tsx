import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';

import { AD_REQUEST_OPTIONS, BANNER_UNIT_ID } from '@/services/ads';
import { useMonetizationStore } from '@/store/useMonetizationStore';
import { useTheme } from '@/theme/useTheme';

/** Anchored banner above the tab bar; takes no space until an ad has actually loaded. */
export function AdBanner() {
  const theme = useTheme();
  const adsReady = useMonetizationStore((state) => state.adsReady);
  const adsRemoved = useMonetizationStore((state) => state.adsRemoved);
  const [loaded, setLoaded] = useState(false);

  if (!adsReady || adsRemoved || !BANNER_UNIT_ID) return null;

  return (
    <View testID="ad-banner" style={[styles.slot, loaded ? { borderTopColor: theme.colors.line, backgroundColor: theme.colors.background } : styles.hidden]}>
      <BannerAd
        unitId={BANNER_UNIT_ID}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={AD_REQUEST_OPTIONS}
        onAdLoaded={() => setLoaded(true)}
        onAdFailedToLoad={() => setLoaded(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  hidden: { height: 0, overflow: 'hidden', borderTopWidth: 0 },
});
