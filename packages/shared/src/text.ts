/** Removes accents and other combining marks: "camión" → "camion", "araña" → "arana". */
export function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '');
}

/**
 * Canonical form used to compare spoken answers: lowercase, no accents, punctuation replaced by
 * spaces, whitespace collapsed.
 */
export function normalizeText(text: string): string {
  return stripDiacritics(text.toLocaleLowerCase('es-ES'))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const SPANISH_ARTICLES: readonly string[] = [
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'lo',
];

/** Drops articles from an already normalized text. */
export function removeArticles(normalized: string): string {
  return normalized
    .split(' ')
    .filter((word) => word.length > 0 && !SPANISH_ARTICLES.includes(word))
    .join(' ');
}

/**
 * Repeatedly strips any of `prefixes` (normalized, whole words) from the start of `normalized`.
 * Longer prefixes are tried first. Never strips the whole text.
 */
export function stripLeadingPhrases(normalized: string, prefixes: readonly string[]): string {
  const ordered = [...prefixes].sort((a, b) => b.length - a.length);
  let current = normalized;
  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of ordered) {
      if (current.startsWith(`${prefix} `)) {
        current = current.slice(prefix.length + 1).trim();
        changed = true;
        break;
      }
    }
  }
  return current;
}
