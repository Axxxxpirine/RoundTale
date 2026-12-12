import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { usePageLayout } from './layout';
import { AppIcon } from './AppIcon';
import { useTheme } from '@/theme/useTheme';

export function ConnectivityBanner({ offline }: { offline: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { windowTop } = usePageLayout();

  if (!offline) return null;

  return (
    <View
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
      pointerEvents="none"
      style={[styles.root, { paddingTop: insets.top + windowTop + 8, backgroundColor: theme.colors.text }]}
    >
      <AppIcon name="offline" size={18} color={theme.colors.background} />
      <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.background }]}>{t('common.offline')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: { flexShrink: 1, fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
