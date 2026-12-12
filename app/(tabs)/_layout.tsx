import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { type ColorValue, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePageLayout } from '@/components/ui/layout';
import { AdBanner, useBannerSlot } from '@/components/ui/AdBanner';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { sidebar, sidebarWidth, windowTop } = usePageLayout();
  const insets = useSafeAreaInsets();
  const banner = useBannerSlot();
  const user = useAppStore((state) => state.user);
  if (!user) return <Redirect href="/(auth)/sign-in" />;

  const icon = (name: AppIconName) => ({ color, size }: { color: ColorValue; size: number }) => (
    <AppIcon name={name} color={color} size={size} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Tabs
        safeAreaInsets={{ top: insets.top + windowTop, bottom: banner ? 0 : insets.bottom }}
        screenOptions={{
          headerShown: false,
          tabBarPosition: sidebar ? 'left' : 'bottom',
          ...(sidebar && {
            tabBarLabelPosition: 'beside-icon' as const,
            tabBarActiveBackgroundColor: theme.colors.atlas,
            tabBarItemStyle: { minHeight: 52, marginVertical: 3 },
          }),
          tabBarActiveTintColor: theme.colors.coral,
          tabBarInactiveTintColor: theme.colors.textMuted,
          tabBarStyle: {
            backgroundColor: theme.colors.background,
            borderColor: theme.colors.line,
            ...(sidebar && { width: sidebarWidth, minWidth: sidebarWidth }),
          },
          sceneStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Tabs.Screen name="index" options={{ title: t('nav.home'), tabBarButtonTestID: 'tab-home', tabBarIcon: icon('home') }} />
        <Tabs.Screen name="games" options={{ title: t('nav.games'), tabBarButtonTestID: 'tab-games', tabBarIcon: icon('games') }} />
        <Tabs.Screen name="friends" options={{ title: t('nav.friends'), tabBarButtonTestID: 'tab-friends', tabBarIcon: icon('friends') }} />
        <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarButtonTestID: 'tab-profile', tabBarIcon: icon('profile') }} />
      </Tabs>
      {banner && <AdBanner {...banner} />}
    </View>
  );
}
