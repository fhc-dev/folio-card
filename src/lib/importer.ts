import type { CoverImagePalette, EssayBlock, ImportedEssay } from '../types/folio.ts';

const USER_AGENT =
  'Mozilla/5.0 (compatible; FolioCard/0.1; +https://github.com/fhc-dev/folio-card)';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_HTML_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 12000;
const ALLOWED_PORTS = new Set(['', '80', '443']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);
export const RATE_LIMIT_MAX = 30;
export const RATE_LIMIT_WINDOW_MS = 60_000;

interface SubstackByline {
  name?: string;
  handle?: string;
}

interface SubstackPalette {
  Vibrant?: { rgb?: number[]; hex?: string } | string;
  DarkVibrant?: { rgb?: number[]; hex?: string } | string;
  LightVibrant?: { rgb?: number[]; hex?: string } | string;
  Muted?: { rgb?: number[]; hex?: string } | string;
  DarkMuted?: { rgb?: number[]; hex?: string } | string;
  LightMuted?: { rgb?: number[]; hex?: string } | string;
  vibrant?: string;
  darkVibrant?: string;
  lightVibrant?: string;
  muted?: string;
  darkMuted?: string;
  lightMuted?: string;
  primary?: string;
}

interface SubstackPostPayload {
  id?: number;
  title?: string;
  subtitle?: string;
  body_html?: string;
  truncated_body_text?: string;
  description?: string;
  cover_image?: string;
  coverImagePalette?: SubstackPalette;
  cover_image_palette?: SubstackPalette;
  publishedBylines?: SubstackByline[];
  bylines?: SubstackByline[];
  post_date?: string;
  audience?: string;
  canonical_url?: string;
  publication?: {
    name?: string;
    theme_var_color_links?: string;
    author_name?: string;
    custom_domain?: string;
    subdomain?: string;
  };
}

interface SubstackCommentPayload {
  item?: {
    comment?: {
      id?: number;
      body?: string;
      body_json?: unknown;
      date?: string;
      name?: string;
      handle?: string;
      publication_name?: string;
      attachments?: Array<{
        type?: string;
        imageUrl?: string;
        url?: string;
        title?: string;
        description?: string;
      }>;
    };
  };
  comment?: {
    id?: number;
    body?: string;
    date?: string;
    name?: string;
    handle?: string;
    publication_name?: string;
    attachments?: Array<{
      type?: string;
      imageUrl?: string;
      url?: string;
      title?: string;
      description?: string;
    }>;
  };
}

export class ResponseTooLargeError extends Error {
  readonly status = 413;

  constructor(maxBytes: number) {
    const mb = maxBytes >= 1024 * 1024 ? `${Math.round(maxBytes / (1024 * 1024))} MB` : `${maxBytes} bytes`;
    super(`Response exceeds ${mb} limit.`);
    this.name = 'ResponseTooLargeError';
  }
}

export function isBlockedHost(hostname: string): boolean {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'internal' ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:0' ||
    host === '0:0:0:0:0:0:0:1' ||
    // Proper IPv6 ULA (fc00::/7) and link-local (fe80::/10) only — avoid matching domains like fcbarcelona.com or fdic.gov
    /^f[cd][0-9a-f]{2}:/.test(host) ||
    /^fe[89ab][0-9a-f]:/.test(host) ||
    // IPv4-mapped IPv6 addresses (dotted-quad ::ffff:127.0.0.1 and hex ::ffff:7f00:1, plus expanded forms)
    host.startsWith('::ffff:') ||
    /^(?:0{1,4}:){5}ffff:/.test(host)
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, aStr, bStr, cStr, dStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    const c = Number(cStr);
    const d = Number(dStr);
    if (a > 255 || b > 255 || c > 255 || d > 255) {
      return true;
    }
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

export const INVALID_URL_MESSAGE =
  'Please enter a valid article URL (for example, https://...).';

export function validatePublicUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error(INVALID_URL_MESSAGE);
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const withProtocol = hasScheme ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error(INVALID_URL_MESSAGE);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new Error('Only standard HTTP/HTTPS ports are allowed.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Local or private network URLs are not allowed.');
  }
  return parsed;
}

/**
 * Fetches a validated public URL with a timeout and manual redirect handling.
 * Re-validates every redirect hop with `validatePublicUrl()` before fetching.
 */
