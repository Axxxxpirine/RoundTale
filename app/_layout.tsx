import '@/i18n';

import { useEffect, useMemo, useState } from 'react';
import { getLocales } from 'expo-localization';
import { resolveProfileLocale, toAppLocale } from '@/i18n/locales';
import NetInfo from '@react-native-community/netinfo';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useAppStore } from '@/store/useAppStore';
import { useMonetizationStore } from '@/store/useMonetizationStore';
import { startAds } from '@/services/ads';
import { startPurchases } from '@/services/purchases';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePageLayout } from '@/components/ui/layout';
import { subscribeBlockedUsers } from '@/services/firebase/blocks';
import { ConnectivityBanner } from '@/components/ui/ConnectivityBanner';
import { ThemeProvider, useTheme } from '@/theme/useTheme';
import {
  checkRestoredAccount,
  currentFirebaseUid,
  firebaseEnabled,
  subscribeRemoteFriends,
  subscribeRemoteGames,
  subscribeRemoteGuests,
  subscribeRemoteNotifications,
  subscribeFirebaseSession,
  verifyFirebaseSession,
} from '@/services/firebase/client';

export default function RootLayout() {
  return (
    <ThemeProvider>
      <RootNavigation />
    </ThemeProvider>
  );
}

function RootNavigation() {
  const theme = useTheme();
  const { i18n } = useTranslation();
  const storedLocale = useAppStore((state) => state.user?.locale);
  // A bare `fr` / `en` from version 1.0.2 is resolved against the phone, never written back.
  const locale = useMemo(() => (storedLocale ? resolveProfileLocale(storedLocale, getLocales()) : undefined), [storedLocale]);
  const userId = useAppStore((state) => state.user?.uid);
  const generation = useAppStore((state) => state.sessionGeneration);
  const deletionPending = useAppStore((state) => state.deletionPending);
  const [attempt, setAttempt] = useState(0);
  const replaceRemoteGames = useAppStore((state) => state.replaceRemoteGames);
  const replaceRemoteFriends = useAppStore((state) => state.replaceRemoteFriends);
  const replaceRemoteGuests = useAppStore((state) => state.replaceRemoteGuests);
  const replaceRemoteNotifications = useAppStore((state) => state.replaceRemoteNotifications);
  const clearSession = useAppStore((state) => state.clearSession);
  const hydrated = useAppStore((state) => state.hydrated);
  const [offline, setOffline] = useState<boolean | undefined>();
  // undefined until Firebase has restored (or failed to restore) its persisted session.
  const [firebaseUid, setFirebaseUid] = useState<string | null | undefined>(undefined);
  const [section] = useSegments();
  const canShowAds = section === '(tabs)' || section === 'settings';

  useEffect(() => NetInfo.addEventListener((state) => {
    setOffline(state.isConnected === false || state.isInternetReachable === false);
  }), []);

  useEffect(() => {
    // Don't present a consent form over sign-in or a game opened by deep link.
    if (offline !== false || !canShowAds || !userId || deletionPending || (firebaseEnabled && firebaseUid !== userId)) return;
    let active = true;
    let busy = false;
    const refresh = () => {
      if (!active || busy || !useMonetizationStore.persist.hasHydrated()) return;
      busy = true;
      void startPurchases().catch(() => undefined)
        .then(() => { if (active) return startAds(); })
        .finally(() => { busy = false; });
    };
    const stop = useMonetizationStore.persist.onFinishHydration(refresh);
    refresh();
    const foreground = AppState.addEventListener('change', (state) => {
      const { removeAdsPrice, adsReady, adsRemoved } = useMonetizationStore.getState();
      if (state === 'active' && (!removeAdsPrice || (!adsRemoved && !adsReady))) refresh();
    });
    return () => { active = false; stop(); foreground.remove(); };
  }, [offline, canShowAds, userId, firebaseUid, deletionPending]);

  useEffect(() => {
    if (locale && i18n.language !== locale) void i18n.changeLanguage(locale);
  }, [i18n, locale]);

  useEffect(() => {
    if (!firebaseEnabled) return;
    let unsubscribe: (() => void) | undefined;
    let active = true;
    void subscribeFirebaseSession((uid) => { if (active) setFirebaseUid(uid); })
      .then((stop) => { if (active) unsubscribe = stop; else stop(); })
      .catch(() => { if (active) useAppStore.setState({ syncError: true }); });
    // A deleted or disabled account is only noticed when the session is checked.
    void verifyFirebaseSession().catch(() => { if (active) useAppStore.setState({ syncError: true }); });
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') void verifyFirebaseSession().catch(() => { if (active) useAppStore.setState({ syncError: true }); });
    });
    return () => {
      active = false;
      unsubscribe?.();
      foreground.remove();
    };
  }, [attempt]);

  useEffect(() => {
    // The stored profile must match the Firebase session: a revoked, deleted or
    // different account sends the person back to sign-in with no leftover data.
    if (!firebaseEnabled || !hydrated || firebaseUid === undefined || !userId) return;
    if (firebaseUid === userId) return;
    let active = true;
    // The listener can lag behind a sign-in that just completed; trust the live session.
    void currentFirebaseUid().then((uid) => {
      if (!active || generation !== useAppStore.getState().sessionGeneration || uid === useAppStore.getState().user?.uid) return;
      clearSession();
      router.replace('/(auth)/sign-in');
    }).catch(() => undefined);
    return () => { active = false; };
  }, [clearSession, firebaseUid, generation, hydrated, userId]);

  useEffect(() => {
    if (!firebaseEnabled || !userId || userId !== firebaseUid || offline !== false || deletionPending) return;
    const group = subscriptionGroup(generation);
    void checkRestoredAccount(userId).then(group.guard((status: 'active' | 'deleting') => {
      if (status === 'deleting') useAppStore.setState({ deletionPending: true });
    })).catch(group.fail);
    return group.stop;
  }, [attempt, deletionPending, firebaseUid, generation, offline, userId]);

  useEffect(() => {
    if (deletionPending || !firebaseEnabled || !userId || userId !== firebaseUid) return;
    const group = subscriptionGroup(generation);
    group.add(subscribeRemoteGames(userId, group.guard(replaceRemoteGames), group.fail, group.guard(useAppStore.getState().confirmGame)));
    group.add(subscribeRemoteFriends(userId, group.guard(replaceRemoteFriends), group.fail));
    group.add(subscribeRemoteGuests(userId, group.guard(replaceRemoteGuests), group.fail));
    group.add(subscribeBlockedUsers(userId, group.guard(useAppStore.getState().replaceBlockedUsers), group.fail));
    return group.stop;
  }, [attempt, deletionPending, firebaseUid, generation, replaceRemoteFriends, replaceRemoteGames, replaceRemoteGuests, userId]);

  // Changing the language only needs to reload notification texts.
  useEffect(() => {
    if (deletionPending || !firebaseEnabled || !userId || userId !== firebaseUid) return;
    const group = subscriptionGroup(generation);
    group.add(subscribeRemoteNotifications(userId, locale ?? toAppLocale(i18n.language), group.guard(replaceRemoteNotifications), group.fail));
    return group.stop;
  }, [attempt, deletionPending, firebaseUid, generation, i18n, locale, replaceRemoteNotifications, userId]);

  return (
    <View style={styles.root}>
      <StatusBar style={offline ? (theme.dark ? 'dark' : 'light') : (theme.dark ? 'light' : 'dark')} />
      {!deletionPending && <SyncStatus offline={offline === true} refresh={() => {
        useAppStore.setState({ syncError: false });
        setAttempt((value) => value + 1);
      }} />}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.colors.background },
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: theme.colors.text,
          headerTitleStyle: { color: theme.colors.text, fontFamily: theme.typography.display, fontSize: 17, fontWeight: '600' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'default',
        }}
      >
        <Stack.Protected guard={!deletionPending}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="game/new" options={{ presentation: 'modal', gestureEnabled: true }} />
          <Stack.Screen name="game/[id]/index" />
          <Stack.Screen name="game/[id]/finish" options={{ presentation: 'formSheet' }} />
          <Stack.Screen name="game/[id]/edit" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="language" />
          <Stack.Screen name="legal" />
          <Stack.Screen name="link-account" />
        </Stack.Protected>
        <Stack.Screen name="settings" />
      </Stack>
    </View>
  );
}

