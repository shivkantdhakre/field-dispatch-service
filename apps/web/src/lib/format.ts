/**
 * Grapheme-safe user initials extraction using Intl.Segmenter when available
 * so CJK, accented, emoji, and single-letter names render cleanly without broken surrogates.
 */
export function getUserInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';

  const parts = clean.split(/\s+/).filter(Boolean);
  const firstSegment = (str: string): string => {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const first = seg.segment(str)[Symbol.iterator]().next().value;
      return first?.segment ?? '';
    }
    return Array.from(str)[0] ?? '';
  };

  if (parts.length === 1) {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const chars = Array.from(seg.segment(parts[0]), (s) => s.segment);
      return chars.slice(0, 2).join('').toUpperCase();
    }
    return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  }

  return `${firstSegment(parts[0])}${firstSegment(parts[parts.length - 1])}`.toUpperCase();
}

const CARDINAL_EN = new Intl.PluralRules('en-US');

export function pluralizeEn(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return CARDINAL_EN.select(count) === 'one' ? singular : plural;
}
