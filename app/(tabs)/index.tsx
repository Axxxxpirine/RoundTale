import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GameRow } from '@/components/game/GameRow';
import { TableCircuit } from '@/components/game/TableCircuit';
import { AppIcon } from '@/components/ui/AppIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { usePageLayout } from '@/components/ui/layout';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { greetingKey } from '@/domain/greeting';
import { firebaseEmulatorsEnabled } from '@/services/firebase/client';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { twoColumns, compactDashboard } = usePageLayout();
  const games = useAppStore((state) => state.games);
  const user = useAppStore((state) => state.user);
  const notifications = useAppStore((state) => state.notifications);
  const activeGame = games.find((game) => game.status === 'live' || game.status === 'paused');
  const activeGameIsPending = activeGame?.participants.some((participant) => participant.userId === user?.uid && participant.response === 'pending') ?? false;
  const recentGames = games.filter((game) => game.status === 'completed').slice(0, compactDashboard ? 4 : twoColumns ? 5 : 2);
  const unread = notifications.filter((notice) => notice.readAt === null).length;
  const secondaryAction = activeGame ? (
    <Pressable accessibilityRole="button" accessibilityLabel={t('home.newGame')} onPress={() => router.push('/game/new')} style={styles.secondaryAction}>
      <AppIcon name="add" size={20} color={theme.colors.teal} />
      <Text maxFontSizeMultiplier={1.8} style={[styles.secondaryLabel, { color: theme.colors.teal }]}>{t('home.newGame')}</Text>
    </Pressable>
  ) : null;

  return (
    <Screen size={twoColumns ? 'dashboard' : 'reading'}>
      <View style={[styles.header, compactDashboard && styles.compactHeader]}>
        <View style={styles.titleBlock}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.35} numberOfLines={2} style={[styles.title, { color: theme.colors.text }]}>
            {t(greetingKey(), { name: user?.displayName ?? '' })}
          </Text>
          {firebaseEmulatorsEnabled ? (
            <Text maxFontSizeMultiplier={1.2} numberOfLines={2} style={[styles.backendLabel, { color: theme.colors.textMuted }]}>
              {t('common.localBackend')}
            </Text>
          ) : null}
        </View>
        {compactDashboard && secondaryAction}
        <Pressable
          testID="home-notifications"
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? t('home.notificationsUnread', { count: unread }) : t('home.notifications')}
          onPress={() => router.push('/notifications')}
          style={styles.notificationButton}
        >
          <AppIcon name="notifications" size={25} color={theme.colors.text} />
          {unread > 0 ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.badge, { backgroundColor: theme.colors.coral }]}><Text maxFontSizeMultiplier={1.3} style={[styles.badgeText, { color: theme.colors.actionText }]}>{unread > 99 ? '99+' : unread}</Text></View> : null}
        </Pressable>
      </View>

      <View style={twoColumns && styles.columns}>
        <View style={twoColumns && styles.column}>
          <View style={styles.activeGameSlot}>
            {activeGame ? (
              <TableCircuit game={activeGame} onPress={() => router.push(`/game/${activeGame.id}`)} />
            ) : (
              <EmptyState title={t('home.noActive')} body={t('home.noActiveBody')} icon="timer" />
            )}
          </View>

          <View style={styles.actions}>
            <PrimaryButton
              label={activeGame ? t(activeGameIsPending ? 'home.viewInvite' : 'home.resume') : t('home.newGame')}
              icon={activeGame ? (activeGameIsPending ? 'pending' : 'play') : 'add'}
              onPress={() => activeGame ? router.push(`/game/${activeGame.id}`) : router.push('/game/new')}
            />
            {!compactDashboard && secondaryAction}
          </View>
        </View>
        <View style={twoColumns && styles.column}>
          <SectionHeader title={t('home.recent')} />
          {recentGames.length > 0
            ? recentGames.map((game) => <GameRow key={game.id} game={game} onPress={() => router.push(`/game/${game.id}`)} />)
            : <Text maxFontSizeMultiplier={1.5} style={[styles.noRecent, { color: theme.colors.textMuted }]}>{t('games.empty')}</Text>}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { width: '100%', flexDirection: 'row', justifyContent: 'space-between' },
  column: { width: '48%' },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingTop: 8, marginBottom: 24 },
  compactHeader: { minHeight: 60, marginBottom: 8, gap: 16, alignItems: 'center' },
  titleBlock: { flex: 1, paddingRight: 12 },
  title: { fontSize: 34, letterSpacing: -1.1, fontWeight: '700' },
  backendLabel: { fontSize: 11, marginTop: 4, letterSpacing: 0.35, fontWeight: '700' },
  notificationButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10, fontWeight: '800' },
  activeGameSlot: { width: '100%', marginBottom: 16 },
  actions: { gap: 4 },
  secondaryAction: { minHeight: 48, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryLabel: { flexShrink: 1, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  noRecent: { minHeight: 56, paddingVertical: 16, fontSize: 14 },
});
