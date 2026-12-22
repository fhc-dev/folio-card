import type { AspectRatio, CoverImagePalette } from '../types/folio';

/**
 * Splits verbatim text into word tokens while optionally keeping the final two words
 * joined visually to prevent awkward single-word orphans on the last line.
 */
export interface WordToken {
  word: string;
  index: number;
  /** True when this word should stay attached to the following word (orphan prevention). */
  bindNext: boolean;
}

export function tokenizeForHighlight(rawText: string, preventOrphans = true): WordToken[] {
  const words = rawText.trim().split(/\s+/).filter(Boolean);
  return words.map((word, index) => {
    const isPenultimate = index === words.length - 2;
    const lastWord = words[words.length - 1] ?? '';
    const bindNext =
      preventOrphans &&
      isPenultimate &&
      words.length >= 4 &&
      word.length <= 10 &&
      lastWord.length <= 11;
    return { word, index, bindNext };
  });
}

/** Strips outer matching quotes when we render a hanging typographic quote glyph. */
export function stripLeadingQuoteMark(text: string): { quoteChar: string | null; body: string } {
  const trimmed = text.trim();
  const match = trimmed.match(/^([“"‘])([\s\S]*?)([”"’])?$/);
  if (match) {
    const open = match[1];
    const body = match[2].trim();
    const close = match[3];
    // Only strip matching pair or clear leading double quote
    if (open === '“' || open === '"') {
      return { quoteChar: '“', body: close ? body : trimmed.slice(1).trim() };
    }
  }
  return { quoteChar: null, body: trimmed };
}

/** Computes crisp, balanced canonical font size (px at 1080/1200px scale) based on length & ratio. */
export function computeQuoteFontSize(
  textLength: number,
  ratio: AspectRatio,
  style: 'serif' | 'sans' | 'photo'
): number {
  const isWide = ratio === '16:9';
  const isTall = ratio === '4:5';

  let base: number;
  if (textLength <= 75) base = 68;
  else if (textLength <= 130) base = 58;
  else if (textLength <= 200) base = 48;
  else if (textLength <= 300) base = 40;
  else if (textLength <= 430) base = 33;
  else base = 28;

  if (isWide) base *= 0.86;
  if (isTall) base *= 1.06;
  if (style === 'sans') base *= 0.9;
  if (style === 'photo') base *= 0.8;

  return Math.round(Math.max(24, Math.min(76, base)));
}

export function computeListFontSize(
  itemCount: number,
  totalChars: number,
  ratio: AspectRatio
): number {
  const isWide = ratio === '16:9';
  const density = totalChars / Math.max(1, itemCount);
  let base = 34;
  if (itemCount <= 3 && density < 75) base = 38;
  else if (itemCount <= 4 && density < 85) base = 33;
  else if (itemCount <= 5 && density < 95) base = 29;
  else base = 25;

  if (isWide) base *= 0.84;
  if (ratio === '4:5') base *= 1.06;
  return Math.round(Math.max(21, Math.min(42, base)));
}

/** Formats ISO date strings into editorial print date (e.g., "Nov 2026"). */
export function formatEditorialDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function parseHex(hex?: string): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const transform = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * transform(r) + 0.7152 * transform(g) + 0.0722 * transform(b);
}

function darkenHex(hex: string, factor: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return '#26221E';
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n * factor)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

export interface DerivedPhotoPalette {
  surface: string;
  text: string;
  secondaryText: string;
  rule: string;
  accent: string;
}

/**
 * Derives guaranteed high-contrast editorial colors from imported coverImagePalette
 * (with tasteful warm-espresso fallback).
 */
export function derivePhotoPalette(
  palette?: CoverImagePalette,
  fallbackAccent?: string
): DerivedPhotoPalette {
  const candidateDark = palette?.darkMuted || palette?.darkVibrant;
  const candidateAccent =
    palette?.lightVibrant || palette?.vibrant || palette?.primary || fallbackAccent || '#D4A373';

  let surface = '#26221E';
  if (candidateDark) {
    const rgb = parseHex(candidateDark);
    if (rgb) {
      const lum = relativeLuminance(rgb);
      surface = lum > 0.14 ? darkenHex(candidateDark, 0.52) : candidateDark;
    }
  }

  return {
    surface,
    text: '#F7F3EC',
    secondaryText: 'rgba(247, 243, 236, 0.76)',
    rule: 'rgba(247, 243, 236, 0.22)',
    accent: candidateAccent,
  };
}
