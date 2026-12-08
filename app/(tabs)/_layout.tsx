import { useCallback } from 'react';
import { Redirect, Tabs } from 'expo-router';
// expo-router 57 ships the default tab bar only here (its public `expo-router/react-navigation`
// entry does not export it); it is wrapped to put the banner above it. Check this import
// when upgrading expo-router.
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import type { ColorValue } from 'react-native';

import { AdBanner } from '@/components/ui/AdBanner';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const user = useAppStore((state) => state.user);
  // Stable across renders, so the tab bar and its banner are not rebuilt by every re-render.
  const tabBar = useCallback((props: BottomTabBarProps) => (
    <>
      <AdBanner />
      <BottomTabBar {...props} />
    </>
  ), []);
  if (!user) return <Redirect href="/(auth)/sign-in" />;

  const icon = (name: AppIconName) => ({ color, size }: { color: ColorValue; size: number }) => (
    <AppIcon name={name} color={color} size={size} />
  );

  return (
    <Tabs
      tabBar={tabBar}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.coral,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarStyle: { backgroundColor: theme.colors.background, borderTopColor: theme.colors.line },
        sceneStyle: { backgroundColor: theme.colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.home'), tabBarButtonTestID: 'tab-home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="games" options={{ title: t('nav.games'), tabBarButtonTestID: 'tab-games', tabBarIcon: icon('games') }} />
      <Tabs.Screen name="friends" options={{ title: t('nav.friends'), tabBarButtonTestID: 'tab-friends', tabBarIcon: icon('friends') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarButtonTestID: 'tab-profile', tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}
