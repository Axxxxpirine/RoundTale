import { Stack, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';

export default function NotFoundScreen() {
  const { t } = useTranslation();

  return (
    <Screen topInset={false}>
      <Stack.Screen options={{
        title: t('navigation.notFoundTitle'),
        headerLeft: () => <NavigationBackButton fallback="/(tabs)" />,
      }} />
      <EmptyState title={t('navigation.notFoundTitle')} body={t('navigation.notFoundBody')} icon="warning" />
      <View style={styles.action}>
        <PrimaryButton label={t('navigation.returnHome')} icon="home" onPress={() => router.replace('/(tabs)')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ action: { marginTop: 16 } });
