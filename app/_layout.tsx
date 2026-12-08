import '@/i18n';

import { useEffect, useMemo, useState } from 'react';
import { getLocales } from 'expo-localization';
import { resolveProfileLocale, toAppLocale } from '@/i18n/locales';
import NetInfo from '@react-native-community/netinfo';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppState, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useAppStore } from '@/store/useAppStore';
import { useMonetizationStore } from '@/store/useMonetizationStore';
import { startAds } from '@/services/ads';
import { startPurchases } from '@/services/purchases';
import { ConnectivityBanner } from '@/components/ui/ConnectivityBanner';
import { ThemeProvider, useTheme } from '@/theme/useTheme';
import {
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
  const replaceRemoteGames = useAppStore((state) => state.replaceRemoteGames);
  const replaceRemoteFriends = useAppStore((state) => state.replaceRemoteFriends);
  const replaceRemoteGuests = useAppStore((state) => state.replaceRemoteGuests);
  const replaceRemoteNotifications = useAppStore((state) => state.replaceRemoteNotifications);
  const clearSession = useAppStore((state) => state.clearSession);
  const hydrated = useAppStore((state) => state.hydrated);
  const [offline, setOffline] = useState(false);
  // undefined until Firebase has restored (or failed to restore) its persisted session.
  const [firebaseUid, setFirebaseUid] = useState<string | null | undefined>(undefined);

  useEffect(() => NetInfo.addEventListener((state) => setOffline(state.isConnected === false)), []);

  useEffect(() => {
    // The App Store says first whether "Remove ads" is owned; only then is consent asked.
    const start = () => { void startPurchases().catch(() => undefined).finally(() => { void startAds(); }); };
    if (useMonetizationStore.persist.hasHydrated()) {
      start();
      return undefined;
    }
    return useMonetizationStore.persist.onFinishHydration(start);
  }, []);

  useEffect(() => {
    if (locale && i18n.language !== locale) void i18n.changeLanguage(locale);
  }, [i18n, locale]);

  useEffect(() => {
    if (!firebaseEnabled) return;
    let unsubscribe: (() => void) | undefined;
    let active = true;
    void subscribeFirebaseSession((uid) => { if (active) setFirebaseUid(uid); })
      .then((stop) => { if (active) unsubscribe = stop; else stop(); })
      .catch(() => undefined);
    // A deleted or disabled account is only noticed when the session is checked.
    void verifyFirebaseSession();
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') void verifyFirebaseSession();
    });
    return () => {
      active = false;
      unsubscribe?.();
      foreground.remove();
    };
  }, []);

  useEffect(() => {
    // The stored profile must match the Firebase session: a revoked, deleted or
    // different account sends the person back to sign-in with no leftover data.
    if (!firebaseEnabled || !hydrated || firebaseUid === undefined || !userId) return;
    if (firebaseUid === userId) return;
    let active = true;
    // The listener can lag behind a sign-in that just completed; trust the live session.
    void currentFirebaseUid().then((uid) => {
      if (!active || uid === useAppStore.getState().user?.uid) return;
      clearSession();
      router.replace('/(auth)/sign-in');
    }).catch(() => undefined);
    return () => { active = false; };
  }, [clearSession, firebaseUid, hydrated, userId]);

  useEffect(() => {
    if (!firebaseEnabled || !userId) return;
    let active = true;
    let unsubscribers: Array<() => void> = [];
    void Promise.all([
      subscribeRemoteGames(userId, replaceRemoteGames),
      subscribeRemoteFriends(userId, replaceRemoteFriends),
      subscribeRemoteGuests(userId, replaceRemoteGuests),
    ]).then((subscriptions) => {
      if (active) unsubscribers = subscriptions;
      else subscriptions.forEach((unsubscribe) => unsubscribe());
    }).catch(() => undefined);
    return () => {
      active = false;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [replaceRemoteFriends, replaceRemoteGames, replaceRemoteGuests, userId]);

  // Only the notification texts depend on the language: switching it must not re-read games.
  useEffect(() => {
    if (!firebaseEnabled || !userId) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void subscribeRemoteNotifications(userId, locale ?? toAppLocale(i18n.language), replaceRemoteNotifications)
      .then((stop) => { if (active) unsubscribe = stop; else stop(); })
      .catch(() => undefined);
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [i18n, locale, replaceRemoteNotifications, userId]);

  return (
    <View style={styles.root}>
      <StatusBar style={offline ? (theme.dark ? 'dark' : 'light') : (theme.dark ? 'light' : 'dark')} />
      <ConnectivityBanner offline={offline} />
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
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="game/new" options={{ presentation: 'modal', gestureEnabled: true }} />
        <Stack.Screen name="game/[id]/index" />
        <Stack.Screen name="game/[id]/finish" options={{ presentation: 'formSheet' }} />
        <Stack.Screen name="game/[id]/edit" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="language" />
        <Stack.Screen name="legal" />
        <Stack.Screen name="link-account" />
      </Stack>
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
