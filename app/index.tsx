import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';

import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

export default function Index() {
  const hydrated = useAppStore((state) => state.hydrated);
  const user = useAppStore((state) => state.user);
  const theme = useTheme();

  if (!hydrated) {
    return <View style={[styles.center, { backgroundColor: theme.colors.background }]}><ActivityIndicator color={theme.colors.coral} /></View>;
  }
  return <Redirect href={user ? '/(tabs)' : '/(auth)/sign-in'} />;
}

const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
