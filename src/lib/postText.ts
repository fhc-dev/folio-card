import type { EssayBlock, ImportedEssay } from '../types/folio';
import { formatDisplaySourceUrl, getPublicSourceUrl, resolveAttribution } from './attribution';
import { splitSentences } from './sentences';

export type PostPlatform = 'x' | 'linkedin' | 'threads' | 'generic';
export type ShareIntentPlatform = 'x' | 'linkedin' | 'threads';

export const X_URL_WEIGHT = 23;
export const ALT_TEXT_MAX_CHARS = 1000;

export const PLATFORM_LIMITS: Record<PostPlatform, number> = {
  x: 280,
  threads: 500,
  linkedin: 3000,
  generic: 5000,
};

export interface PostSelectionInput {
  /** Exact verbatim text (or list summary/joined selection text). */
  text: string;
  blockType?: EssayBlock['type'];
  items?: string[];
  ordered?: boolean;
}

const URL_TOKEN_RE = /https?:\/\/[^\s]+/gi;

// Official twitter-text v3 weight-1 code point ranges (scale 100, defaultWeight 200 -> 2).
function getTwitterCodePointWeight(cp: number): number {
  if (
    (cp >= 0x0000 && cp <= 0x10ff) ||
    (cp >= 0x2000 && cp <= 0x200d) ||
    (cp >= 0x2010 && cp <= 0x201f) ||
    (cp >= 0x2032 && cp <= 0x2037)
  ) {
    return 1;
  }
  return 2;
}

const EMOJI_SEGMENT_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}/u;

const graphemeSegmenter: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function countTwitterSegmentWeight(text: string): number {
  if (!text) return 0;
  // Normalize to NFC per twitter-text v3 specification
  const normalized = text.normalize('NFC');
  let weight = 0;

  if (graphemeSegmenter) {
    for (const { segment } of graphemeSegmenter.segment(normalized)) {
      if (EMOJI_SEGMENT_RE.test(segment)) {
        // Multi-codepoint emoji / ZWJ sequences / flags count as a single weight-2 glyph on X
        weight += 2;
      } else {
        for (const ch of segment) {
          const cp = ch.codePointAt(0);
          weight += cp !== undefined ? getTwitterCodePointWeight(cp) : 1;
        }
      }
    }
    return weight;
  }

  for (const ch of normalized) {
    const cp = ch.codePointAt(0);
    weight += cp !== undefined ? getTwitterCodePointWeight(cp) : 1;
  }
  return weight;
}

function charLength(str: string): number {
  return Array.from(str).length;
}

/**
 * Counts characters for a platform caption.
 * On X (`platform === 'x'`), uses official twitter-text v3 weighting:
 *   - HTTP/HTTPS URLs count as exactly 23 chars
 *   - CJK / Hangul / fullwidth / ellipsis / emoji (incl. ZWJ sequences) count as 2
 *   - Latin / ASCII / curly quotes / em-dash count as 1
 */
export function countPostChars(text: string, platform: PostPlatform): number {
  if (platform !== 'x') return charLength(text);

  let total = 0;
  let lastIndex = 0;
  URL_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = URL_TOKEN_RE.exec(text)) !== null) {
    total += countTwitterSegmentWeight(text.slice(lastIndex, match.index));
    total += X_URL_WEIGHT;
    lastIndex = match.index + match[0].length;
  }

  total += countTwitterSegmentWeight(text.slice(lastIndex));
  return total;
}

