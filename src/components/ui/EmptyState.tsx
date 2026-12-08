import { StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from './AppIcon';
import { useTheme } from '@/theme/useTheme';

export function EmptyState({ title, body, icon = 'timer' }: { title: string; body?: string; icon?: AppIconName }) {
  const theme = useTheme();
  return (
    <View style={[styles.root, { borderColor: theme.colors.line }]}>
      <View style={[styles.icon, { backgroundColor: theme.colors.atlas }]}>
        <AppIcon name={icon} size={26} color={theme.colors.text} />
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
      {body ? <Text maxFontSizeMultiplier={1.5} style={[styles.body, { color: theme.colors.textMuted }]}>{body}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { minHeight: 190, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { fontSize: 19, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 15, textAlign: 'center', maxWidth: 300 },
});
