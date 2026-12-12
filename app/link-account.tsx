import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Redirect, Stack, router } from 'expo-router';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

import { GoogleLogo } from '@/components/ui/GoogleLogo';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { signInSchema } from '@/domain/schemas';
import { authErrorKey, isAuthCancellation } from '@/services/firebase/authErrors';
import { linkGuestAccount, type LinkMethod } from '@/services/firebase/client';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

type Values = z.infer<typeof signInSchema>;

/** Turns a guest (anonymous) account into a permanent one without changing its uid. */
export default function LinkAccountScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const user = useAppStore((state) => state.user);
  const setAuthenticatedUser = useAppStore((state) => state.setAuthenticatedUser);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(Platform.OS === 'ios');
  const { control, setFocus, handleSubmit, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => setAppleAvailable(false));
  }, []);

  // Decided on arrival only: once the link succeeds, router.back() leaves the screen, and a
  // redirect on top of it would navigate twice.
  const [arrivedAsGuest] = useState(() => user?.guest === true);
  if (!arrivedAsGuest || !user) return <Redirect href="/settings" />;

  const link = async (method: LinkMethod) => {
    setLoading(true);
    setMessage(null);
    try {
      const generation = useAppStore.getState().sessionGeneration;
      const identity = await linkGuestAccount(method);
      if (generation !== useAppStore.getState().sessionGeneration || identity.uid !== user.uid) return;
      // Same uid: the store keeps every game, friend and guest player.
      setAuthenticatedUser({ ...user, email: identity.email, guest: false });
      Alert.alert(t('settings.linkTitle'), method.provider === 'email' ? t(identity.verificationSent === false ? 'auth.verifyFailed' : 'settings.linkVerify') : t('settings.linkDone'));
      router.back();
    } catch (error) {
      if (isAuthCancellation(error)) return;
      setMessage(t(authErrorKey(error)));
    } finally {
      setLoading(false);
    }
  };

  const submitEmail = handleSubmit((values) => link({ provider: 'email', ...values }));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
    <Screen topInset={false} size="auth">
      <Stack.Screen options={{ title: t('settings.linkTitle'), headerLeft: () => <NavigationBackButton fallback="/settings" /> }} />
      <Text maxFontSizeMultiplier={1.5} style={[styles.subtitle, { color: theme.colors.textMuted }]}>{t('settings.linkSubtitle')}</Text>
      <View style={styles.form}>
        {appleAvailable ? (
          <View pointerEvents={loading ? 'none' : 'auto'} style={{ opacity: loading ? 0.5 : 1 }}>
            <AppleAuthentication.AppleAuthenticationButton
              buttonStyle={theme.dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              cornerRadius={12}
              onPress={() => void link({ provider: 'apple' })}
              style={styles.appleButton}
            />
          </View>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel={t('auth.google')} disabled={loading} onPress={() => void link({ provider: 'google' })} style={[styles.provider, { borderColor: theme.colors.line }]}>
          <GoogleLogo size={21} />
          <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.providerLabel, { color: theme.colors.text }]}>{t('auth.google')}</Text>
        </Pressable>
        <View style={[styles.divider, { backgroundColor: theme.colors.line }]} />
        <Controller control={control} name="email" render={({ field: { onChange, onBlur, value, ref } }) => (
          <View>
            <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.textMuted }]}>{t('auth.email')}</Text>
            <TextInput testID="link-email" ref={ref} accessibilityLabel={t('auth.email')} autoCapitalize="none" autoComplete="email" keyboardType="email-address" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => setFocus('password')} onBlur={onBlur} onChangeText={onChange} value={value} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.email ? theme.colors.error : theme.colors.line }]} />
            {errors.email ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: theme.colors.error }]}>{t('auth.emailError')}</Text> : null}
          </View>
        )} />
        <Controller control={control} name="password" render={({ field: { onChange, onBlur, value, ref } }) => (
          <View>
            <Text maxFontSizeMultiplier={1.5} style={[styles.label, { color: theme.colors.textMuted }]}>{t('auth.password')}</Text>
            <TextInput testID="link-password" ref={ref} accessibilityLabel={t('auth.password')} autoComplete="new-password" secureTextEntry returnKeyType="go" onSubmitEditing={loading ? undefined : submitEmail} onBlur={onBlur} onChangeText={onChange} value={value} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.password ? theme.colors.error : theme.colors.line }]} />
            {errors.password ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: theme.colors.error }]}>{t('auth.passwordError')}</Text> : null}
          </View>
        )} />
        {message ? <Text accessibilityRole="alert" style={[styles.message, { color: theme.colors.coral }]}>{message}</Text> : null}
        <PrimaryButton testID="link-submit" label={t('settings.linkSubmit')} icon="navigate" loading={loading} onPress={submitEmail} />
      </View>
    </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  subtitle: { fontSize: 16, marginBottom: 24 },
  form: { gap: 16 },
  appleButton: { width: '100%', height: 50 },
  provider: { minHeight: 52, borderWidth: 1, borderRadius: 12, flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 52 },
  providerLabel: { flexShrink: 1, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 8 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 17 },
  message: { fontSize: 13, lineHeight: 18 },
  fieldError: { marginTop: 6, fontSize: 13, lineHeight: 18 },
});
