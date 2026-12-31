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

/** Returns aggressive hero start/min font sizes (canonical px) for DOM-measured auto-fit. */
export function getAutoFitBounds(
  ratio: AspectRatio,
  presetKind: 'paper' | 'book' | 'dark' | 'photo' | 'list',
  isList: boolean
): { max: number; min: number; step: number } {
  const isWide = ratio === '16:9';
  const isLinkPreview = ratio === '1.91:1';
  const isStory = ratio === '9:16';

  if (isList) {
    return {
      max: isLinkPreview ? 48 : isWide ? 54 : isStory ? 68 : ratio === '4:5' ? 60 : 56,
      min: 20,
      step: 2,
    };
  }
  switch (presetKind) {
    case 'paper':
      return {
        max: isLinkPreview ? 114 : isWide ? 124 : isStory ? 132 : ratio === '4:5' ? 116 : 108,
        min: 24,
        step: isWide || isLinkPreview ? 1 : 2,
      };
    case 'book':
      return {
        max: isLinkPreview ? 122 : isWide ? 136 : isStory ? 184 : ratio === '4:5' ? 168 : 156,
        min: 23,
        step: isWide || isLinkPreview ? 1 : 2,
      };
    case 'dark':
      return {
        max: isLinkPreview ? 108 : isWide ? 118 : isStory ? 118 : ratio === '4:5' ? 104 : 96,
        min: 23,
        step: isWide || isLinkPreview ? 1 : 2,
      };
    case 'photo':
      return {
        max: isLinkPreview ? 88 : isWide ? 96 : isStory ? 92 : ratio === '4:5' ? 80 : 74,
        min: 22,
        step: isWide || isLinkPreview ? 1 : 2,
      };
    case 'list':
    default:
      return {
        max: isLinkPreview ? 88 : isWide ? 96 : isStory ? 96 : ratio === '4:5' ? 86 : 80,
        min: 22,
        step: isWide || isLinkPreview ? 1 : 2,
      };
  }
}

export interface AutoFitElementLike {
  style: {
    fontSize: string;
    lineHeight: string;
    transition: string;
    setProperty: (name: string, value: string) => void;
  };
  readonly scrollHeight: number;
  readonly scrollWidth: number;
}

export interface AutoFitMeasureResult {
  chosen: number;
  lineHeight: number;
  didFit: boolean;
}

/**
 * Measures the largest font size within [min..max] that fits inside the slot.
 * Always disables CSS transitions before measuring so synchronous scrollHeight/scrollWidth
 * reads reflect the target font-size and line-height immediately (including under
 * prefers-reduced-motion and during single/ZIP exports).
 */
export function measureAutoFitSize(params: {
  content: AutoFitElementLike;
  availableW: number;
  availableH: number;
  max: number;
  min: number;
  step: number;
  getLineHeight: (size: number) => number;
  heightFillRatio?: number;
  widthSlackPx?: number;
}): AutoFitMeasureResult {
  const {
    content,
    availableW,
    availableH,
    max,
    min,
    step,
    getLineHeight,
    heightFillRatio = 0.94,
    widthSlackPx = 2,
  } = params;

  const targetMaxH = availableH * heightFillRatio;
  content.style.transition = 'none';

  let chosen = min;
  let didFit = false;
  for (let size = max; size >= min; size -= step) {
    const lh = getLineHeight(size);
    content.style.fontSize = `${size}px`;
    content.style.lineHeight = String(lh);
    content.style.setProperty('--folio-fs', `${size}px`);
    if (content.scrollHeight <= targetMaxH && content.scrollWidth <= availableW + widthSlackPx) {
      chosen = size;
      didFit = true;
      break;
    }
  }

  const finalLh = getLineHeight(chosen);
  content.style.fontSize = `${chosen}px`;
  content.style.lineHeight = String(finalLh);
  content.style.setProperty('--folio-fs', `${chosen}px`);

  return { chosen, lineHeight: finalLh, didFit };
}

/** Tightens leading organically at large pull-quote display sizes. */
export function getDisplayLineHeight(
  fontSize: number,
  kind: 'serif' | 'book' | 'sans' | 'list'
): number {
  if (kind === 'list') {
    if (fontSize >= 44) return 1.24;
    if (fontSize >= 34) return 1.3;
    return 1.35;
  }
  if (kind === 'sans') {
    if (fontSize >= 70) return 1.07;
    if (fontSize >= 52) return 1.13;
    if (fontSize >= 38) return 1.19;
    return 1.27;
  }
  if (kind === 'book') {
    if (fontSize >= 112) return 1.04;
    if (fontSize >= 88) return 1.08;
    if (fontSize >= 68) return 1.12;
    if (fontSize >= 50) return 1.18;
    if (fontSize >= 36) return 1.24;
    return 1.31;
  }
  // Editorial display serif (Newsreader)
  if (fontSize >= 72) return 1.06;
  if (fontSize >= 54) return 1.12;
  if (fontSize >= 38) return 1.19;
  return 1.27;
}

/** Computes initial fallback font size (px at 1080/1200px scale) before DOM auto-fit refines it. */
export function computeQuoteFontSize(
  textLength: number,
  ratio: AspectRatio,
  style: 'serif' | 'sans' | 'photo'
): number {
  const isWide = ratio === '16:9' || ratio === '1.91:1';
  const isTall = ratio === '4:5' || ratio === '9:16';

  let base: number;
  if (textLength <= 75) base = 86;
  else if (textLength <= 130) base = 74;
  else if (textLength <= 200) base = 60;
  else if (textLength <= 300) base = 50;
  else if (textLength <= 450) base = 42;
  else if (textLength <= 650) base = 34;
  else base = 28;

  if (ratio === '1.91:1') base *= 0.84;
  else if (isWide) base *= 0.88;
  if (ratio === '9:16') base *= 1.14;
  else if (isTall) base *= 1.06;
  if (style === 'sans') base *= 0.92;
  if (style === 'photo') base *= 0.82;

  return Math.round(Math.max(22, Math.min(96, base)));
}

export function computeListFontSize(
  itemCount: number,
  totalChars: number,
  ratio: AspectRatio
): number {
  const isWide = ratio === '16:9' || ratio === '1.91:1';
  const density = totalChars / Math.max(1, itemCount);
  let base = 42;
  if (itemCount <= 3 && density < 75) base = 48;
  else if (itemCount <= 4 && density < 85) base = 42;
  else if (itemCount <= 5 && density < 95) base = 36;
  else base = 30;

  if (ratio === '1.91:1') base *= 0.8;
  else if (isWide) base *= 0.86;
  if (ratio === '9:16') base *= 1.14;
  else if (ratio === '4:5') base *= 1.08;
  return Math.round(Math.max(22, Math.min(58, base)));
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
