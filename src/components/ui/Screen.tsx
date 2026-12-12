import type { PropsWithChildren, ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/useTheme';

import { centeredColumn, pageWidths, usePageLayout } from './layout';

interface ScreenProps extends PropsWithChildren {
  size?: keyof typeof pageWidths;
  scroll?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  contentStyle?: ViewStyle;
  topInset?: boolean;
  embedded?: boolean;
}

export function Screen({ children, size = 'reading', scroll = true, header, footer, contentStyle, topInset = true, embedded = false }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { gutter, windowTop } = usePageLayout();
  const column = { ...centeredColumn(pageWidths[size]), paddingHorizontal: gutter };
  const content = <View style={[styles.content, !scroll && styles.fill, column, topInset && { paddingTop: windowTop }, contentStyle]}>{children}</View>;

  return (
    <SafeAreaView edges={embedded ? [] : topInset ? ['top', 'left', 'right'] : ['left', 'right']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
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
          <View style={column}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: 64 },
  content: { flexGrow: 1, paddingBottom: 32 },
  fill: { flex: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
});
