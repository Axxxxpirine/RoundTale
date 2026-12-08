import { router, type Href } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { goBackOrFallback } from '@/navigation/safeNavigation';
import { useTheme } from '@/theme/useTheme';
import { AppIcon } from './AppIcon';

interface NavigationBackButtonProps {
  fallback: Href;
  mode?: 'back' | 'cancel' | 'close';
}

export function NavigationBackButton({ fallback, mode = 'back' }: NavigationBackButtonProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const label = mode === 'cancel' ? t('common.cancel') : mode === 'close' ? t('common.close') : t('navigation.back');

  return (
    <Pressable
      testID={`navigation-${mode}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={() => goBackOrFallback(router, fallback)}
      style={({ pressed }) => [styles.button, mode === 'cancel' && styles.cancelButton, pressed && styles.pressed]}
    >
      {mode === 'cancel' ? (
        <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.cancelText, { color: theme.colors.coral }]}>{label}</Text>
      ) : (
        <AppIcon name={mode === 'close' ? 'close' : 'back'} size={mode === 'close' ? 20 : 22} color={theme.colors.text} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: Platform.OS === 'android' ? 48 : 44,
    height: Platform.OS === 'android' ? 48 : 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: { width: 'auto', minWidth: 64, alignItems: 'flex-start' },
  cancelText: { fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.55 },
});