function normalizeHandle(handle: string): string {
  const trimmed = handle.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

function isListSelection(selection: PostSelectionInput): boolean {
  return selection.blockType === 'list' && Boolean(selection.items && selection.items.length > 0);
}

function getVerbatimSelectionText(selection: PostSelectionInput): string {
  if (isListSelection(selection)) {
    return selection.items!
      .map((item, idx) => (selection.ordered ? `${idx + 1}. ${item.trim()}` : `- ${item.trim()}`))
      .join('\n');
  }
  return selection.text.trim();
}

function getAltListText(selection: PostSelectionInput): string {
  return selection.items!
    .map((item, idx) => (selection.ordered ? `${idx + 1}. ${item.trim()}` : item.trim()))
    .join(', ');
}

function stripOuterDoubleQuotes(text: string): string {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('“') && trimmed.endsWith('”')) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Truncates text strictly on a sentence boundary when possible, otherwise on a word
 * boundary, appending "…" (U+2026) and never altering any kept characters.
 * Respects platform weighting (`x` uses twitter-text v3 weights).
 */
function truncateAtBoundary(
  rawText: string,
  maxWeight: number,
  platform: PostPlatform = 'generic'
): string {
  if (maxWeight <= 0) return '';
  if (countPostChars(rawText, platform) <= maxWeight) return rawText;
  const ellipsisWeight = countPostChars('…', platform);
  if (maxWeight <= ellipsisWeight) return '…';

  const bodyBudget = maxWeight - ellipsisWeight;

  // 1. Prefer keeping complete leading sentences that fit cleanly
  const sentences = splitSentences(rawText);
  if (sentences.length > 1) {
    let bestSentenceEnd = '';
    for (const s of sentences) {
      const candidate = rawText.slice(sentences[0].start, s.end);
      if (countPostChars(candidate, platform) <= bodyBudget) {
        bestSentenceEnd = candidate;
      } else {
        break;
      }
    }
    if (bestSentenceEnd && countPostChars(bestSentenceEnd, platform) >= Math.min(24, bodyBudget * 0.45)) {
      return `${bestSentenceEnd}…`;
    }
  }

  // 2. Build prefix within weight budget (grapheme-safe so ZWJ emoji never split)
  const units = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(rawText), (s) => s.segment)
    : Array.from(rawText);
  let slice = '';
  let used = 0;
  for (const ch of units) {
    const next = slice + ch;
    const nextWeight = countPostChars(next, platform);
    if (nextWeight > bodyBudget) break;
    slice = next;
    used = nextWeight;
  }
  if (!slice && used === 0) return '…';

  // Prefer trimming back to the last whitespace boundary
  const lastSpace = slice.search(/\s+\S*$/);
  if (lastSpace > 0) {
    const trimmed = slice.slice(0, lastSpace).replace(/[\s,;:–—-]+$/u, '');
    if (trimmed.length > 0 && countPostChars(`${trimmed}…`, platform) <= maxWeight) {
      return `${trimmed}…`;
    }
  }

  return `${slice.trimEnd()}…`;
}

function buildAttributionLine(essay: ImportedEssay): string {
  const attr = resolveAttribution(essay);
  const formattedHandle = attr.handle ? normalizeHandle(attr.handle) : '';
  if (attr.author && formattedHandle) {
    return `— ${attr.author} (${formattedHandle})`;
  }
  if (attr.author) {
    return `— ${attr.author}`;
  }
  if (formattedHandle) {
    return `— ${formattedHandle}`;
  }
  if (attr.sourceLabel) {
    return `— ${attr.sourceLabel}`;
  }
  return '';
}

/**
 * Builds platform-aware post text with verbatim excerpt, author/handle attribution,
 * and decoded public source URL when present.
 * - Uses official X (`twitter-text` v3) weighted lengths for `platform === 'x'`.
 * - Omits curly quotes around list selections.
 */
export function buildPostText(
  essay: ImportedEssay,
  selection: PostSelectionInput,
  platform: PostPlatform
): string {
  const limit = PLATFORM_LIMITS[platform];
  const isList = isListSelection(selection);
  const verbatim = isList
    ? getVerbatimSelectionText(selection)
    : stripOuterDoubleQuotes(getVerbatimSelectionText(selection));
  const attribution = buildAttributionLine(essay);
  const sourceUrl = formatDisplaySourceUrl(essay.sourceUrl);

  const footerLines: string[] = [];
  if (attribution) footerLines.push(attribution);
  if (sourceUrl) footerLines.push(sourceUrl);
  const footer = footerLines.join('\n');

  const compose = (excerpt: string) => {
    const body = isList ? excerpt : excerpt ? `“${excerpt}”` : '';
    if (body && footer) return `${body}\n\n${footer}`;
    return body || footer;
  };

  const fullText = compose(verbatim);
  if (countPostChars(fullText, platform) <= limit) {
    return fullText;
  }

  // Calculate exact remaining weighted budget for the excerpt itself
  const shellWeight = countPostChars(compose(''), platform);
  const excerptBudget = Math.max(0, limit - shellWeight);

  if (excerptBudget <= 2) {
    return footer;
  }

  let excerpt = truncateAtBoundary(verbatim, excerptBudget, platform);
  let candidate = compose(excerpt);

  // Defensive loop in case embedded URLs or grapheme boundaries shift final weight
  let guard = 0;
  while (countPostChars(candidate, platform) > limit && guard < 12) {
    const overflow = countPostChars(candidate, platform) - limit;
    const nextBudget = Math.max(0, countPostChars(excerpt, platform) - overflow - 1);
    if (nextBudget <= 1) return footer;
    excerpt = truncateAtBoundary(verbatim, nextBudget, platform);
    candidate = compose(excerpt);
    guard += 1;
  }

  return candidate;
}

