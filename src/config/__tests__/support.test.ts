import { privacyPolicyUrl } from '../support';

test('French policy for French, English policy for every other language', () => {
  expect(privacyPolicyUrl('fr-FR')).toBe('https://xprn.dev/fr/roundtale/privacy');
  for (const locale of ['en-US', 'en-GB', 'de-CH', 'it-IT', 'pt-BR', 'es-419']) {
    expect(privacyPolicyUrl(locale)).toBe('https://xprn.dev/en/roundtale/privacy');
  }
});
