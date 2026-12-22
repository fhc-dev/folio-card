import type { EssayBlock } from '../types/folio';

const CAPTION_RE =
  /^(?:here(?:'|’)s\s+(?:a|an|the|another|my)\s+(?:photo|picture|image|chart|graph|map|table|video|screenshot)|photo\s+by|image\s+credit|source:|credit:|above:|below:|fig(?:ure)?\s*\d+|chart\s*\d+|table\s*\d+)/i;

const ATTRIBUTION_LINE_RE =
  /^(?:[—–-]\s*\S|by\s+[A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,3}$)/;

const INLINE_EPIGRAPH_ATTRIBUTION_RE = /["”']\s*[—–-]\s*[A-Z][A-Za-z.'\s-]{2,40}$/;

const SENTENCE_END_RE = /[.!?]["”'’)\]]*$/;

/**
 * Scores an essay block to choose the strongest default card after import.
 * Prefers pull quotes, otherwise substantive paragraphs (~120–450 chars) ending
 * with sentence punctuation. Penalizes fragments (<60 chars), captions,
 * colons at the end, and epigraph/author attribution lines.
 */
export function scoreBlockForDefault(block: EssayBlock, index = 0): number {
  if (block.type === 'list') {
    const count = block.items?.length ?? 0;
    return count >= 3 && count <= 5 ? 24 : 10;
  }

  const text = block.text.trim();
  const len = text.length;
  let score = 0;

  if (block.type === 'quote') {
    score += 55;
    if (len >= 70 && len <= 360) score += 25;
    else if (len > 360 && len <= 520) score += 12;
  } else {
    // Paragraph sweet spot: 120–450 characters
    if (len >= 120 && len <= 450) {
      score += 48;
      // Gentle peak around 200–340 chars for punchy editorial cards
      if (len >= 180 && len <= 360) score += 10;
    } else if (len >= 80 && len < 120) {
      score += 24;
    } else if (len > 450 && len <= 700) {
      score += 18;
    } else if (len > 700) {
      score += 4;
    }
  }

  if (SENTENCE_END_RE.test(text)) {
    score += 16;
  }

  // Heavy penalties for weak default openers
  if (len < 60) {
    score -= 60;
  } else if (len < 80) {
    score -= 18;
  }

  if (text.endsWith(':')) {
    score -= 55;
  }

  if (CAPTION_RE.test(text) || (/\b(?:picture|photo|image|chart|graph|diagram|screenshot)\b/i.test(text) && text.endsWith(':'))) {
    score -= 65;
  }

  if (ATTRIBUTION_LINE_RE.test(text)) {
    score -= 70;
  } else if (len < 120 && INLINE_EPIGRAPH_ATTRIBUTION_RE.test(text)) {
    score -= 45;
  }

  // Slight preference for earlier strong blocks so we stay near the essay's opening thesis
  score -= Math.min(index, 20) * 0.4;

  return score;
}

export function pickDefaultBlock(blocks: EssayBlock[]): EssayBlock | undefined {
  if (blocks.length === 0) return undefined;
  let best = blocks[0];
  let bestScore = scoreBlockForDefault(best, 0);

  for (let i = 1; i < blocks.length; i++) {
    const candidate = blocks[i];
    const s = scoreBlockForDefault(candidate, i);
    if (s > bestScore) {
      bestScore = s;
      best = candidate;
    }
  }
  return best;
}
