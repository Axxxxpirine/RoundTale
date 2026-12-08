import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';
import { AppIcon } from '@/components/ui/AppIcon';
import { Screen } from '@/components/ui/Screen';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import type { Notification } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { formatDate } from '@/domain/dateFormat';

export default function NotificationsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const notifications = useAppStore((state) => state.notifications);
  const markRead = useAppStore((state) => state.markNotificationsRead);
  useEffect(() => {
    markRead();
  }, [markRead]);

  const openNotification = (notice: Notification) => {
    if (notice.kind === 'friendRequest') {
      router.dismissTo('/(tabs)/friends');
      return;
    }
    if (notice.targetId) router.push(`/game/${notice.targetId}`);
  };

  const actionLabel = (notice: Notification) => notice.kind === 'friendRequest'
    ? t('notifications.openFriendRequests')
    : t('notifications.openGame');

  return (
    <Screen scroll={false} topInset={false} contentStyle={styles.screen}>
      <Stack.Screen options={{ title: t('notifications.title'), headerLeft: () => <NavigationBackButton fallback="/(tabs)" /> }} />
      <FlatList
        data={notifications}
        keyExtractor={(notice) => notice.id}
        renderItem={({ item: notice }) => {
          const actionable = notice.kind === 'friendRequest' || notice.targetId !== null;
          return (
            <Pressable
              accessibilityRole={actionable ? 'button' : undefined}
              accessibilityLabel={`${notice.title}. ${notice.body}`}
              accessibilityHint={actionable ? actionLabel(notice) : undefined}
              disabled={!actionable}
              onPress={() => openNotification(notice)}
              style={({ pressed }) => [styles.row, { borderColor: theme.colors.line, opacity: pressed ? 0.68 : 1 }]}
            >
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.icon, { backgroundColor: theme.colors.atlas }]}><AppIcon name={notice.kind === 'friendRequest' ? 'personAdd' : notice.kind === 'ratingReminder' ? 'starEmpty' : 'navigate'} size={21} color={theme.colors.teal} /></View>
              <View style={styles.body}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.title, { color: theme.colors.text }]}>{notice.title}</Text><Text maxFontSizeMultiplier={1.5} numberOfLines={3} style={[styles.message, { color: theme.colors.textMuted }]}>{notice.body}</Text><Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={[styles.time, { color: theme.colors.textMuted }]}>{formatDate(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }, notice.createdAt)}</Text></View>
              {actionable ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.chevron}><AppIcon name="chevron" size={20} color={theme.colors.textMuted} /></View> : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={<EmptyState title={t('notifications.empty')} icon="notificationsOff" />}
        contentContainerStyle={[styles.content, notifications.length === 0 && styles.emptyContent]}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingBottom: 0 },
  content: { paddingBottom: 64 },
  emptyContent: { flexGrow: 1 },
  row: { minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 16 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 16, fontWeight: '700' },
  message: { fontSize: 14 },
  time: { fontSize: 11, marginTop: 4 },
  chevron: { width: 24, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
});