export async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    let currentUrl = validatePublicUrl(url).toString();
    let redirects = 0;

    while (true) {
      const res = await fetch(currentUrl, {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json, text/html, application/xml, text/xml;q=0.9, */*;q=0.8',
          ...(init?.headers ?? {}),
        },
      });

      if (!REDIRECT_STATUSES.has(res.status)) {
        return res;
      }

      const location = res.headers.get('location');
      void res.body?.cancel().catch(() => {});
      if (!location) {
        throw new Error('Redirect response missing Location header.');
      }

      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        throw new Error(`Too many redirects (max ${MAX_REDIRECTS}).`);
      }

      let resolvedNext: URL;
      try {
        resolvedNext = new URL(location, currentUrl);
      } catch {
        throw new Error('Invalid redirect target URL.');
      }
      currentUrl = validatePublicUrl(resolvedNext.toString()).toString();
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reads a response body while enforcing a hard byte limit.
 * Checks `Content-Length` up front and cancels the stream immediately if exceeded.
 */
export async function readBodyWithLimit(res: Response, maxBytes: number): Promise<Uint8Array> {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader.trim());
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      void res.body?.cancel().catch(() => {});
      throw new ResponseTooLargeError(maxBytes);
    }
  }

  if (!res.body) {
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new ResponseTooLargeError(maxBytes);
    }
    return new Uint8Array(buffer);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ResponseTooLargeError(maxBytes);
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function readTextWithLimit(res: Response, maxBytes: number): Promise<string> {
  const bytes = await readBodyWithLimit(res, maxBytes);
  return new TextDecoder('utf-8').decode(bytes);
}

/** Returns the echoed origin only for approved production, preview, or localhost origins. */
export function getAllowedCorsOrigin(request: Request): string | null {
  const rawOrigin = request.headers.get('origin')?.trim();
  if (!rawOrigin || rawOrigin === 'null') return null;

  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return null;
  }
  if (parsed.origin !== rawOrigin) return null;

  if (parsed.protocol === 'https:') {
    if (
      parsed.port === '' &&
      (parsed.hostname === 'folio-card.pages.dev' ||
        parsed.hostname.endsWith('.folio-card.pages.dev'))
    ) {
      return rawOrigin;
    }
    return null;
  }

  if (
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  ) {
    return rawOrigin;
  }

  return null;
}

function buildCorsHeaders(
  request: Request,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    ...(extra ?? {}),
  };
  const allowedOrigin = getAllowedCorsOrigin(request);
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

const rateLimitStore = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

export function checkRateLimit(
  clientIp: string,
  now = Date.now()
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  // Lightweight pruning to keep in-memory state bounded on long-lived isolates
  if (rateLimitStore.size > 500) {
    for (const [key, list] of rateLimitStore.entries()) {
      const fresh = list.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        rateLimitStore.delete(key);
      } else {
        rateLimitStore.set(key, fresh);
      }
    }
  }

  const recent = (rateLimitStore.get(clientIp) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_LIMIT_MAX) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    rateLimitStore.set(clientIp, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  rateLimitStore.set(clientIp, recent);
  return { allowed: true };
}

