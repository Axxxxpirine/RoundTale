// Published privacy policy and support contact (App Review guideline 5.1.1), hosted on xprn.dev.
// The French policy is the one to enter in App Store Connect; the English one lives under /en/.
const SITE_URL = 'https://xprn.dev';
export const PRIVACY_POLICY_URL = `${SITE_URL}/fr/roundtale/privacy`;
export const SUPPORT_EMAIL = 'info@xprn.dev';
export const SUPPORT_URL = `mailto:${SUPPORT_EMAIL}?subject=RoundTale`;

export function privacyPolicyUrl(locale: string): string {
  return locale === 'en' ? `${SITE_URL}/en/roundtale/privacy` : PRIVACY_POLICY_URL;
}
