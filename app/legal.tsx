import { Stack } from 'expo-router';
import { Alert, Linking, Pressable, StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { Screen } from '@/components/ui/Screen';
import { SCRYFALL_USAGE_URL, WIZARDS_FAN_CONTENT_POLICY_URL } from '@/config/legal';
import { SUPPORT_EMAIL } from '@/config/support';
import { useTheme } from '@/theme/useTheme';

const references = [
  { key: 'wizardsPolicy', url: WIZARDS_FAN_CONTENT_POLICY_URL },
  { key: 'scryfallPolicy', url: SCRYFALL_USAGE_URL },
] as const;

export default function LegalScreen() {
  const { t } = useTranslation();
  const theme = useTheme();

  const openReference = (url: string) => {
    void Linking.openURL(url).catch(() => Alert.alert(t('legal.title'), t('settings.linkError', { email: SUPPORT_EMAIL })));
  };

  return (
    <Screen topInset={false}>
      <Stack.Screen options={{ title: t('legal.title'), headerLeft: () => <NavigationBackButton fallback="/(auth)/sign-in" /> }} />
      {(['unofficial', 'ownership', 'scryfall', 'thirdParty'] as const).map((key) => (
        <Text key={key} maxFontSizeMultiplier={1.5} style={[styles.paragraph, { color: theme.colors.text }]}>{t(`legal.${key}`)}</Text>
      ))}
      {references.map(({ key, url }) => (
        <Pressable key={key} testID={`legal-${key}`} accessibilityRole="link" onPress={() => openReference(url)} style={[styles.link, { borderColor: theme.colors.line }]}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.linkText, { color: theme.colors.teal }]}>{t(`legal.${key}`)}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  paragraph: { fontSize: 16, lineHeight: 24, marginTop: 20 },
  link: { minHeight: 48, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 14 },
  linkText: { fontSize: 16, fontWeight: '600' },
});
