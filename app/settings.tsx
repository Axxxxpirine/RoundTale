import { Stack, router } from 'expo-router';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppIcon } from '@/components/ui/AppIcon';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { privacyPolicyUrl, SUPPORT_EMAIL, SUPPORT_URL } from '@/config/support';
import { deleteFirebaseAccount, firebaseEnabled, signOutFirebase } from '@/services/firebase/client';
import { showAdPrivacyOptions } from '@/services/ads';
import { buyRemoveAds, restoreRemoveAds } from '@/services/purchases';
import { useMonetizationStore } from '@/store/useMonetizationStore';
import { authErrorKey, isAuthCancellation } from '@/services/firebase/authErrors';
import { LOCALE_AUTONYMS, toAppLocale } from '@/i18n/locales';

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const signOut = useAppStore((state) => state.signOut);
  const clearSession = useAppStore((state) => state.clearSession);
  const user = useAppStore((state) => state.user);
  const [deleting, setDeleting] = useState(false);
  const adsRemoved = useMonetizationStore((state) => state.adsRemoved);
  const removeAdsPrice = useMonetizationStore((state) => state.removeAdsPrice);
  const privacyOptionsRequired = useMonetizationStore((state) => state.privacyOptionsRequired);
  const [buying, setBuying] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const removeAds = async () => {
    setBuying(true);
    const outcome = await buyRemoveAds();
    setBuying(false);
    if (outcome === 'purchased') Alert.alert(t('settings.ads'), t('settings.adsRemoved'));
    else if (outcome === 'failed') Alert.alert(t('settings.ads'), t('settings.purchaseError'));
  };

  const restore = async () => {
    setRestoring(true);
    const restored = await restoreRemoveAds().catch(() => null);
    setRestoring(false);
    if (restored === null) Alert.alert(t('settings.ads'), t('settings.purchaseError'));
    else Alert.alert(t('settings.ads'), restored ? t('settings.adsRemoved') : t('settings.restoreNone'));
  };
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [leaving, setLeaving] = useState(false);

  const leave = async () => {
    setLeaving(true);
    await signOut();
    router.replace('/(auth)/sign-in');
  };

  const openLink = (url: string) => {
    void Linking.openURL(url).catch(() => Alert.alert(t('settings.support'), t('settings.linkError', { email: SUPPORT_EMAIL })));
  };

  // Firebase asks for a recent sign-in before deleting an account; email accounts confirm their password.
  const askPassword = () => new Promise<string | null>((resolve) => {
    // Alert.prompt only exists on iOS, the only platform RoundTale ships on.
    if (Platform.OS !== 'ios') {
      resolve(null);
      return;
    }
    Alert.prompt(t('settings.confirmPasswordTitle'), t('settings.confirmPasswordBody'), [
      { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(null) },
      { text: t('settings.delete'), style: 'destructive', onPress: (password?: string) => resolve(password ?? '') },
    ], 'secure-text');
  });

  const confirmDelete = () => Alert.alert(t('settings.delete'), t('settings.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('settings.delete'), style: 'destructive', onPress: () => {
        void (async () => {
          setDeleting(true);
          setDeleteError(null);
          try {
            if (firebaseEnabled && user?.uid) {
              await deleteFirebaseAccount(askPassword);
              await signOutFirebase().catch(() => undefined);
            }
            clearSession();
            router.replace('/(auth)/sign-in');
          } catch (error) {
            setDeleting(false);
            if (isAuthCancellation(error)) return;
            setDeleteError(authErrorKey(error) === 'auth.errors.wrongCredentials' ? t('settings.deleteWrongPassword') : t('settings.deleteError'));
          }
        })();
      },
    },
  ]);

  return (
    <Screen topInset={false}>
      <Stack.Screen options={{ title: t('settings.title'), headerLeft: () => <NavigationBackButton fallback="/(tabs)/profile" /> }} />
      {user?.guest ? (
        <View testID="settings-guest" style={[styles.guestCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.guestTitle, { color: theme.colors.text }]}>{t('settings.guestTitle')}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[styles.guestBody, { color: theme.colors.textMuted }]}>{t('settings.guestBody')}</Text>
          <PrimaryButton testID="settings-link-account" label={t('settings.linkAccount')} icon="personAdd" onPress={() => router.push('/link-account')} />
        </View>
      ) : null}
      <SectionHeader title={t('settings.language')} />
      <Pressable testID="settings-language" accessibilityRole="button" accessibilityLabel={`${t('settings.language')}, ${LOCALE_AUTONYMS[toAppLocale(i18n.language)]}`} onPress={() => router.push('/language')} style={[styles.linkRow, styles.languageRow, { borderColor: theme.colors.line }]}>
        <Text maxFontSizeMultiplier={1.5} style={[styles.linkText, { color: theme.colors.text }]}>{LOCALE_AUTONYMS[toAppLocale(i18n.language)]}</Text>
        <AppIcon name="chevron" size={15} color={theme.colors.textMuted} />
      </Pressable>
      <SectionHeader title={t('settings.ads')} />
      {adsRemoved ? (
        <Text testID="settings-ads-removed" maxFontSizeMultiplier={1.5} style={[styles.disclaimer, { color: theme.colors.textMuted }]}>{t('settings.adsRemoved')}</Text>
      ) : (
        <View style={styles.adsBlock}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.adsBody, { color: theme.colors.textMuted }]}>{t('settings.adsBody')}</Text>
          <PrimaryButton testID="settings-remove-ads" label={removeAdsPrice ? t('settings.removeAdsPrice', { price: removeAdsPrice }) : t('settings.removeAds')} icon="star" loading={buying} disabled={restoring} onPress={() => void removeAds()} />
          <PrimaryButton testID="settings-restore-purchases" tone="secondary" label={t('settings.restorePurchases')} loading={restoring} disabled={buying} onPress={() => void restore()} />
        </View>
      )}
      <SectionHeader title={t('settings.privacy')} />
      <View style={[styles.links, { borderColor: theme.colors.line }]}>
        <Pressable testID="settings-privacy-policy" accessibilityRole="link" onPress={() => openLink(privacyPolicyUrl(i18n.language))} style={styles.linkRow}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.linkText, { color: theme.colors.text }]}>{t('settings.privacyPolicy')}</Text>
          <AppIcon name="chevron" size={15} color={theme.colors.textMuted} />
        </Pressable>
        {privacyOptionsRequired && !adsRemoved ? (
          <Pressable testID="settings-ad-privacy" accessibilityRole="button" onPress={() => void showAdPrivacyOptions().catch(() => undefined)} style={[styles.linkRow, styles.linkRowDivided, { borderTopColor: theme.colors.line }]}>
            <Text maxFontSizeMultiplier={1.5} style={[styles.linkText, { color: theme.colors.text }]}>{t('settings.adPrivacy')}</Text>
            <AppIcon name="chevron" size={15} color={theme.colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable testID="settings-support" accessibilityRole="link" accessibilityHint={SUPPORT_EMAIL} onPress={() => openLink(SUPPORT_URL)} style={[styles.linkRow, styles.linkRowDivided, { borderTopColor: theme.colors.line }]}>
          <Text maxFontSizeMultiplier={1.5} style={[styles.linkText, { color: theme.colors.text }]}>{t('settings.support')}</Text>
          <AppIcon name="chevron" size={15} color={theme.colors.textMuted} />
        </Pressable>
      </View>
      <Text maxFontSizeMultiplier={1.5} style={[styles.disclaimer, { color: theme.colors.textMuted }]}>{t('settings.disclaimer')}</Text>
      <Pressable testID="settings-legal" accessibilityRole="link" onPress={() => router.push('/legal')} style={styles.linkRow}>
        <Text maxFontSizeMultiplier={1.5} style={[styles.linkText, { color: theme.colors.teal }]}>{t('legal.title')}</Text>
        <AppIcon name="chevron" size={15} color={theme.colors.textMuted} />
      </Pressable>
      {user?.guest ? null : <PrimaryButton testID="settings-sign-out" tone="secondary" label={t('profile.signOut')} icon="signOut" loading={leaving} onPress={() => void leave()} />}
      <View style={styles.dangerZone}>
        <PrimaryButton testID="settings-delete-account" tone="danger" label={t('settings.delete')} icon="trash" loading={deleting} onPress={confirmDelete} />
        {deleteError ? <Text accessibilityRole="alert" style={[styles.deleteError, { color: theme.colors.error }]}>{deleteError}</Text> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  languageRow: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 24 },
  links: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 16 },
  linkRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  linkRowDivided: { borderTopWidth: StyleSheet.hairlineWidth },
  linkText: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
  disclaimer: { fontSize: 14, marginBottom: 24 },
  dangerZone: { marginTop: 40 },
  adsBlock: { gap: 12, marginBottom: 8 },
  adsBody: { fontSize: 14, lineHeight: 20 },
  guestCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 10, marginTop: 8 },
  guestTitle: { fontSize: 17, fontWeight: '700' },
  guestBody: { fontSize: 14, lineHeight: 20 },
  deleteError: { marginTop: 10, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
});
