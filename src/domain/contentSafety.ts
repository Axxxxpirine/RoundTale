// First pass for short, user-visible names. Reports and blocks cover abuse this cannot detect.
const abusiveWords = new Set([
  'fuck', 'fuckyou', 'asshole', 'bitch', 'cunt', 'nigger', 'faggot',
  'connard', 'connasse', 'encule', 'salope', 'pute', 'fdp', 'pd', 'bougnoule',
  'arschloch', 'hurensohn', 'fotze', 'stronzo', 'troia', 'vaffanculo',
  'gilipollas', 'cabron', 'puta', 'pendejo', 'babaca', 'caralho', 'foda',
]);

export function isAppropriateName(text: string): boolean {
  const normalized = text.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '');
  if (!normalized.trim() || /[\u0000-\u001f\u007f-\u009f\u200b\u2028-\u202e\u2066-\u2069]/.test(normalized)) return false;
  if (/(?:[a-z]+:\/\/|www\.|\b(?:discord\.gg|t\.me)\/)/.test(normalized)) return false;
  return !normalized.split(/[^a-z0-9]+/).some((word) => abusiveWords.has(word));
}
