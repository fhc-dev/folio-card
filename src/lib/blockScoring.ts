import type { EssayBlock } from '../types/folio';

const CAPTION_RE =
  /^(?:here(?:'|’)s\s+(?:a|an|the|another|my)\s+(?:photo|picture|image|chart|graph|map|table|video|screenshot)|photo\s+by|image\s+credit|source:|credit:|above:|below:|fig(?:ure)?\s*\d+|chart\s*\d+|table\s*\d+)/i;

const ATTRIBUTION_LINE_RE =
  /^(?:[—–-]\s*\S|by\s+[A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,3}$)/;

const INLINE_EPIGRAPH_ATTRIBUTION_RE = /["”']\s*[—–-]\s*[A-Z][A-Za-z.'\s-]{2,40}$/;

const INTRO_META_RE =
  /\b(?:in\s+the\s+meantime|re-?post(?:ed|ing)?|in\s+this\s+post|this\s+week(?:'|’)s\s+post|five\s+years\s+ago|a\s+few\s+months\s+ago|i\s+wrote\s+a\s+guide|here(?:'|’)s\s+a\s+quick|before\s+we\s+begin|as\s+a\s+reminder|note:\s)\b/i;

const PROMPT_QUOTE_RE =
  /^(?:research\s+detailed|build\s+me|make\s+the\s+most|create\s+an?\s+animation|generate\s+an?\s+|write\s+a\s+poem|take\s+it\s+as\s+far\s+as\s+it\s+can\s+possibly\s+go)/i;

const FRAGMENT_START_RE = /^(?:…|\.\.\.|\[(?:\.\.\.|…)\]|[a-z])/;

const PROPER_START_RE = /^[“"‘'([A-Z0-9]/;

const SENTENCE_END_RE = /[.!?]["”'’)\]]*$/;

/**
 * Scores an essay block to choose the strongest default card after import.
 * - Never selects junk-flagged blocks or code snippets when prose exists.
 * - Rewards clean pull quotes and short self-contained sentences (~40–160 chars)
 *   as well as crisp editorial paragraphs (~120–400 chars).
 * - Penalizes intro/meta language, fragment quotes ("…", "[...]"), prompt quotes,
 *   epigraphs, captions, trailing colons, and standalone attribution lines.
 */
export function scoreBlockForDefault(block: EssayBlock, index = 0): number {
  if (block.junk) {
    return -1000;
  }

  if (block.type === 'code') {
    return -120;
  }

  if (block.type === 'list') {
    const count = block.items?.length ?? 0;
    return count >= 3 && count <= 5 ? 24 : 10;
  }

  const text = block.text.trim();
  const len = text.length;
  let score = 0;

  const startsCleanly = PROPER_START_RE.test(text) && !FRAGMENT_START_RE.test(text);
  const endsCleanly = SENTENCE_END_RE.test(text);

  if (block.type === 'quote') {
    score += 52;
    if (len >= 50 && len <= 220) score += 28;
    else if (len > 220 && len <= 360) score += 16;
    else if (len > 360) score += 4;

    if (FRAGMENT_START_RE.test(text)) {
      score -= 85;
    }
    if (text.includes('[...]')) {
      // Truncated classical/epigraph quotes
      score -= 65;
    }
    if (block.isCodeQuote || PROMPT_QUOTE_RE.test(text)) {
      score -= 70;
    }
  } else {
    // Short self-contained punchy lines (~40–160 chars)
    if (len >= 40 && len <= 160 && startsCleanly && endsCleanly) {
      score += 62;
    } else if (len >= 120 && len <= 420) {
      score += 50;
      if (len >= 160 && len <= 340) score += 8;
    } else if (len >= 80 && len < 120) {
      score += 30;
    } else if (len > 420 && len <= 650) {
      score += 24;
    } else if (len > 650) {
      score += 6;
    }
  }

  if (endsCleanly) {
    score += 18;
  }

  if (!startsCleanly && block.type === 'paragraph') {
    score -= 30;
  }

  // Only heavily penalize tiny non-sentence fragments (< 40 chars)
  if (len < 40) {
    score -= 65;
  }

  if (text.endsWith(':')) {
    score -= 70;
  }

  if (INTRO_META_RE.test(text) || /^p\.?s\.?\s*:/i.test(text)) {
    score -= 38;
  }

  // Mild penalty for context-dependent openers that assume the previous sentence
  if (
    block.type === 'paragraph' &&
    /^(?:this\s+(?:really\s+does|question|is\s+because|means|happens)|we\s+don(?:'|’)t\s+have\s+a\s+good\s+answer\s+to\s+this|the\s+answer\s+(?:lies|is)\b|and\s+(?:yet|so|then)\b|but\s+(?:still|then)\b)/i.test(
      text
    )
  ) {
    score -= 18;
  }

  if (
    CAPTION_RE.test(text) ||
    (/\b(?:picture|photo|image|chart|graph|diagram|screenshot)\b/i.test(text) && text.endsWith(':'))
  ) {
    score -= 70;
  }

  if (ATTRIBUTION_LINE_RE.test(text)) {
    score -= 75;
  } else if (len < 120 && INLINE_EPIGRAPH_ATTRIBUTION_RE.test(text)) {
    score -= 55;
  }

  // Subtle boost for crisp multi-sentence thesis statements without intro boilerplate
  if (
    block.type === 'paragraph' &&
    len >= 40 &&
    len <= 180 &&
    startsCleanly &&
    endsCleanly &&
    !INTRO_META_RE.test(text) &&
    text.split(/[.!?]\s+/).length >= 2
  ) {
    score += 12;
  }

  // Mild preference for earlier strong blocks, gentle enough that rabbits' "Similar to cats..." wins
  score -= Math.min(index, 25) * 0.25;

  return score;
}

export function pickDefaultBlock(blocks: EssayBlock[]): EssayBlock | undefined {
  if (blocks.length === 0) return undefined;
  const nonJunk = blocks.filter((b) => !b.junk);
  const pool = nonJunk.length > 0 ? nonJunk : blocks;

  let best = pool[0];
  let bestScore = scoreBlockForDefault(best, blocks.indexOf(best));

  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i];
    const origIndex = blocks.indexOf(candidate);
    const s = scoreBlockForDefault(candidate, origIndex);
    if (s > bestScore) {
      bestScore = s;
      best = candidate;
    }
  }
  return best;
}
