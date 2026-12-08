import { Stack, router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppIcon } from '@/components/ui/AppIcon';
import { useTheme } from '@/theme/useTheme';

export default function GamesLayout() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: theme.colors.background },
        headerLargeTitleEnabled: false,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: theme.colors.background },
        headerTitleStyle: { color: theme.colors.text },
        headerTintColor: theme.colors.text,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: t('games.title'),
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={t('home.newGame')} onPress={() => router.push('/game/new')} style={styles.action}>
              <AppIcon name="addCircle" size={27} color={theme.colors.coral} />
            </Pressable>
          ),
        }}
      />
    </Stack>
  );
}

const styles = StyleSheet.create({
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
