// Published privacy policy and support contact (App Review guideline 5.1.1), hosted on xprn.dev.
// The French policy is the one to enter in App Store Connect; the English one lives under /en/.
import { baseLanguage } from '@/i18n/locales';

const SITE_URL = 'https://xprn.dev';
export const PRIVACY_POLICY_URL = `${SITE_URL}/fr/roundtale/privacy`;
export const SUPPORT_EMAIL = 'info@xprn.dev';
export const SUPPORT_URL = `mailto:${SUPPORT_EMAIL}?subject=RoundTale`;

/** The policy exists in French and English: every language other than French gets the English one. */
export function privacyPolicyUrl(locale: string): string {
  return baseLanguage(locale) === 'fr' ? PRIVACY_POLICY_URL : `${SITE_URL}/en/roundtale/privacy`;
}
