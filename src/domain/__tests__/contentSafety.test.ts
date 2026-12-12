import { isAppropriateName } from '@/domain/contentSafety';

test.each(['José', 'Cassidy', 'Éloïse 🍀', 'Jean-Luc', 'mage_42', 'Hugo 🧑🏽‍💻'])('accepts %s', (value) => {
  expect(isAppropriateName(value)).toBe(true);
});

test.each(['Visit https://example.org', 'www.example.com', 'name\u202Etxt', '  ', 'FÚCK', 'a_connard', 'ab\ncd'])('rejects %s', (value) => {
  expect(isAppropriateName(value)).toBe(false);
});
