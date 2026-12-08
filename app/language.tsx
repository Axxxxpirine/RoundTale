import { Stack, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppIcon } from '@/components/ui/AppIcon';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { Screen } from '@/components/ui/Screen';
import { APP_LOCALES, LOCALE_AUTONYMS, toAppLocale, type AppLocale } from '@/i18n/locales';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

export default function LanguageScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const setLocale = useAppStore((state) => state.setLocale);
  const current = toAppLocale(i18n.language);

  const choose = (locale: AppLocale) => {
    setLocale(locale);
    void i18n.changeLanguage(locale);
    if (router.canGoBack()) router.back();
  };

  return (
    <Screen topInset={false}>
      <Stack.Screen options={{ title: t('settings.language'), headerLeft: () => <NavigationBackButton fallback="/settings" /> }} />
      <View style={[styles.list, { borderColor: theme.colors.line }]}>
        {APP_LOCALES.map((locale, index) => {
          const selected = locale === current;
          return (
            <Pressable
              key={locale}
              testID={`language-${locale}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => choose(locale)}
              style={[styles.row, index > 0 && [styles.rowDivided, { borderTopColor: theme.colors.line }]]}
            >
              <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.text }]}>{LOCALE_AUTONYMS[locale]}</Text>
              {selected ? <AppIcon name="check" size={18} color={theme.colors.teal} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  rowDivided: { borderTopWidth: StyleSheet.hairlineWidth },
  label: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
});