// Each listener owns its cleanup even when another listener fails at startup.
// Generation also protects a sign-out followed by a sign-in to the same uid.
function subscriptionGroup(generation: number) {
  let active = true;
  const stops: Array<() => void> = [];
  const current = () => active && generation === useAppStore.getState().sessionGeneration;
  const fail = () => { if (current()) useAppStore.setState({ syncError: true }); };
  return {
    fail,
    guard: <T,>(callback: (value: T) => void) => (value: T) => { if (current()) callback(value); },
    add: (subscription: Promise<() => void>) => {
      void subscription.then((stop) => { if (current()) stops.push(stop); else stop(); }).catch(fail);
    },
    stop: () => { active = false; stops.forEach((stop) => stop()); },
  };
}

function SyncStatus({ offline, refresh }: { offline: boolean; refresh: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { top, left, right } = useSafeAreaInsets();
  const { windowTop } = usePageLayout();
  const syncError = useAppStore((state) => state.syncError);
  const pending = useAppStore((state) => state.pendingGames);
  const failed = Object.keys(pending).find((id) => pending[id] === 'failed');
  const title = useAppStore((state) => {
    const game = failed ? state.games.find((item) => item.id === failed) : undefined;
    return game ? game.participants.map((p) => p.displayName).join(', ') : '';
  });
  const saving = Object.keys(pending).length > 0;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!saving) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), 1500);
    return () => clearTimeout(timer);
  }, [saving]);
  if (!failed && !syncError && !(slow && saving)) return <ConnectivityBanner offline={offline} />;
  const color = theme.colors.background;
  const discard = () => {
    if (!failed) return;
    Alert.alert(t('common.discard'), t('common.discardBody', { name: title }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.discard'), style: 'destructive', onPress: () => useAppStore.getState().discardGame(failed) },
    ]);
  };
  return (
    <View style={[styles.sync, { paddingTop: top + windowTop, paddingLeft: left + 12, paddingRight: right + 12, backgroundColor: theme.colors.text }]}>
      <Text accessibilityRole="alert" style={[styles.message, { color }]}>
        {failed ? t('common.unsaved', { name: title }) : syncError ? t('common.syncError') : t('common.saving')}
      </Text>
      {failed || syncError ? (
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => failed ? void useAppStore.getState().retryGame(failed) : refresh()}>
          <Text style={[styles.actionText, { color }]}>{t('common.retry')}</Text>
        </Pressable>
      ) : null}
      {failed ? (
        <Pressable accessibilityRole="button" style={styles.action} onPress={discard}>
          <Text style={[styles.actionText, { color }]}>{t('common.discard')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  sync: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 14 },
  message: { flexGrow: 1, flexShrink: 1, flexBasis: 160, fontSize: 13, paddingVertical: 8 },
  action: { minHeight: 44, justifyContent: 'center' },
  actionText: { fontWeight: '700', fontSize: 14 },
});
