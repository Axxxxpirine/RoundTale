import { zodResolver } from '@hookform/resolvers/zod';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

import { centeredColumn, pageWidths, usePageLayout } from '@/components/ui/layout';
import { BrandMark } from '@/components/ui/BrandMark';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { NavigationBackButton } from '@/components/ui/NavigationBackButton';
import { isAppropriateName } from '@/domain/contentSafety';
import { profileSchema } from '@/domain/schemas';
import { toAppLocale } from '@/i18n/locales';
import { claimProfile, currentFirebaseIdentity, type FirebaseIdentity } from '@/services/firebase/client';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';

type Values = z.infer<typeof profileSchema>;

export default function ProfileSetupScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { wide, windowTop } = usePageLayout();
  const setAuthenticatedUser = useAppStore((state) => state.setAuthenticatedUser);
  // The account comes from Firebase Auth, never from the route: a deep link cannot
  // open this screen for somebody else. `undefined` while it loads.
  const [identity, setIdentity] = useState<FirebaseIdentity | null | undefined>(undefined);
  const { control, setFocus, handleSubmit, formState: { errors, isSubmitting }, setError, reset } = useForm<Values>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: '', handle: '' },
  });

  useEffect(() => {
    let active = true;
    void currentFirebaseIdentity().catch(() => null).then((current) => {
      if (!active) return;
      setIdentity(current);
      if (current) reset({ displayName: current.displayName, handle: '' });
    });
    return () => { active = false; };
  }, [reset]);

  if (identity === undefined) return <View style={[styles.keyboard, { backgroundColor: theme.colors.background }]} />;
  if (!identity) return <Redirect href="/(auth)/sign-in" />;

  const submit = async (values: Values) => {
    if (!identity) return;
    for (const field of ['displayName', 'handle'] as const) {
      if (!isAppropriateName(values[field])) {
        setError(field, { message: 'inappropriateName' }, { shouldFocus: true });
        return;
      }
    }
    try {
      const user = await claimProfile(identity, values.handle, values.displayName, toAppLocale(i18n.language));
      setAuthenticatedUser(user);
      router.replace('/(tabs)');
    } catch (error) {
      const code = (error as { code?: unknown })?.code;
      if (code === 'functions/already-exists' || code === 'already-exists') {
        setError('handle', { message: 'handleUnavailable' }, { shouldFocus: true });
      } else {
        setError('root', { message: code === 'functions/unavailable' || code === 'unavailable' ? 'network' : 'failed' });
      }
    }
  };

  const nameError = errors.displayName?.message === 'inappropriateName' ? t('common.inappropriateName') : t('auth.displayNameError');
  const handleError = errors.handle?.message === 'inappropriateName' ? t('common.inappropriateName')
    : errors.handle?.message === 'handleUnavailable' ? t('auth.handleUnavailable') : t('auth.handleError');

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.keyboard, { backgroundColor: theme.colors.background, paddingTop: insets.top + windowTop }]}>
      <ScrollView contentContainerStyle={[styles.root, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.backRow}><NavigationBackButton fallback="/(auth)/sign-in" /></View>
        <View style={[styles.hero, wide && styles.wideHero]}>
          <BrandMark size={52} color={theme.colors.textMuted} accent={theme.colors.coral} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.title, { color: theme.colors.text, fontFamily: theme.typography.display }]}>{t('auth.profileTitle')}</Text>
          <Text maxFontSizeMultiplier={1.5} style={[styles.subtitle, { color: theme.colors.textMuted }]}>{t('auth.profileSubtitle')}</Text>
        </View>
        <View style={styles.form}>
          <Controller control={control} name="displayName" render={({ field }) => (
            <View>
              <TextInput testID="profile-display-name" ref={field.ref} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => setFocus('handle')} accessibilityHint={errors.displayName ? nameError : undefined} accessibilityLabel={t('auth.displayName')} placeholder={t('auth.displayName')} placeholderTextColor={theme.colors.textMuted} value={field.value} onBlur={field.onBlur} onChangeText={field.onChange} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.displayName ? theme.colors.error : theme.colors.lineStrong }]} />
              {errors.displayName ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.colors.error }]}>{nameError}</Text> : null}
            </View>
          )} />
          <Controller control={control} name="handle" render={({ field }) => (
            <View>
              <TextInput testID="profile-handle" ref={field.ref} autoCorrect={false} returnKeyType="done" onSubmitEditing={isSubmitting ? undefined : handleSubmit(submit)} accessibilityHint={errors.handle ? handleError : undefined} accessibilityLabel={t('auth.handle')} autoCapitalize="none" placeholder="table_mage" placeholderTextColor={theme.colors.textMuted} value={field.value} onBlur={field.onBlur} onChangeText={(value) => field.onChange(value.replace(/^@/, ''))} style={[styles.input, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: errors.handle ? theme.colors.error : theme.colors.lineStrong }]} />
              {errors.handle ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.colors.error }]}>{handleError}</Text> : null}
            </View>
          )} />
          {errors.root ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.colors.error }]}>{errors.root.message === 'network' ? t('auth.errors.network') : t('auth.errors.profileSave')}</Text> : null}
          <PrimaryButton testID="profile-submit" label={t('common.continue')} icon="navigate" loading={isSubmitting} onPress={handleSubmit(submit)} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  root: { ...centeredColumn(pageWidths.auth), flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingTop: 8 },
  backRow: { minHeight: 44, alignItems: 'flex-start' },
  wideHero: { flexGrow: 0, paddingVertical: 32 },
  hero: { flexGrow: 1, minHeight: 220, justifyContent: 'center', gap: 16 },
  title: { fontSize: 38, fontWeight: '800', letterSpacing: -1.2, marginTop: 12 },
  subtitle: { fontSize: 17, maxWidth: 330 },
  form: { gap: 16 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  error: { marginTop: 6, fontSize: 13, lineHeight: 18 },
});
