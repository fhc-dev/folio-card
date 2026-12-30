import type { EssayBlock, ImportedEssay } from '../types/folio';
import { getPublicSourceUrl, resolveAttribution } from './attribution';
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

function charLength(str: string): number {
  return Array.from(str).length;
}

/**
 * Counts characters for a platform caption.
 * On X (`platform === 'x'`), every HTTP/HTTPS URL counts as exactly 23 characters.
 */
export function countPostChars(text: string, platform: PostPlatform): number {
  if (platform !== 'x') return charLength(text);

  let total = 0;
  let lastIndex = 0;
  URL_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = URL_TOKEN_RE.exec(text)) !== null) {
    total += charLength(text.slice(lastIndex, match.index));
    total += X_URL_WEIGHT;
    lastIndex = match.index + match[0].length;
  }

  total += charLength(text.slice(lastIndex));
  return total;
}

function normalizeHandle(handle: string): string {
  const trimmed = handle.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

function getVerbatimSelectionText(selection: PostSelectionInput): string {
  if (selection.blockType === 'list' && selection.items && selection.items.length > 0) {
    return selection.items
      .map((item, idx) => (selection.ordered ? `${idx + 1}. ${item.trim()}` : `— ${item.trim()}`))
      .join('\n');
  }
  return selection.text.trim();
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
 */
function truncateAtBoundary(rawText: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (charLength(rawText) <= maxChars) return rawText;
  if (maxChars === 1) return '…';

  const bodyBudget = maxChars - 1; // Reserve 1 char for "…"

  // 1. Prefer keeping complete leading sentences that fit cleanly
  const sentences = splitSentences(rawText);
  if (sentences.length > 1) {
    let bestSentenceEnd = '';
    for (const s of sentences) {
      const candidate = rawText.slice(sentences[0].start, s.end);
      if (charLength(candidate) <= bodyBudget) {
        bestSentenceEnd = candidate;
      } else {
        break;
      }
    }
    if (bestSentenceEnd && charLength(bestSentenceEnd) >= Math.min(24, bodyBudget * 0.45)) {
      return `${bestSentenceEnd}…`;
    }
  }

  // 2. Fall back to the last word boundary within budget
  const chars = Array.from(rawText);
  const slice = chars.slice(0, bodyBudget).join('');
  const lastSpace = slice.search(/\s+\S*$/);
  if (lastSpace > 0) {
    const trimmed = slice.slice(0, lastSpace).replace(/[\s,;:–—-]+$/u, '');
    if (trimmed.length > 0) {
      return `${trimmed}…`;
    }
  }

  // 3. Final fallback for single unbroken tokens / unspaced text
  return `${chars.slice(0, bodyBudget).join('').trimEnd()}…`;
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
 * and public source URL when present. Guarantees X <= 280 weighted chars (URL = 23)
 * and Threads <= 500 chars.
 */
export function buildPostText(
  essay: ImportedEssay,
  selection: PostSelectionInput,
  platform: PostPlatform
): string {
  const limit = PLATFORM_LIMITS[platform];
  const verbatim = stripOuterDoubleQuotes(getVerbatimSelectionText(selection));
  const attribution = buildAttributionLine(essay);
  const sourceUrl = getPublicSourceUrl(essay.sourceUrl);

  const footerLines: string[] = [];
  if (attribution) footerLines.push(attribution);
  if (sourceUrl) footerLines.push(sourceUrl);
  const footer = footerLines.join('\n');

  const compose = (excerpt: string) => {
    const quoted = excerpt ? `“${excerpt}”` : '';
    if (quoted && footer) return `${quoted}\n\n${footer}`;
    return quoted || footer;
  };

  const fullText = compose(verbatim);
  if (countPostChars(fullText, platform) <= limit) {
    return fullText;
  }

  // Calculate exact remaining character budget for the quoted excerpt itself
  const shellWeight = countPostChars(compose(''), platform);
  const excerptBudget = Math.max(0, limit - shellWeight);

  if (excerptBudget <= 2) {
    return footer;
  }

  let excerpt = truncateAtBoundary(verbatim, excerptBudget);
  let candidate = compose(excerpt);

  // Guard against edge cases if a quote itself contains a URL counted as 23 on X
  let guard = 0;
  while (countPostChars(candidate, platform) > limit && guard < 12) {
    const overflow = countPostChars(candidate, platform) - limit;
    const nextBudget = Math.max(0, charLength(excerpt) - overflow - 1);
    if (nextBudget <= 1) return footer;
    excerpt = truncateAtBoundary(verbatim, nextBudget);
    candidate = compose(excerpt);
    guard += 1;
  }

  return candidate;
}

/**
 * Builds accessible image alt text capped at 1000 characters (X alt-text limit),
 * preserving the exact quote verbatim whenever it fits.
 */
export function buildAltText(
  essay: ImportedEssay,
  selection: PostSelectionInput,
  layoutLabel?: string
): string {
  const defaultKind =
    selection.blockType === 'list'
      ? 'List card'
      : selection.blockType === 'code'
        ? 'Code card'
        : 'Quote card';
  const kind = layoutLabel?.trim() || defaultKind;
  const exactQuote = stripOuterDoubleQuotes(getVerbatimSelectionText(selection)).replace(/\s*\n+\s*/g, ' ');
  const attr = resolveAttribution(essay);
  const title = (essay.title ?? '').trim();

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

  return compose(truncateAtBoundary(exactQuote, quoteBudget));
}

/**
 * Returns the public web share-intent URL for X, LinkedIn, or Threads.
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