export function resetRateLimiter(): void {
  rateLimitStore.clear();
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

/** Removes Substack footnote anchor digits and <sup> footnote markers while keeping regular link text. */
function stripFootnoteMarkers(html: string): string {
  return html
    .replace(/<a[^>]*class=["'][^"']*\bfootnote-(?:anchor|number)\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/<a[^>]*data-component-name=["']FootnoteAnchorToDOM["'][^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/<sup[^>]*>\s*(?:<a[^>]*>)?\s*(?:\[?\d+\]?|[*†‡§]+)\s*(?:<\/a>)?\s*<\/sup>/gi, '');
}

export function stripHtml(input: string): string {
  return decodeHtmlEntities(
    stripFootnoteMarkers(input)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCodeText(innerHtml: string): string {
  return decodeHtmlEntities(
    innerHtml
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\r\n/g, '\n')
    .replace(/^\n+|\n+$/g, '');
}

function rgbToHex(rgb: number[]): string | undefined {
  if (rgb.length < 3) return undefined;
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function extractColorValue(val: unknown): string | undefined {
  if (typeof val === 'string') {
    const t = val.trim();
    if (/^#[0-9a-f]{3,8}$/i.test(t)) return t;
    const rgbMatch = t.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) return rgbToHex([Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])]);
  }
  if (val && typeof val === 'object') {
    const obj = val as { hex?: unknown; rgb?: unknown };
    if (typeof obj.hex === 'string' && /^#[0-9a-f]{3,8}$/i.test(obj.hex)) return obj.hex;
    if (Array.isArray(obj.rgb) && obj.rgb.length >= 3) {
      return rgbToHex(obj.rgb.map(Number));
    }
  }
  return undefined;
}

function normalizePalette(raw?: SubstackPalette | null): CoverImagePalette | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const palette: CoverImagePalette = {
    vibrant: extractColorValue(raw.vibrant ?? raw.Vibrant),
    darkVibrant: extractColorValue(raw.darkVibrant ?? raw.DarkVibrant),
    lightVibrant: extractColorValue(raw.lightVibrant ?? raw.LightVibrant),
    muted: extractColorValue(raw.muted ?? raw.Muted),
    darkMuted: extractColorValue(raw.darkMuted ?? raw.DarkMuted),
    lightMuted: extractColorValue(raw.lightMuted ?? raw.LightMuted),
    primary: extractColorValue(raw.primary),
  };
  const hasAny = Object.values(palette).some(Boolean);
  return hasAny ? palette : undefined;
}

/** Skip common Substack/newsletter boilerplate CTA blocks. */
function isBoilerplate(text: string, minLength = 18): boolean {
  const lower = text.trim().toLowerCase();
  if (lower.length < minLength) return true;
  const patterns = [
    /^subscribe( now)?$/i,
    /^share( this post)?$/i,
    /^leave a comment$/i,
    /^thanks for reading\b.*subscribe/i,
    /^read more from\b/i,
    /^photo by\s/i,
    /^click here to\b/i,
    /^already a subscriber\?/i,
  ];
  return patterns.some((re) => re.test(lower));
}

export interface JunkClassification {
  junk: boolean;
  reason?: string;
}

/**
 * Flags sponsor messages, preorder/promo notes, captions, dangling lead-ins ending in ':',
 * newsletter furniture headings, and short sign-off lines without rewriting the author's words.
 */
export function classifyJunkBlock(
  text: string,
  meta: {
    attrs?: string;
    innerHtml?: string;
    afterMedia?: boolean;
    nearEnd?: boolean;
  } = {}
): JunkClassification {
  const trimmed = text.trim();
  const attrs = meta.attrs ?? '';
  const inner = (meta.innerHtml ?? '').trim();

  // Sponsor prefixes
  if (
    /^(?:sponsor(?:ed)?\s*(?:message|post|content|by)?|paid\s+partnership|presented\s+by|brought\s+to\s+you\s+by|a\s+note\s+from\s+our\s+sponsor)\s*[:—–-]/i.test(
      trimmed
    )
  ) {
    return { junk: true, reason: 'Sponsor' };
  }

  // Preorder / promo / giveaway / posting-challenge meta notes
  if (
    /^just\s+a\s+quick\s+thing\s+before\b/i.test(trimmed) ||
    /\b(?:if\s+you(?:'|’)ve\s+preordered|pre-?order(?:ed|ing)?\s+(?:my|the)\s+book|where\s+you\s+pre-?order\s+from|little\s+something\s+for\s+you\b[\s\S]{0,120}pre-?order|giveaway\b)/i.test(
      trimmed
    ) ||
    /\b(?:write\s+a\s+post\s+a\s+day\s+until|expect\s+a\s+commensurate\s+decrease\s+in\s+length)/i.test(
      trimmed
    )
  ) {
    return { junk: true, reason: 'Promo' };
  }

  // Newsletter furniture headings & roundup summaries
  if (
    /^in\s+this\s+(?:newsletter|issue|edition|post)\s*:?$/i.test(trimmed) ||
    /^plus\s+\d+\s+(?:links?|quotations?|quotes?|releases?|tools?|notes?|essays?)\b/i.test(trimmed) ||
    (/^(?:release|link|tool|quotation|quote)\s*:?\s+(?:\d{4}-\d{2}-\d{2}\b|\S+)/i.test(trimmed) &&
      trimmed.length <= 160 &&
      /^<strong>\s*(?:release|link|tool|quotation|quote)\b/i.test(inner))
  ) {
    return { junk: true, reason: 'Newsletter furniture' };
  }

  // Substack cta-caption or short sign-off near the end
  if (/class=["'][^"']*\bcta-caption\b/i.test(attrs)) {
    return { junk: true, reason: 'Sign-off' };
  }
  if (
    meta.nearEnd &&
    trimmed.length <= 90 &&
    /\b(?:is\s+produced\s+in|thanks\s+for\s+reading|see\s+you\s+next\s+week|until\s+next\s+time)\b/i.test(
      trimmed
    )
  ) {
    return { junk: true, reason: 'Sign-off' };
  }

  // Centered italic or parenthetical caption paragraphs (especially after figures/videos/embeds)
  const isCentered = /text-align\s*:\s*center/i.test(attrs);
  const isMostlyItalic = /^(?:<(?:em|i)[^>]*>[\s\S]*<\/(?:em|i)>)$/i.test(inner);
  const isParenthetical = /^\([\s\S]+\)$/.test(trimmed);

  if (
    (isCentered && isMostlyItalic && trimmed.length <= 220) ||
    (isParenthetical && trimmed.length <= 180 && (isMostlyItalic || meta.afterMedia)) ||
    (meta.afterMedia && isMostlyItalic && trimmed.length <= 160)
  ) {
    return { junk: true, reason: 'Caption' };
  }

  // Short introductory lead-in ending in ':'
  if (trimmed.endsWith(':')) {
    const sentences = trimmed.split(/[.!?]+(?:\s+|$)/).filter(Boolean);
    const isSingleShortLeadIn = sentences.length === 1 && trimmed.length <= 120;
    const isShortMediaPointer =
      trimmed.length <= 115 &&
      /\b(?:looks?\s+like\s+this|take\s+a\s+look\s+at\s+(?:some\s+of\s+)?these(?:\s+\w+){0,2})\s*:$/i.test(
        trimmed
      );
    if (isSingleShortLeadIn || isShortMediaPointer) {
      return { junk: true, reason: 'Lead-in' };
    }
  }

  return { junk: false };
}

export function extractBlocksFromHtml(html: string): EssayBlock[] {
  if (!html) return [];

  // Strip noise containers first (avoid greedy div stripping that could eat nested paragraphs)
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<figure[\s\S]*?<\/figure>/gi, '<div data-media-marker="1"></div>');

  const blocks: EssayBlock[] = [];
  const seen = new Set<string>();
  let pCount = 0;
  let qCount = 0;
  let lCount = 0;
  let cCount = 0;

  // Ordered single-pass extraction for blockquotes, code blocks (<pre>), lists, and paragraphs
  const blockRegex = /<(blockquote|pre|ol|ul|p)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(cleaned)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? '';
    const inner = match[3];
    const preceding = cleaned.slice(Math.max(0, match.index - 320), match.index);
    const afterMedia =
      /(?:data-media-marker|video-placeholder|captioned-image-container|<iframe|data-component-name=["'][^"']*(?:Video|Image|Embed))/i.test(
        preceding
      );
    const nearEnd = match.index > cleaned.length * 0.85;

    if (tag === 'pre') {
      const code = extractCodeText(inner);
      if (!code.trim()) continue;
      // Pair with immediately preceding lead-in paragraph ending in ':' if present
      let leadIn: string | undefined;
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'paragraph' && prev.text.trim().endsWith(':')) {
        leadIn = prev.text;
        blocks.pop();
      }
      const key = `code:${code.slice(0, 140)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cCount += 1;
      blocks.push({
        id: `b-c-${cCount}`,
        type: 'code',
        label: cCount === 1 ? 'Code' : `Code ${cCount}`,
        text: leadIn ? `${leadIn}\n${code}` : code,
        leadIn,
        code,
      });
      continue;
    }

    if (tag === 'ol' || tag === 'ul') {
      const items: string[] = [];
      const liRegex = /<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        const text = stripHtml(liMatch[1]);
        if (text.length >= 6 && !isBoilerplate(text, 6)) {
          items.push(text);
        }
      }
      if (items.length >= 2) {
        const key = `list:${items.join('|').slice(0, 140)}`;
        if (!seen.has(key)) {
          seen.add(key);
          lCount += 1;
          blocks.push({
            id: `b-l-${lCount}`,
            type: 'list',
            ordered: tag === 'ol',
            label: `${tag === 'ol' ? 'Numbered List' : 'List'} · ${items.length} items`,
            text: items.join('\n'),
            items: items.slice(0, 7),
          });
        }
      }
      continue;
    }

    const text = stripHtml(inner);
    if (!text || isBoilerplate(text, 18)) continue;

    // Avoid duplicating blockquote inner <p> tags (regex already consumed the blockquote block)
    const key = text.slice(0, 160).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    if (tag === 'blockquote') {
      qCount += 1;
      const isCodeQuote = /<code[\s>]/i.test(inner);
      blocks.push({
        id: `b-q-${qCount}`,
        type: 'quote',
        label: qCount === 1 ? 'Pull Quote' : `Pull Quote ${qCount}`,
        text,
        isCodeQuote: isCodeQuote || undefined,
      });
    } else if (tag === 'p' && text.length >= 18 && text.length <= 2400) {
      const junkInfo = classifyJunkBlock(text, {
        attrs,
        innerHtml: inner,
        afterMedia,
        nearEnd,
      });
      pCount += 1;
      blocks.push({
        id: `b-p-${pCount}`,
        type: 'paragraph',
        label: junkInfo.junk ? junkInfo.reason ?? 'Filtered' : `Paragraph ${pCount}`,
        text,
        junk: junkInfo.junk || undefined,
        junkReason: junkInfo.reason,
      });
    }
  }

  return blocks.slice(0, 200);
}

function getMetaContent(html: string, names: string[]): string | undefined {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const m1 = html.match(re1);
    if (m1?.[1]) return decodeHtmlEntities(m1[1]).trim();

    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i'
    );
    const m2 = html.match(re2);
    if (m2?.[1]) return decodeHtmlEntities(m2[1]).trim();
  }
  return undefined;
}

function extractJsonLd(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') results.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          for (const item of obj['@graph']) {
            if (item && typeof item === 'object') results.push(item as Record<string, unknown>);
          }
        } else {
          results.push(obj);
        }
      }
    } catch {
      // ignore malformed ld+json
    }
  }
  return results;
}

function extractHtmlMetadata(html: string): {
  title?: string;
  subtitle?: string;
  publication?: string;
  author?: string;
  coverImage?: string;
  accentColor?: string;
  articleBody?: string;
  publishedAt?: string;
} {
  const jsonLdItems = extractJsonLd(html);
  const articleLd = jsonLdItems.find((item) => {
    const t = String(item['@type'] ?? '').toLowerCase();
    return t.includes('article') || t.includes('blogposting') || t.includes('newsarticle');
  });

  const authorLd = articleLd?.author;
  let ldAuthorName: string | undefined;
  if (typeof authorLd === 'string') {
    ldAuthorName = authorLd;
  } else if (Array.isArray(authorLd) && authorLd[0] && typeof authorLd[0] === 'object') {
    ldAuthorName = String((authorLd[0] as Record<string, unknown>).name ?? '');
  } else if (authorLd && typeof authorLd === 'object') {
    ldAuthorName = String((authorLd as Record<string, unknown>).name ?? '');
  }

  const publisherLd = articleLd?.publisher as Record<string, unknown> | undefined;
  const ldPublisherName =
    publisherLd && typeof publisherLd.name === 'string' ? publisherLd.name : undefined;

  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitleTag = titleTagMatch?.[1] ? stripHtml(titleTagMatch[1]) : undefined;

  const accentFromCss =
    html.match(/--print_pop:\s*(#[0-9a-f]{3,6})/i)?.[1] ??
    html.match(/--cover_print_primary:\s*(#[0-9a-f]{3,6})/i)?.[1] ??
    html.match(/--accent:\s*(#[0-9a-f]{3,6})/i)?.[1] ??
    getMetaContent(html, ['theme-color']);

  const imageLd = articleLd?.image;
  let ldImage: string | undefined;
  if (typeof imageLd === 'string') {
    ldImage = imageLd;
  } else if (Array.isArray(imageLd) && typeof imageLd[0] === 'string') {
    ldImage = imageLd[0];
  } else if (imageLd && typeof imageLd === 'object' && typeof (imageLd as Record<string, unknown>).url === 'string') {
    ldImage = String((imageLd as Record<string, unknown>).url);
  }

  const title =
    (typeof articleLd?.headline === 'string' ? articleLd.headline : undefined) ??
    getMetaContent(html, ['og:title', 'twitter:title']) ??
    rawTitleTag;

  const subtitle =
    (typeof articleLd?.description === 'string' ? articleLd.description : undefined) ??
    getMetaContent(html, ['og:description', 'description', 'twitter:description']);

  const publication =
    ldPublisherName ?? getMetaContent(html, ['og:site_name', 'application-name']);

  const author =
    ldAuthorName ||
    getMetaContent(html, ['author', 'article:author', 'twitter:creator']);

  const coverImage =
    getMetaContent(html, ['og:image', 'twitter:image', 'twitter:image:src']) ?? ldImage;

  const publishedAt =
    (typeof articleLd?.datePublished === 'string' ? articleLd.datePublished : undefined) ??
    getMetaContent(html, ['article:published_time']);

  const articleBody =
    typeof articleLd?.articleBody === 'string' ? articleLd.articleBody : undefined;

  return {
    title: title ? decodeHtmlEntities(title) : undefined,
    subtitle: subtitle ? decodeHtmlEntities(subtitle) : undefined,
    publication: publication ? decodeHtmlEntities(publication) : undefined,
    author: author ? decodeHtmlEntities(author) : undefined,
    coverImage,
    accentColor: accentFromCss && /^#[0-9a-f]{3,6}$/i.test(accentFromCss) ? accentFromCss : undefined,
    articleBody,
    publishedAt,
  };
}

function extractArticleHtml(html: string): string {
  // Prefer Substack / Ghost / Beehiiv / semantic article containers
  const patterns = [
    /<div[^>]*class="[^"]*\bbody\s+markup\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<div[^>]*class="[^"]*(?:post-footer|visibility-check|paywall)/i,
    /<article[^>]*>([\s\S]*?)<\/article>/i,
    /<main[^>]*>([\s\S]*?)<\/main>/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1] && m[1].length > 200) return m[1];
  }
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  return bodyMatch?.[1] ?? html;
}

function extractBlocksFromPlainText(text: string): EssayBlock[] {
  const blocks: EssayBlock[] = [];
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 20);
  paragraphs.slice(0, 24).forEach((p, i) => {
    blocks.push({
      id: `b-t-${i + 1}`,
      type: 'paragraph',
      label: `Paragraph ${i + 1}`,
      text: p,
    });
  });
  return blocks;
}

function extractSubstackNoteId(url: URL): string | null {
  const match =
    url.pathname.match(/\/note\/c-(\d+)/i) ??
    url.pathname.match(/\/reader\/comment\/(\d+)/i) ??
    url.pathname.match(/\/comments\/(\d+)/i);
  return match?.[1] ?? null;
}

function extractSubstackSlug(url: URL): string | null {
  const match = url.pathname.match(/\/p\/([^/?#]+)/i);
  return match?.[1] ?? null;
}

function extractSubstackInboxPost(url: URL): string | null {
  const match = url.pathname.match(/\/inbox\/post\/(\d+)/i);
  return match?.[1] ?? null;
}

function humanizeHost(hostname: string): string {
  const clean = hostname.replace(/^www\./i, '').replace(/\.substack\.com$/i, '');
  const base = clean.split('.')[0] ?? clean;
  return base
    .split(/[-_]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}

function parseRssForPost(xml: string, targetSlug?: string): {
  title?: string;
  subtitle?: string;
  author?: string;
  publication?: string;
  publishedAt?: string;
  contentHtml?: string;
  coverImage?: string;
} | null {
  const channelTitle = xml.match(/<channel>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  let firstItem: string | null = null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const itemXml = match[1];
    if (!firstItem) firstItem = itemXml;
    const link = itemXml.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    if (!targetSlug || link.includes(targetSlug)) {
      const title = itemXml.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1];
      const description = itemXml.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1];
      const content = itemXml.match(/<content:encoded>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content:encoded>/i)?.[1];
      const author = itemXml.match(/<dc:creator>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/dc:creator>/i)?.[1];
      const pubDate = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1];
      const enclosure = itemXml.match(/<enclosure[^>]+url=["']([^"']+)["']/i)?.[1];
      return {
        title: title ? stripHtml(title) : undefined,
        subtitle: description ? stripHtml(description) : undefined,
        author: author ? stripHtml(author) : undefined,
        publication: channelTitle ? stripHtml(channelTitle) : undefined,
        publishedAt: pubDate?.trim(),
        contentHtml: content ?? description,
        coverImage: enclosure,
      };
    }
  }

  if (firstItem && !targetSlug) {
    const title = firstItem.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1];
    const content = firstItem.match(/<content:encoded>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content:encoded>/i)?.[1];
    return {
      title: title ? stripHtml(title) : undefined,
      publication: channelTitle ? stripHtml(channelTitle) : undefined,
      contentHtml: content,
    };
  }
  return null;
}

async function importSubstackNote(url: URL, commentId: string): Promise<ImportedEssay> {
  const endpoints = [
    `https://substack.com/api/v1/reader/comment/${commentId}`,
    `${url.origin}/api/v1/reader/comment/${commentId}`,
  ];

  let payload: SubstackCommentPayload | null = null;
  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const text = await readTextWithLimit(res, MAX_HTML_BYTES);
        payload = JSON.parse(text) as SubstackCommentPayload;
        break;
      }
    } catch {
      // try next endpoint
    }
  }

  const comment = payload?.item?.comment ?? payload?.comment;
  if (!comment?.body) {
    throw new Error('Could not fetch this Substack Note. It may be private or deleted.');
  }

  const bodyText = comment.body.trim();
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);

  const blocks: EssayBlock[] = [
    {
      id: `note-full`,
      type: bodyText.length < 240 ? 'quote' : 'paragraph',
      label: 'Full Note',
      text: bodyText,
    },
  ];
  if (paragraphs.length > 1) {
    paragraphs.forEach((p, idx) => {
      if (p.length >= 16) {
        blocks.push({
          id: `note-p-${idx + 1}`,
          type: 'paragraph',
          label: `Paragraph ${idx + 1}`,
          text: p,
        });
      }
    });
  }

  const firstImage = comment.attachments?.find((a) => a.imageUrl)?.imageUrl;

  return {
    sourceUrl: url.toString(),
    sourceType: 'substack-note',
    title: 'Substack Note',
    publication: comment.publication_name || 'Substack Notes',
    author: comment.name || comment.handle || 'Substack Writer',
    authorHandle: comment.handle ? `@${comment.handle}` : undefined,
    publishedAt: comment.date,
    coverImage: firstImage,
    blocks,
  };
}

async function importFromUrl(rawUrl: string): Promise<ImportedEssay> {
  const url = validatePublicUrl(rawUrl);
  const warnings: string[] = [];

  // 1. Check Substack Notes
  const noteId = extractSubstackNoteId(url);
  if (noteId) {
    return importSubstackNote(url, noteId);
  }

  const slug = extractSubstackSlug(url);
  const isSubstackHost = url.hostname.endsWith('.substack.com');
  const inboxPostId = extractSubstackInboxPost(url);

  // 2. Try Substack JSON API (works for *.substack.com AND custom domains)
  let postData: SubstackPostPayload | null = null;
  if (slug) {
    try {
      const apiRes = await fetchWithTimeout(`${url.origin}/api/v1/posts/${encodeURIComponent(slug)}`, {
        headers: { Accept: 'application/json' },
      });
      if (apiRes.ok) {
        const contentType = apiRes.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          const rawJson = await readTextWithLimit(apiRes, MAX_HTML_BYTES);
          postData = JSON.parse(rawJson) as SubstackPostPayload;
        }
      }
    } catch {
      // Fall through to HTML/RSS
    }
  } else if (inboxPostId && isSubstackHost) {
    warnings.push('Substack inbox URLs work best with the public post permalink (/p/slug).');
  }

  // 3. Always try HTML metadata enrichment when Substack JSON succeeded OR as primary parser for Ghost/Beehiiv/generic
  let html = '';
  let htmlMeta: ReturnType<typeof extractHtmlMetadata> = {};
  try {
    const htmlRes = await fetchWithTimeout(url.toString(), {
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (htmlRes.ok) {
      const contentType = htmlRes.headers.get('content-type') ?? '';
      if (contentType.includes('text/html') || contentType.includes('xhtml')) {
        html = await readTextWithLimit(htmlRes, MAX_HTML_BYTES);
        htmlMeta = extractHtmlMetadata(html);
      }
    }
  } catch {
    // Non-fatal if we already got postData
  }

  if (postData && (postData.title || postData.body_html || postData.truncated_body_text)) {
    const rawBody = postData.body_html ?? '';
    let blocks = extractBlocksFromHtml(rawBody);

    if (blocks.length === 0 && postData.truncated_body_text) {
      blocks = extractBlocksFromPlainText(postData.truncated_body_text);
    }

    if (blocks.length === 0 && postData.subtitle) {
      blocks = [
        {
          id: 'b-sub-1',
          type: 'quote',
          label: 'Subtitle',
          text: postData.subtitle,
        },
      ];
    }

    if (postData.audience === 'only_paid' || postData.audience === 'founding') {
      warnings.push(
        'This post is marked paid/founding. Showing the public preview — use the Paste Text tab to turn private passages into cards.'
      );
    }

    const bylines = postData.publishedBylines ?? postData.bylines ?? [];
    const primaryAuthor = bylines[0];
    const palette = normalizePalette(postData.coverImagePalette ?? postData.cover_image_palette);

    return {
      sourceUrl: postData.canonical_url || url.toString(),
      sourceType: 'substack-post',
      title: postData.title || htmlMeta.title || 'Untitled Essay',
      subtitle: postData.subtitle || htmlMeta.subtitle,
      publication:
        postData.publication?.name ||
        htmlMeta.publication ||
        humanizeHost(url.hostname),
      author:
        primaryAuthor?.name ||
        postData.publication?.author_name ||
        htmlMeta.author ||
        humanizeHost(url.hostname),
      authorHandle: primaryAuthor?.handle ? `@${primaryAuthor.handle}` : undefined,
      publishedAt: postData.post_date || htmlMeta.publishedAt,
      audience: postData.audience,
      accentColor: postData.publication?.theme_var_color_links || htmlMeta.accentColor,
      coverImage: postData.cover_image || htmlMeta.coverImage,
      coverImagePalette: palette,
      blocks,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  // 4. Generic Ghost / Beehiiv / Blog HTML extraction
  if (html) {
    const articleHtml = extractArticleHtml(html);
    let blocks = extractBlocksFromHtml(articleHtml);
    if (blocks.length === 0 && htmlMeta.articleBody) {
      blocks = extractBlocksFromPlainText(htmlMeta.articleBody);
    }

    if (blocks.length > 0) {
      return {
        sourceUrl: url.toString(),
        sourceType: 'article',
        title: htmlMeta.title || 'Untitled Article',
        subtitle: htmlMeta.subtitle,
        publication: htmlMeta.publication || humanizeHost(url.hostname),
        author: htmlMeta.author || htmlMeta.publication || humanizeHost(url.hostname),
        publishedAt: htmlMeta.publishedAt,
        accentColor: htmlMeta.accentColor,
        coverImage: htmlMeta.coverImage,
        blocks,
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    }
  }

  // 5. Fallback to RSS /feed
  try {
    const rssRes = await fetchWithTimeout(`${url.origin}/feed`, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
    });
    if (rssRes.ok) {
      const xml = await readTextWithLimit(rssRes, MAX_HTML_BYTES);
      const rssItem = parseRssForPost(xml, slug ?? undefined);
      if (rssItem && rssItem.contentHtml) {
        const blocks = extractBlocksFromHtml(rssItem.contentHtml);
        if (blocks.length > 0) {
          return {
            sourceUrl: url.toString(),
            sourceType: 'rss',
            title: rssItem.title || htmlMeta.title || 'Imported Post',
            subtitle: rssItem.subtitle || htmlMeta.subtitle,
            publication: rssItem.publication || htmlMeta.publication || humanizeHost(url.hostname),
            author: rssItem.author || htmlMeta.author || humanizeHost(url.hostname),
            publishedAt: rssItem.publishedAt || htmlMeta.publishedAt,
            accentColor: htmlMeta.accentColor,
            coverImage: rssItem.coverImage || htmlMeta.coverImage,
            blocks,
            warnings: ['Imported via RSS /feed fallback.'],
          };
        }
      }
    }
  } catch {
    // ignore RSS fallback errors
  }

  throw new Error(
    'Could not extract essay text from that URL. If it is behind a paywall or blocks automated requests, copy the text into the Paste Text tab.'
  );
}

function jsonResponse(
  payload: Record<string, unknown>,
  status: number,
  request: Request,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildCorsHeaders(request, {
      'Content-Type': 'application/json; charset=utf-8',
      ...(extraHeaders ?? {}),
    }),
  });
}

async function handleImageProxy(imageUrlRaw: string, request: Request): Promise<Response> {
  const imageUrl = validatePublicUrl(imageUrlRaw);
  const res = await fetchWithTimeout(imageUrl.toString(), {
    headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.1' },
  });
  if (!res.ok) {
    void res.body?.cancel().catch(() => {});
    return jsonResponse({ error: `Image fetch failed (${res.status})` }, 502, request);
  }

  const normalizedType = (res.headers.get('content-type') ?? '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(normalizedType)) {
    void res.body?.cancel().catch(() => {});
    return jsonResponse(
      {
        error:
          normalizedType === 'image/svg+xml'
            ? 'SVG images are not allowed.'
            : 'Target URL did not return a supported raster image.',
      },
      415,
      request
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = await readBodyWithLimit(res, MAX_IMAGE_BYTES);
  } catch (err) {
    if (err instanceof ResponseTooLargeError) {
      return jsonResponse({ error: err.message }, 413, request);
    }
    throw err;
  }

  const body: ArrayBuffer =
    bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? (bytes.buffer as ArrayBuffer)
      : bytes.slice().buffer;

  return new Response(body, {
    status: 200,
    headers: buildCorsHeaders(request, {
      'Content-Type': normalizedType,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    }),
  });
}

/**
 * Shared Web-API Request handler used by both:
 *  - Cloudflare Pages Function (`functions/api/import.ts`)
 *  - Vite dev server middleware (`vite.config.ts`)
 */
export async function handleImportRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(request, {
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      }),
    });
  }

  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, request, {
      Allow: 'GET, OPTIONS',
    });
  }

  const rateLimit = checkRateLimit(getClientIp(request));
  if (!rateLimit.allowed) {
    return jsonResponse(
      { error: 'Too many requests. Please try again shortly.' },
      429,
      request,
      { 'Retry-After': String(rateLimit.retryAfterSeconds) }
    );
  }

  const reqUrl = new URL(request.url);
  const imageParam = reqUrl.searchParams.get('image');
  if (imageParam) {
    try {
      return await handleImageProxy(imageParam, request);
    } catch (err) {
      const status = err instanceof ResponseTooLargeError ? 413 : 400;
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Invalid image URL' },
        status,
        request
      );
    }
  }

  const targetUrl = reqUrl.searchParams.get('url');
  if (!targetUrl) {
    return jsonResponse({ error: 'Missing required ?url= query parameter.' }, 400, request);
  }

  try {
    const essay = await importFromUrl(targetUrl);
    return jsonResponse(essay as unknown as Record<string, unknown>, 200, request, {
      'Cache-Control': 'public, max-age=300',
    });
  } catch (err) {
    const status = err instanceof ResponseTooLargeError ? 413 : 422;
    const message = err instanceof Error ? err.message : 'Failed to import URL.';
    return jsonResponse({ error: message }, status, request);
  }
}