/**
 * Builds accessible image alt text capped at 1000 characters (X alt-text limit),
 * preserving the exact quote verbatim whenever it fits.
 * For lists: `List card: <title>: 1. ..., 2. ... — <Author>, <publication/domain>` (no leading `—`).
 */
export function buildAltText(
  essay: ImportedEssay,
  selection: PostSelectionInput,
  layoutLabel?: string
): string {
  const isList = isListSelection(selection);
  const defaultKind = isList
    ? 'List card'
    : selection.blockType === 'code'
      ? 'Code card'
      : 'Quote card';
  const kind = layoutLabel?.trim() || defaultKind;
  const attr = resolveAttribution(essay);
  const title = (essay.title ?? '').trim();

  if (isList) {
    const listBody = getAltListText(selection);
    const metaParts: string[] = [];
    if (attr.author) metaParts.push(attr.author);
    else if (attr.handle) metaParts.push(normalizeHandle(attr.handle));
    if (attr.sourceLabel) metaParts.push(attr.sourceLabel);
    const metaSuffix = metaParts.length > 0 ? ` — ${metaParts.join(', ')}` : '';
    const prefix = title ? `${kind}: ${title}: ` : `${kind}: `;

    const compose = (body: string) => `${prefix}${body}${metaSuffix}`;
    const full = compose(listBody);
    if (charLength(full) <= ALT_TEXT_MAX_CHARS) {
      return full;
    }
    const overhead = charLength(compose(''));
    const budget = Math.max(0, ALT_TEXT_MAX_CHARS - overhead);
    if (budget <= 1) {
      return Array.from(full).slice(0, ALT_TEXT_MAX_CHARS).join('');
    }
    return compose(truncateAtBoundary(listBody, budget, 'generic'));
  }

  const exactQuote = stripOuterDoubleQuotes(getVerbatimSelectionText(selection)).replace(/\s*\n+\s*/g, ' ');
  const metaParts: string[] = [];
  if (attr.author) metaParts.push(attr.author);
  else if (attr.handle) metaParts.push(normalizeHandle(attr.handle));
  if (title) metaParts.push(title);
  if (attr.sourceLabel) metaParts.push(attr.sourceLabel);
  const metaSuffix = metaParts.length > 0 ? ` — ${metaParts.join(', ')}` : '';

  const compose = (quote: string) => `${kind}: "${quote}"${metaSuffix}`;
  const full = compose(exactQuote);
  if (charLength(full) <= ALT_TEXT_MAX_CHARS) {
    return full;
  }

  const overhead = charLength(compose(''));
  const quoteBudget = Math.max(0, ALT_TEXT_MAX_CHARS - overhead);
  if (quoteBudget <= 1) {
    return Array.from(full).slice(0, ALT_TEXT_MAX_CHARS).join('');
  }

  return compose(truncateAtBoundary(exactQuote, quoteBudget, 'generic'));
}

/**
 * Returns the properly percent-encoded public web share-intent URL for X, LinkedIn, or Threads.
 */
export function buildShareIntentUrl(
  platform: ShareIntentPlatform,
  text: string,
  sourceUrl?: string
): string {
  if (platform === 'x') {
    return `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
  }
  if (platform === 'threads') {
    return `https://www.threads.net/intent/post?text=${encodeURIComponent(text)}`;
  }
  const publicUrl = getPublicSourceUrl(sourceUrl) ?? '';
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(publicUrl)}`;
}
