import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} numberOfLines={2} style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 8 },
  title: { minWidth: 0, flexShrink: 1, fontSize: 21, letterSpacing: -0.35, fontWeight: '700' },
});
