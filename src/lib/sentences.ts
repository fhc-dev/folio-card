import type { EssayBlock } from '../types/folio';

export interface SentenceSlice {
  index: number;
  start: number;
  end: number;
  /** Exact substring `sourceText.slice(start, end)` with only outer whitespace trimmed. */
  text: string;
}

export interface SentenceSelection {
  startBlockId: string;
  startIndex: number;
  endBlockId: string;
  endIndex: number;
}

const TITLE_ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'st',
  'vs',
  'e.g',
  'i.e',
  'cf',
  'al',
  'no',
  'vol',
  'fig',
  'dept',
  'est',
  'approx',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
]);

const ENDABLE_ABBREVIATIONS = new Set([
  'a.m',
  'p.m',
  'u.s',
  'u.k',
  'etc',
  'sr',
  'jr',
  'inc',
  'ltd',
  'co',
  'corp',
  'ph.d',
  'm.d',
  'b.a',
  'm.a',
]);

const CLOSING_TRAILERS = new Set(['"', "'", '”', '’', ')', ']', '}', '」', '』', '》', '〉']);
const OPENING_WRAPPERS = /^["'“‘(\[{「『《〈]+/;

function isWhitespace(ch: string | undefined): boolean {
  return ch !== undefined && /\s/.test(ch);
}

function getPrecedingToken(text: string, dotIndex: number): string {
  let i = dotIndex - 1;
  while (i >= 0 && !/\s/.test(text[i])) {
    i -= 1;
  }
  return text.slice(i + 1, dotIndex).replace(OPENING_WRAPPERS, '');
}

const ST_SENTENCE_STARTERS = new Set([
  'it', 'he', 'she', 'they', 'we', 'you', 'i', 'the', 'this', 'that', 'these', 'those',
  'there', 'here', 'then', 'when', 'where', 'while', 'but', 'and', 'or', 'so', 'if',
  'as', 'in', 'on', 'at', 'my', 'our', 'his', 'her', 'its', 'their', 'your', 'no',
  'not', 'now', 'after', 'before', 'all', 'some', 'many', 'most', 'however', 'still',
  'yes', 'well', 'only', 'even', 'just', 'always', 'never', 'people', 'everyone',
]);

const SAINT_PREFIX_WORDS = new Set(['mount', 'mt', 'mt.', 'fort', 'ft', 'ft.', 'port', 'lake', 'cape']);

function getWordImmediatelyBefore(text: string, tokenStartIndex: number): { word: string; start: number } | null {
  let end = tokenStartIndex;
  while (end > 0 && /\s/.test(text[end - 1])) end -= 1;
  if (end === 0) return null;
  let start = end;
  while (start > 0 && !/\s/.test(text[start - 1])) start -= 1;
  const word = text.slice(start, end).replace(OPENING_WRAPPERS, '').replace(/["'”’)\],;:]+$/, '');
  return word ? { word, start } : null;
}

function shouldSplitAfterSt(
  text: string,
  dotIndex: number,
  segStart: number,
  nextAfterWrapper: string | undefined,
  nextSnippet: string
): boolean {
  const tokenStart = dotIndex - 2; // "St"
  if (tokenStart < segStart) return false;
  const rawToken = text.slice(tokenStart, dotIndex);
  // Lowercase "st." stays non-splitting
  if (rawToken !== 'St') return false;
  // Must be followed by a capitalized word starting a new sentence
  if (!nextAfterWrapper || !/^[A-Z]/.test(nextAfterWrapper)) return false;

  const prev = getWordImmediatelyBefore(text, tokenStart);
  // "St. Louis is..." at sentence start -> Saint
  if (!prev) return false;
  const prevLower = prev.word.toLowerCase();
  if (SAINT_PREFIX_WORDS.has(prevLower)) return false;

  const isPrevCapitalizedOrOrdinal =
    /^[A-Z]/.test(prev.word) || /^\d+(?:st|nd|rd|th)$/i.test(prev.word);
  // "We visited St. Germain." -> preceding word is lowercase -> Saint
  if (!isPrevCapitalizedOrOrdinal) return false;

  // If preceding capitalized word is the very first word of the sentence (e.g. "Visit St. Louis." vs "Main St. It is quiet."),
  // split only when the following word is a typical sentence opener.
  if (prev.start <= segStart) {
    const nextWordMatch = nextSnippet.replace(OPENING_WRAPPERS, '').match(/^[A-Za-z]+/);
    const nextWordLower = nextWordMatch ? nextWordMatch[0].toLowerCase() : '';
    return ST_SENTENCE_STARTERS.has(nextWordLower);
  }

  // Mid-sentence capitalized/ordinal word + "St." + space + Capitalized word ("Main St. It is quiet.") -> split
  return true;
}

function classifyAbbreviationBeforeDot(
  text: string,
  dotIndex: number
): 'none' | 'title' | 'endable' {
  const token = getPrecedingToken(text, dotIndex);
  if (!token) return 'none';
  const lower = token.toLowerCase();
  if (TITLE_ABBREVIATIONS.has(lower)) return 'title';
  if (ENDABLE_ABBREVIATIONS.has(lower)) return 'endable';
  // Single ASCII capital initial like "J." or "M."
  if (/^[A-Z]$/.test(token)) return 'title';
  // Dotted initialisms without trailing dot yet, e.g. "e.g", "i.e", "U.S"
  if (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(token)) return 'endable';
  return 'none';
}

function isHangulChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(ch);
}

function isUpperStart(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Z\u00C0-\u024F\uAC00-\uD7AF\u3040-\u9FFF]/.test(ch);
}

/**
 * Splits a block of text into exact verbatim sentence slices while preserving
 * character offsets so joining a contiguous selection matches the original substring
 * byte-for-byte (trimming only leading/trailing whitespace).
 *
 * Handles English abbreviations ("Dr.", "e.g.", "U.S.", single initials), context-aware
 * "St." ("Main St. It is quiet." vs "St. Louis"/"St. Germain"), decimals, ellipses,
 * trailing quotes/brackets, "?" / "!", and Korean sentence endings ("다.", "요.", "죠.", "까?").
 */
export function splitSentences(rawText: string): SentenceSlice[] {
  const len = rawText.length;
  let outerStart = 0;
  let outerEnd = len;
  while (outerStart < outerEnd && isWhitespace(rawText[outerStart])) outerStart += 1;
  while (outerEnd > outerStart && isWhitespace(rawText[outerEnd - 1])) outerEnd -= 1;
  if (outerStart >= outerEnd) return [];

  const slices: SentenceSlice[] = [];
  let segStart = outerStart;
  let i = outerStart;

  const pushSlice = (rawEnd: number) => {
    let s = segStart;
    let e = rawEnd;
    while (s < e && isWhitespace(rawText[s])) s += 1;
    while (e > s && isWhitespace(rawText[e - 1])) e -= 1;
    if (s < e) {
      slices.push({
        index: slices.length,
        start: s,
        end: e,
        text: rawText.slice(s, e),
      });
    }
  };

  while (i < outerEnd) {
    const ch = rawText[i];

    // Preserve explicit line breaks as boundaries
    if (ch === '\n') {
      pushSlice(i);
      i += 1;
      while (i < outerEnd && isWhitespace(rawText[i])) i += 1;
      segStart = i;
      continue;
    }

    if (ch === '.' || ch === '!' || ch === '?' || ch === '…') {
      // Group consecutive terminator characters ("...", "?!", "!!")
      let termEnd = i + 1;
      while (
        termEnd < outerEnd &&
        (rawText[termEnd] === '.' ||
          rawText[termEnd] === '!' ||
          rawText[termEnd] === '?' ||
          rawText[termEnd] === '…')
      ) {
        termEnd += 1;
      }
      const terminator = rawText.slice(i, termEnd);
      const isEllipsis = terminator.includes('…') || terminator.includes('..');

      // Never split inside decimals, domains, or dotted abbreviations like "e.g." / "3.14"
      const nextRaw = rawText[termEnd];
      if (!isEllipsis && ch === '.' && nextRaw !== undefined && /[A-Za-z0-9]/.test(nextRaw)) {
        i = termEnd;
        continue;
      }

      // Consume closing quotes/brackets immediately attached to the sentence ending
      let closeEnd = termEnd;
      while (closeEnd < outerEnd && CLOSING_TRAILERS.has(rawText[closeEnd])) {
        closeEnd += 1;
      }

      // Require whitespace (or end of text) after the closing punctuation/quotes
      if (closeEnd < outerEnd && !isWhitespace(rawText[closeEnd])) {
        i = closeEnd;
        continue;
      }

      // Look ahead past whitespace to decide whether a new sentence starts
      let nextStart = closeEnd;
      while (nextStart < outerEnd && isWhitespace(rawText[nextStart])) nextStart += 1;

      if (nextStart >= outerEnd) {
        pushSlice(closeEnd);
        segStart = outerEnd;
        break;
      }

      const nextSnippet = rawText.slice(nextStart);
      const startsWithOpeningQuote = /^[“"‘']/.test(nextSnippet);
      const peekChar = nextSnippet[0];
      const peekAfterWrapper = nextSnippet.replace(OPENING_WRAPPERS, '')[0];

      // Skip single-dot abbreviations (except "St." as a street suffix and endable abbrs before a quoted sentence)
      if (!isEllipsis && ch === '.' && terminator === '.') {
        const prevChar = rawText[i - 1];
        if (!isHangulChar(prevChar)) {
          const token = getPrecedingToken(rawText, i);
          if (token.toLowerCase() === 'st') {
            if (!shouldSplitAfterSt(rawText, i, segStart, peekAfterWrapper, nextSnippet)) {
              i = closeEnd;
              continue;
            }
          } else {
            const abbrKind = classifyAbbreviationBeforeDot(rawText, i);
            if (abbrKind === 'title') {
              i = closeEnd;
              continue;
            }
            if (abbrKind === 'endable' && !(startsWithOpeningQuote && isUpperStart(peekAfterWrapper))) {
              i = closeEnd;
              continue;
            }
          }
        }
      }

      if (isEllipsis) {
        if (!isUpperStart(peekAfterWrapper)) {
          i = closeEnd;
          continue;
        }
      } else {
        // Keep lowercase continuations (e.g. dialogue tag `"Wait?" she asked.`) together
        if (peekChar !== undefined && /^[a-z]$/.test(peekChar)) {
          i = closeEnd;
          continue;
        }
      }

      pushSlice(closeEnd);
      segStart = nextStart;
      i = nextStart;
      continue;
    }

    i += 1;
  }

  if (segStart < outerEnd) {
    pushSlice(outerEnd);
  }

  return slices;
}

/**
 * Returns the exact substring from `rawText` spanning sentences `[startIdx..endIdx]` inclusive.
 */
export function sliceSentenceRange(
  rawText: string,
  sentences: readonly SentenceSlice[],
  startIdx: number,
  endIdx: number
): string {
  if (sentences.length === 0) return rawText.trim();
  const lo = Math.max(0, Math.min(startIdx, endIdx));
  const hi = Math.min(sentences.length - 1, Math.max(startIdx, endIdx));
  return rawText.slice(sentences[lo].start, sentences[hi].end);
}

/**
 * Normalizes a sentence selection against the currently selected blocks in reading order.
 * Returns null if either block is missing or not a selectable prose block.
 */
export function normalizeSentenceSelection(
  blocks: readonly EssayBlock[],
  selection: SentenceSelection | null
): SentenceSelection | null {
  if (!selection) return null;
  const startBlockIdx = blocks.findIndex((b) => b.id === selection.startBlockId);
  const endBlockIdx = blocks.findIndex((b) => b.id === selection.endBlockId);
  if (startBlockIdx < 0 || endBlockIdx < 0) return null;

  const startBlock = blocks[startBlockIdx];
  const endBlock = blocks[endBlockIdx];
  if (
    startBlock.type === 'list' ||
    startBlock.type === 'code' ||
    endBlock.type === 'list' ||
    endBlock.type === 'code'
  ) {
    return null;
  }

  let a = { blockIdx: startBlockIdx, blockId: startBlock.id, sentIdx: selection.startIndex };
  let b = { blockIdx: endBlockIdx, blockId: endBlock.id, sentIdx: selection.endIndex };
  if (a.blockIdx > b.blockIdx || (a.blockIdx === b.blockIdx && a.sentIdx > b.sentIdx)) {
    const tmp = a;
    a = b;
    b = tmp;
  }

  const startSentences = splitSentences(blocks[a.blockIdx].text);
  const endSentences = splitSentences(blocks[b.blockIdx].text);
  if (startSentences.length === 0 || endSentences.length === 0) return null;

  return {
    startBlockId: a.blockId,
    startIndex: Math.max(0, Math.min(startSentences.length - 1, a.sentIdx)),
    endBlockId: b.blockId,
    endIndex: Math.max(0, Math.min(endSentences.length - 1, b.sentIdx)),
  };
}

/**
 * Checks whether sentence `(blockId, sentenceIdx)` falls within `selection`.
 */
export function isSentenceSelected(
  blocks: readonly EssayBlock[],
  selection: SentenceSelection | null,
  blockId: string,
  sentenceIdx: number
): boolean {
  const norm = normalizeSentenceSelection(blocks, selection);
  if (!norm) return false;
  const targetIdx = blocks.findIndex((b) => b.id === blockId);
  const startIdx = blocks.findIndex((b) => b.id === norm.startBlockId);
  const endIdx = blocks.findIndex((b) => b.id === norm.endBlockId);
  if (targetIdx < startIdx || targetIdx > endIdx) return false;
  if (targetIdx === startIdx && sentenceIdx < norm.startIndex) return false;
  if (targetIdx === endIdx && sentenceIdx > norm.endIndex) return false;
  return true;
}

/**
 * Resolves the exact verbatim blocks to display/export when a sentence-level
 * selection is active. Returns `blocks` untouched when `selection` is null.
 */
export function applySentenceSelectionToBlocks(
  blocks: readonly EssayBlock[],
  selection: SentenceSelection | null
): EssayBlock[] {
  const norm = normalizeSentenceSelection(blocks, selection);
  if (!norm) return [...blocks];

  const startBlockIdx = blocks.findIndex((b) => b.id === norm.startBlockId);
  const endBlockIdx = blocks.findIndex((b) => b.id === norm.endBlockId);
  const result: EssayBlock[] = [];

  for (let i = startBlockIdx; i <= endBlockIdx; i += 1) {
    const block = blocks[i];
    const sentences = splitSentences(block.text);
    const from = i === startBlockIdx ? norm.startIndex : 0;
    const to = i === endBlockIdx ? norm.endIndex : sentences.length - 1;
    const exactText = sliceSentenceRange(block.text, sentences, from, to);
    result.push({
      ...block,
      text: exactText,
    });
  }

  return result;
}
