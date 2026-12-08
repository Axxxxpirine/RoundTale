import type { PropsWithChildren, ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/useTheme';

interface ScreenProps extends PropsWithChildren {
  scroll?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  contentStyle?: ViewStyle;
  topInset?: boolean;
}

export function Screen({ children, scroll = true, header, footer, contentStyle, topInset = true }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const content = <View style={[styles.content, contentStyle]}>{children}</View>;

  return (
    <SafeAreaView edges={topInset ? ['top'] : []} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      {header}
      {scroll ? (
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {content}
        </ScrollView>
      ) : content}
      {footer ? (
        <View style={[styles.footer, { backgroundColor: theme.colors.background, borderTopColor: theme.colors.line, paddingBottom: Math.max(insets.bottom, 8) }]}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: 64 },
  content: { flex: 1, paddingHorizontal: 20, paddingBottom: 32 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, paddingTop: 12 },
});
