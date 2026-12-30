import type { ImportedEssay } from '../types/folio';

export interface ResolvedAttribution {
  author: string;
  handle: string;
  publication: string;
  /** Hostname without leading `www.` for http/https source URLs; otherwise null. */
  domain: string | null;
  /** Publication name if present, else source domain, else empty string. */
  sourceLabel: string;
  /** Primary display name: author, else handle, else source domain, else empty string. */
  primaryLine: string;
  /** Secondary display token next to primaryLine (handle when author is present). */
  secondaryLine: string;
  /** True when at least an author or source domain is available to credit the work. */
  hasAuthorOrDomain: boolean;
  /** True when both author and source domain are missing (triggers non-blocking prompt). */
  needsAuthorPrompt: boolean;
}

/**
 * Extracts a clean display domain (without leading `www.`) from an HTTP/HTTPS URL.
 * Returns null for non-web schemes such as `pasted://local` or empty strings.
 */
export function extractSourceDomain(sourceUrl?: string | null): string | null {
  if (!sourceUrl || typeof sourceUrl !== 'string') return null;
  const trimmed = sourceUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host || null;
  } catch {
    return null;
  }
}

/**
 * Returns the canonical public HTTP(S) URL if available, or null otherwise.
 */
export function getPublicSourceUrl(sourceUrl?: string | null): string | null {
  if (!sourceUrl || typeof sourceUrl !== 'string') return null;
  const trimmed = sourceUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Returns a human-readable HTTP(S) URL with non-ASCII percent-encoded segments decoded
 * (e.g. `https://example.kr/%EA%B8%80` -> `https://example.kr/글`) while keeping spaces
 * escaped so URL matching stays intact.
 */
export function formatDisplaySourceUrl(sourceUrl?: string | null): string | null {
  const canonical = getPublicSourceUrl(sourceUrl);
  if (!canonical) return null;
  try {
    return decodeURI(canonical).replace(/ /g, '%20');
  } catch {
    return canonical;
  }
}

/**
 * Resolves consistent source attribution fields for every card layout and ratio.
 * - Shows author + publication/domain when available.
 * - Falls back to domain when author is empty.
 * - Flags `needsAuthorPrompt` when both author and domain are empty.
 */
export function resolveAttribution(essay: Pick<
  ImportedEssay,
  'author' | 'authorHandle' | 'publication' | 'sourceUrl'
>): ResolvedAttribution {
  const author = (essay.author ?? '').trim();
  const handle = (essay.authorHandle ?? '').trim();
  const publication = (essay.publication ?? '').trim();
  const domain = extractSourceDomain(essay.sourceUrl);
  const sourceLabel = publication || domain || '';

  const primaryLine = author || handle || domain || '';
  const secondaryLine = author ? handle : '';
  const hasAuthorOrDomain = Boolean(author || domain);

  return {
    author,
    handle,
    publication,
    domain,
    sourceLabel,
    primaryLine,
    secondaryLine,
    hasAuthorOrDomain,
    needsAuthorPrompt: !hasAuthorOrDomain,
  };
}
