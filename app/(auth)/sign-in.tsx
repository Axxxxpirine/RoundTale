import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { toAppLocale } from '@/i18n/locales';
import type { z } from 'zod';

import { centeredColumn, pageWidths, usePageLayout } from '@/components/ui/layout';
import { BrandMark } from '@/components/ui/BrandMark';
import { GoogleLogo } from '@/components/ui/GoogleLogo';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { privacyPolicyUrl, SUPPORT_EMAIL } from '@/config/support';
import { signInSchema } from '@/domain/schemas';
import { authErrorKey, isAuthCancellation } from '@/services/firebase/authErrors';
import {
  currentFirebaseUid, deleteFirebaseAccount, firebaseEnabled, isDeletionPending, loadProfile, registerEmail,
  sendReset, signInApple, signInEmail, signInGoogle, signInGuest, signOutFirebase, type FirebaseIdentity,
} from '@/services/firebase/client';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

type SignInValues = z.infer<typeof signInSchema>;

export default function SignInScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { wide, windowTop } = usePageLayout();
  const setAuthenticatedUser = useAppStore((state) => state.setAuthenticatedUser);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(Platform.OS === 'ios');
  const { control, setFocus, getValues, handleSubmit, formState: { errors } } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => setAppleAvailable(false));
  }, []);

  const completeFirebaseSignIn = async (identity: FirebaseIdentity, password?: string) => {
    // A previous cleanup can have removed the profile before it reached Firebase Auth.
    // Never invite the user to recreate it, and never resume deletion without confirmation.
    if (await isDeletionPending(identity.uid)) {
      const resume = await new Promise<boolean>((resolve) => {
        Alert.alert(t('settings.delete'), t('settings.resumeDeletion'), [
          { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
          { text: t('settings.delete'), style: 'destructive', onPress: () => resolve(true) },
        ]);
      });
      if (await currentFirebaseUid() !== identity.uid) return;
      if (!resume) {
        if (!identity.guest) await signOutFirebase();
        return;
      }
      try {
        await deleteFirebaseAccount(async () => password ?? null);
        await signOutFirebase().catch(() => undefined);
        useAppStore.getState().clearSession();
      } catch (error) {
        if (!isAuthCancellation(error)) setMessage(t('settings.deleteError'));
      }
      return;
    }
    // A new profile starts in the language the app is already shown in.
    const profile = await loadProfile(identity, toAppLocale(i18n.language));
    if (profile) {
      setAuthenticatedUser(profile);
      router.replace('/(tabs)');
      return;
    }
    router.push('/(auth)/profile');
  };

  const submitEmail = async (values: SignInValues) => {
    if (!firebaseEnabled) {
      setMessage(t('auth.unavailable'));
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const identity = creating ? await registerEmail(values.email, values.password) : await signInEmail(values.email, values.password);
      // The next screen replaces this one: an inline message would never be seen.
      if (creating) Alert.alert(t('auth.signUp'), t(identity.verificationSent === false ? 'auth.verifyFailed' : 'auth.verifySent'));
      await completeFirebaseSignIn(identity, values.password);
    } catch (error) {
      setMessage(t(authErrorKey(error)));
    } finally {
      setLoading(false);
    }
  };

  // No email, no provider: an anonymous account that can be linked later from Settings.
  const guestSignIn = async () => {
    if (!firebaseEnabled) {
      setMessage(t('auth.unavailable'));
      return;
    }
    setGuestLoading(true);
    setMessage(null);
    try {
      await completeFirebaseSignIn(await signInGuest());
    } catch (error) {
      if (__DEV__) console.warn('guest sign-in failed', error);
      setMessage(t(authErrorKey(error)));
    } finally {
      setGuestLoading(false);
    }
  };

  const providerSignIn = async (provider: 'apple' | 'google') => {
    if (loading || guestLoading) return;
    if (!firebaseEnabled) {
      setMessage(t('auth.unavailable'));
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      await completeFirebaseSignIn(provider === 'apple' ? await signInApple() : await signInGoogle());
    } catch (error) {
      if (isAuthCancellation(error)) return;
      if (__DEV__) console.warn(`${provider} sign-in failed`, error);
      setMessage(t(authErrorKey(error)));
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    const email = getValues('email')?.trim();
    if (!firebaseEnabled) {
      setMessage(t('auth.unavailable'));
      return;
    }
    if (!email) {
      setMessage(t('auth.errors.resetNeedsEmail'));
      return;
    }
    setMessage(null);
    try {
      await sendReset(email);
      Alert.alert(t('auth.forgot'), t('auth.resetSent'));
    } catch (error) {
      // Never reveal whether an address has an account.
      const key = authErrorKey(error);
      if (key === 'auth.errors.wrongCredentials') Alert.alert(t('auth.forgot'), t('auth.resetSent'));
      else setMessage(t(key));
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.keyboard, { backgroundColor: theme.colors.background, paddingTop: insets.top + windowTop }]}>
      <ScrollView
        contentContainerStyle={[styles.root, { paddingBottom: Math.max(insets.bottom, 24) }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, wide && styles.wideHero]}>
          <View style={styles.brandRow}>
            <BrandMark size={42} color={theme.colors.textMuted} accent={theme.colors.coral} />
            <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.brand, { color: theme.colors.text, fontFamily: theme.typography.display }]}>RoundTale</Text>
          </View>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.title, { color: theme.colors.text, fontFamily: theme.typography.display }]}>{t('auth.title')}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[styles.subtitle, { color: theme.colors.textMuted }]}>{t('auth.subtitle')}</Text>
        </View>

        <View style={styles.form}>
          <Controller control={control} name="email" render={({ field: { onChange, onBlur, value, ref } }) => (
            <View>
              <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.textMuted }]}>{t('auth.email')}</Text>
              <TextInput testID="auth-email" ref={ref} accessibilityHint={errors.email ? t('auth.emailError') : undefined} accessibilityLabel={t('auth.email')} autoCapitalize="none" autoComplete="email" keyboardType="email-address" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => setFocus('password')} onBlur={onBlur} onChangeText={onChange} value={value} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.email ? theme.colors.error : theme.colors.lineStrong }]} />
              {errors.email ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: theme.colors.error }]}>{t('auth.emailError')}</Text> : null}
            </View>
          )} />
          <Controller control={control} name="password" render={({ field: { onChange, onBlur, value, ref } }) => (
            <View>
              <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.textMuted }]}>{t('auth.password')}</Text>
              <TextInput testID="auth-password" ref={ref} accessibilityHint={errors.password ? t('auth.passwordError') : undefined} accessibilityLabel={t('auth.password')} autoComplete={creating ? 'new-password' : 'password'} secureTextEntry returnKeyType="go" onSubmitEditing={loading || guestLoading ? undefined : handleSubmit(submitEmail)} onBlur={onBlur} onChangeText={onChange} value={value} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.password ? theme.colors.error : theme.colors.lineStrong }]} />
              {errors.password ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: theme.colors.error }]}>{t('auth.passwordError')}</Text> : null}
            </View>
          )} />
          {message ? <Text accessibilityRole="alert" style={[styles.message, { color: theme.colors.error }]}>{message}</Text> : null}
          <PrimaryButton testID="auth-submit" label={creating ? t('auth.signUp') : t('auth.signIn')} icon="navigate" loading={loading} disabled={guestLoading} onPress={handleSubmit(submitEmail)} />
          <View style={styles.providerStack}>
            {appleAvailable ? (
              <View pointerEvents={loading || guestLoading ? 'none' : 'auto'} style={{ opacity: loading || guestLoading ? 0.5 : 1 }}>
                <AppleAuthentication.AppleAuthenticationButton
                  buttonStyle={theme.dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                  cornerRadius={12}
                  onPress={() => void providerSignIn('apple')}
                  style={styles.appleButton}
                />
              </View>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={t('auth.google')} disabled={loading || guestLoading} onPress={() => void providerSignIn('google')} style={[styles.provider, { borderColor: theme.colors.lineStrong }, guestLoading && styles.busy]}>
              <GoogleLogo size={21} />
              <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.providerLabel, { color: theme.colors.text }]}>{t('auth.google')}</Text>
            </Pressable>
          </View>
          <PrimaryButton testID="auth-guest" tone="secondary" label={t('auth.guest')} icon="person" loading={guestLoading} disabled={loading} onPress={() => void guestSignIn()} />
          {!creating ? <Pressable disabled={loading || guestLoading} accessibilityRole="button" onPress={() => void resetPassword()} style={styles.inlineAction}><Text style={[styles.inlineText, { color: theme.colors.textMuted }]}>{t('auth.forgot')}</Text></Pressable> : null}
          <Pressable disabled={loading || guestLoading} accessibilityRole="button" onPress={() => { setCreating((value) => !value); setMessage(null); }} style={styles.inlineAction}><Text style={[styles.inlineText, { color: theme.colors.teal }]}>{creating ? t('auth.existing') : t('auth.create')}</Text></Pressable>
        </View>
        <Text style={[styles.legal, { color: theme.colors.textMuted }]}>{t('auth.legal')}</Text>
        <Pressable
          testID="auth-privacy"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(privacyPolicyUrl(i18n.language)).catch(() => Alert.alert(t('settings.privacy'), t('settings.linkError', { email: SUPPORT_EMAIL })))}
          style={styles.inlineAction}
        >
          <Text style={[styles.inlineText, { color: theme.colors.teal }]}>{t('settings.privacyPolicy')}</Text>
        </Pressable>
        <Pressable testID="auth-legal" accessibilityRole="link" onPress={() => router.push('/legal')} style={styles.inlineAction}>
          <Text style={[styles.inlineText, { color: theme.colors.teal }]}>{t('legal.title')}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  root: { ...centeredColumn(pageWidths.auth), flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingTop: 24 },
  wideHero: { flexGrow: 0, paddingVertical: 32 },
  hero: { flexGrow: 1, justifyContent: 'center', minHeight: 280 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 36 },
  brand: { fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  title: { maxWidth: 330, fontSize: 42, fontWeight: '800', letterSpacing: -1.4 },
  subtitle: { maxWidth: 330, marginTop: 16, fontSize: 17 },
  form: { gap: 16 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 17 },
  providerStack: { gap: 10 },
  appleButton: { width: '100%', height: 50 },
  provider: { minHeight: 52, borderWidth: 1, borderRadius: 12, flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 16 },
  providerLabel: { flexShrink: 1, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  busy: { opacity: 0.5 },
  inlineAction: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  inlineText: { fontSize: 14, fontWeight: '600' },
  message: { fontSize: 13, lineHeight: 18 },
  fieldError: { marginTop: 6, fontSize: 13, lineHeight: 18 },
  legal: { fontSize: 11, textAlign: 'center', marginTop: 12 },
});
