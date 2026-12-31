import { describe, expect, it } from 'vitest';
import {
  extractSourceDomain,
  formatDisplaySourceUrl,
  getPublicSourceUrl,
  resolveAttribution,
} from '../lib/attribution';
import { ALL_EXPORT_RATIOS } from '../lib/batchExport';
import {
  ALT_TEXT_MAX_CHARS,
  buildAltText,
  buildPostText,
  buildShareIntentUrl,
  countPostChars,
  PLATFORM_LIMITS,
} from '../lib/postText';
import {
  POST_GESTURE_CLICK_SUPPRESS_MS,
  SENTENCE_DRAG_THRESHOLD_PX,
  applySentenceSelectionToBlocks,
  consumeSuppressedPostGestureClick,
  evaluateSentenceDragMove,
  finishSentencePointerGesture,
  isSentenceSelected,
  sliceSentenceRange,
  splitSentences,
  startSentencePointerGesture,
} from '../lib/sentences';
import { validatePreferences, VALID_RATIOS } from '../lib/studioStorage';
import { getAutoFitBounds, measureAutoFitSize } from '../lib/typography';
import { RATIO_SPECS, type EssayBlock, type ImportedEssay } from '../types/folio';

describe('sentence splitter & exact range selection', () => {
  it('handles English abbreviations, initials, decimals, ellipses, and closing quotes', () => {
    const sample =
      '  Dr. Steven M. Smith measured pi as 3.14 (e.g. for circles in the U.S.) at 9:30 a.m. “Wait... really?” she asked!   Then he smiled… And walked out. ';
    const sentences = splitSentences(sample);
    expect(sentences.map((s) => s.text)).toEqual([
      'Dr. Steven M. Smith measured pi as 3.14 (e.g. for circles in the U.S.) at 9:30 a.m.',
      '“Wait... really?” she asked!',
      'Then he smiled…',
      'And walked out.',
    ]);

    // Joined range must equal the exact original substring byte-for-byte
    const sliced = sliceSentenceRange(sample, sentences, 0, 1);
    expect(sliced).toBe(sample.slice(sentences[0].start, sentences[1].end));
    expect(sample.includes(sliced)).toBe(true);
  });

  it('keeps decimal numbers and versions intact inside sentences', () => {
    const text = 'Version 2.0 shipped for $19.99. Users loved the speed!';
    const sentences = splitSentences(text);
    expect(sentences.map((s) => s.text)).toEqual([
      'Version 2.0 shipped for $19.99.',
      'Users loved the speed!',
    ]);
  });

  it('splits Korean sentence endings and mixed Korean/English prose accurately', () => {
    const text = '이것은 3.14입니다. Dr. Kim은 정말 친절해요! 내일 다시 만날까요? 네, 좋아요.';
    const sentences = splitSentences(text);
    expect(sentences.map((s) => s.text)).toEqual([
      '이것은 3.14입니다.',
      'Dr. Kim은 정말 친절해요!',
      '내일 다시 만날까요?',
      '네, 좋아요.',
    ]);

    const range = sliceSentenceRange(text, sentences, 1, 2);
    expect(range).toBe('Dr. Kim은 정말 친절해요! 내일 다시 만날까요?');
    expect(text.includes(range)).toBe(true);
  });

  it('supports cross-block sentence selection and preserves whole blocks when null', () => {
    const blocks: EssayBlock[] = [
      { id: 'b1', type: 'paragraph', text: 'First sentence. Second sentence.' },
      { id: 'b2', type: 'paragraph', text: 'Third sentence. Fourth sentence.' },
    ];

    expect(applySentenceSelectionToBlocks(blocks, null)).toEqual(blocks);

    const selection = {
      startBlockId: 'b1',
      startIndex: 1,
      endBlockId: 'b2',
      endIndex: 0,
    };
    const sliced = applySentenceSelectionToBlocks(blocks, selection);
    expect(sliced.map((b) => ({ id: b.id, text: b.text }))).toEqual([
      { id: 'b1', text: 'Second sentence.' },
      { id: 'b2', text: 'Third sentence.' },
    ]);

    expect(isSentenceSelected(blocks, selection, 'b1', 0)).toBe(false);
    expect(isSentenceSelected(blocks, selection, 'b1', 1)).toBe(true);
    expect(isSentenceSelected(blocks, selection, 'b2', 0)).toBe(true);
    expect(isSentenceSelected(blocks, selection, 'b2', 1)).toBe(false);
  });
});

describe('new export ratios & preference migration', () => {
  it('defines 1.91:1 Link preview and 9:16 Story in RATIO_SPECS and VALID_RATIOS', () => {
    expect(VALID_RATIOS).toEqual(['1:1', '4:5', '16:9', '1.91:1', '9:16']);
    expect(RATIO_SPECS['1.91:1']).toMatchObject({
      friendlyLabel: 'Link preview',
      platform: 'Substack/blog cover',
      width: 1200,
      height: 630,
      exportWidth: 2400,
      exportHeight: 1260,
    });
    expect(RATIO_SPECS['9:16']).toMatchObject({
      friendlyLabel: 'Story',
      width: 1080,
      height: 1920,
      exportWidth: 2160,
      exportHeight: 3840,
    });
  });

  it('migrates old saved ratio preferences and accepts new ones', () => {
    for (const oldRatio of ['1:1', '4:5', '16:9'] as const) {
      expect(validatePreferences({ ratio: oldRatio, presetId: 'editorial-paper' })).toEqual({
        ratio: oldRatio,
        presetId: 'editorial-paper',
      });
    }
    expect(validatePreferences({ ratio: '1.91:1' })).toEqual({ ratio: '1.91:1' });
    expect(validatePreferences({ ratio: '9:16' })).toEqual({ ratio: '9:16' });
    expect(validatePreferences({ ratio: '3:2' })).toEqual({});
  });

  it('provides sane auto-fit bounds across all 5 ratios', () => {
    for (const ratio of VALID_RATIOS) {
      for (const kind of ['paper', 'book', 'dark', 'photo', 'list'] as const) {
        const bounds = getAutoFitBounds(ratio, kind, false);
        expect(bounds.max).toBeGreaterThan(bounds.min);
        expect(bounds.min).toBeGreaterThanOrEqual(20);
      }
    }
  });
});

describe('buildPostText & buildAltText', () => {
  const longUrl =
    'https://www.very-long-publication-example.substack.com/p/an-extremely-long-article-slug-that-exceeds-normal-limits-by-a-wide-margin?utm_source=substack&utm_medium=email';

  const baseEssay: ImportedEssay = {
    sourceUrl: longUrl,
    sourceType: 'substack-post',
    title: 'Notes on Building Slow Software',
    publication: 'Commonplace Dispatch',
    author: 'Hannah Lindqvist',
    authorHandle: '@hlindqvist',
    blocks: [],
  };

  it('enforces X 280-char limit counting URLs as 23 chars with long quotes and URLs', () => {
    const longQuote =
      'Calm software respects a reader’s attention. ' +
      'It avoids loud growth badges, pulsing pills, and decorative gradients that shout louder than the sentence inside the frame. '.repeat(
        4
      );
    const post = buildPostText(baseEssay, { text: longQuote }, 'x');
    expect(countPostChars(post, 'x')).toBeLessThanOrEqual(PLATFORM_LIMITS.x);
    expect(post).toContain('— Hannah Lindqvist (@hlindqvist)');
    expect(post).toContain(longUrl);
    expect(post).toContain('…');
    // The kept prefix must match the exact start of the original quote
    const quotedMatch = post.match(/^“([\s\S]+?)…”/);
    expect(quotedMatch).not.toBeNull();
    expect(longQuote.startsWith(quotedMatch![1])).toBe(true);
  });

  it('handles missing handle, no-URL pasted essays, and Korean quotes', () => {
    const noHandle = buildPostText(
      { ...baseEssay, authorHandle: undefined },
      { text: 'Short line.' },
      'x'
    );
    expect(noHandle).toContain('— Hannah Lindqvist\n');
    expect(noHandle).not.toContain('(@');

    const handleNoAt = buildPostText(
      { ...baseEssay, authorHandle: 'hlindqvist' },
      { text: 'Short line.' },
      'x'
    );
    expect(handleNoAt).toContain('— Hannah Lindqvist (@hlindqvist)');

    const noUrl = buildPostText(
      { ...baseEssay, sourceUrl: 'pasted://local' },
      { text: '좋은 문장은 조용히 오래 남습니다.' },
      'x'
    );
    expect(noUrl).not.toContain('pasted://');
    expect(noUrl).toContain('“좋은 문장은 조용히 오래 남습니다.”');

    const longKorean =
      '좋은 글은 독자의 시간을 아끼는 데서 시작합니다. 문장을 억지로 늘이지 않고, 필요한 말만 정확한 자리에 두는 일이 생각보다 훨씬 어렵습니다. '.repeat(
        8
      );
    const threadsKorean = buildPostText(
      { ...baseEssay, sourceUrl: 'https://example.kr/post' },
      { text: longKorean },
      'threads'
    );
    expect(countPostChars(threadsKorean, 'threads')).toBeLessThanOrEqual(PLATFORM_LIMITS.threads);
    expect(threadsKorean).toContain('https://example.kr/post');
    expect(threadsKorean).toContain('…');
  });

  it('preserves exact quote in buildAltText and enforces 1000-char cap', () => {
    const quote = 'Constraints do not flatten voice; they give ordinary sentences a frame sturdy enough to travel.';
    const alt = buildAltText(baseEssay, { text: quote });
    expect(alt).toBe(
      `Quote card: "${quote}" — Hannah Lindqvist, Notes on Building Slow Software, Commonplace Dispatch`
    );

    const hugeQuote = 'Every sentence deserves room to breathe on warm paper. '.repeat(30);
    const capped = buildAltText(baseEssay, { text: hugeQuote });
    expect(Array.from(capped).length).toBeLessThanOrEqual(ALT_TEXT_MAX_CHARS);
    expect(capped).toContain('Hannah Lindqvist');
    expect(capped).toContain('Commonplace Dispatch');
    expect(capped).toContain('…');
  });

  it('builds public share-intent URLs cleanly', () => {
    expect(buildShareIntentUrl('x', 'Hello world')).toBe(
      'https://x.com/intent/post?text=Hello%20world'
    );
    expect(buildShareIntentUrl('threads', 'Hello world')).toBe(
      'https://www.threads.net/intent/post?text=Hello%20world'
    );
    expect(
      buildShareIntentUrl('linkedin', 'ignored', 'https://www.example.com/essay')
    ).toBe(
      'https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fwww.example.com%2Fessay'
    );
  });
});

describe('source attribution guarantee & fallback logic', () => {
  it('strips www. from http/https domains and ignores non-web URLs', () => {
    expect(extractSourceDomain('https://www.noahpinion.blog/p/test')).toBe('noahpinion.blog');
    expect(extractSourceDomain('http://example.com/article')).toBe('example.com');
    expect(extractSourceDomain('pasted://local')).toBeNull();
    expect(extractSourceDomain('')).toBeNull();
    expect(getPublicSourceUrl('https://www.example.com/post')).toBe('https://www.example.com/post');
    expect(getPublicSourceUrl('pasted://local')).toBeNull();
  });

  it('shows author + publication/domain, falls back to domain, or prompts when both are empty', () => {
    const full = resolveAttribution({
      author: 'Hannah Lindqvist',
      authorHandle: '@hlindqvist',
      publication: 'Commonplace Dispatch',
      sourceUrl: 'https://www.commonplace.example/p/slow',
    });
    expect(full.primaryLine).toBe('Hannah Lindqvist');
    expect(full.secondaryLine).toBe('@hlindqvist');
    expect(full.sourceLabel).toBe('Commonplace Dispatch');
    expect(full.needsAuthorPrompt).toBe(false);

    const noAuthorWithUrl = resolveAttribution({
      author: '',
      publication: '',
      sourceUrl: 'https://www.example.org/notes/1',
    });
    expect(noAuthorWithUrl.primaryLine).toBe('example.org');
    expect(noAuthorWithUrl.sourceLabel).toBe('example.org');
    expect(noAuthorWithUrl.needsAuthorPrompt).toBe(false);

    const pastedEmpty = resolveAttribution({
      author: '',
      publication: '',
      sourceUrl: 'pasted://local',
    });
    expect(pastedEmpty.primaryLine).toBe('');
    expect(pastedEmpty.sourceLabel).toBe('');
    expect(pastedEmpty.needsAuthorPrompt).toBe(true);
  });
});

describe('St. sentence splitter edge cases', () => {
  it('splits St. when used as a street suffix followed by a new sentence', () => {
    expect(splitSentences('I live on Main St. It is quiet.').map((s) => s.text)).toEqual([
      'I live on Main St.',
      'It is quiet.',
    ]);
    expect(splitSentences('Main St. It is quiet.').map((s) => s.text)).toEqual([
      'Main St.',
      'It is quiet.',
    ]);
    expect(splitSentences('Meet me at 5th St. We leave at noon.').map((s) => s.text)).toEqual([
      'Meet me at 5th St.',
      'We leave at noon.',
    ]);
  });

  it('keeps St. Louis, St. Germain, and lowercase st. together', () => {
    expect(splitSentences('St. Louis is a great city.').map((s) => s.text)).toEqual([
      'St. Louis is a great city.',
    ]);
    expect(splitSentences('St. Germain is nearby.').map((s) => s.text)).toEqual([
      'St. Germain is nearby.',
    ]);
    expect(splitSentences('We visited St. Germain.').map((s) => s.text)).toEqual([
      'We visited St. Germain.',
    ]);
    expect(splitSentences('Visit St. Louis this spring.').map((s) => s.text)).toEqual([
      'Visit St. Louis this spring.',
    ]);
    expect(splitSentences('Mount St. Helens is tall.').map((s) => s.text)).toEqual([
      'Mount St. Helens is tall.',
    ]);
    expect(splitSentences('Walk down main st. Please.').map((s) => s.text)).toEqual([
      'Walk down main st. Please.',
    ]);
  });
});

describe('twitter-text v3 X character weighting', () => {
  it('weights Korean, CJK, emoji (incl. ZWJ & flags), ellipsis, quotes, em-dash, and URLs per X spec', () => {
    expect(countPostChars('한글', 'x')).toBe(4);
    expect(countPostChars('漢字', 'x')).toBe(4);
    expect(countPostChars('😀', 'x')).toBe(2);
    expect(countPostChars('👨‍👩‍👧‍👦', 'x')).toBe(2);
    expect(countPostChars('🇰🇷', 'x')).toBe(2);
    expect(countPostChars('…', 'x')).toBe(2);
    expect(countPostChars('“”—', 'x')).toBe(3);
    expect(countPostChars('https://example.kr/%EA%B8%80/very/long/path', 'x')).toBe(23);
  });

  it('enforces the exact 280 weighted-char boundary for Korean and emoji', () => {
    const exact140Korean = '가'.repeat(140);
    expect(countPostChars(exact140Korean, 'x')).toBe(280);

    const exactEssay: ImportedEssay = {
      sourceUrl: 'pasted://local',
      sourceType: 'paste',
      title: '',
      publication: '',
      author: '',
      blocks: [],
    };
    // Quotes add 2 weight-1 chars -> 139 Korean chars (278) + 2 = 280 exact
    const exactWithQuotes = buildPostText(exactEssay, { text: '가'.repeat(139) }, 'x');
    expect(countPostChars(exactWithQuotes, 'x')).toBe(280);
    expect(exactWithQuotes).toBe(`“${'가'.repeat(139)}”`);

    // 140 Korean chars + 2 quotes = 282 -> must truncate cleanly to <= 280
    const overByTwo = buildPostText(exactEssay, { text: '가'.repeat(140) }, 'x');
    expect(countPostChars(overByTwo, 'x')).toBeLessThanOrEqual(280);
    expect(overByTwo).toContain('…');

    // Emoji boundary: 139 😀 (278) + 2 quotes = 280 exact
    const exactEmoji = buildPostText(exactEssay, { text: '😀'.repeat(139) }, 'x');
    expect(countPostChars(exactEmoji, 'x')).toBe(280);
    const overEmoji = buildPostText(exactEssay, { text: '😀'.repeat(140) }, 'x');
    expect(countPostChars(overEmoji, 'x')).toBeLessThanOrEqual(280);
  });
});

describe('decoded caption URLs & list formatting', () => {
  const koreanEssay: ImportedEssay = {
    sourceUrl: 'https://example.kr/%EA%B8%80',
    sourceType: 'article',
    title: 'Three Habits',
    publication: 'Commonplace Dispatch',
    author: 'Hannah Lindqvist',
    authorHandle: '@hlindqvist',
    blocks: [],
  };

  it('decodes non-ASCII URLs in captions while keeping share-intent URLs percent-encoded', () => {
    expect(formatDisplaySourceUrl('https://example.kr/%EA%B8%80')).toBe('https://example.kr/글');
    const post = buildPostText(koreanEssay, { text: 'Short quote.' }, 'x');
    expect(post).toContain('https://example.kr/글');
    expect(post).not.toContain('%EA%B8%80');

    const xIntent = buildShareIntentUrl('x', post);
    expect(xIntent).toContain(encodeURIComponent('https://example.kr/글'));
    const linkedinIntent = buildShareIntentUrl('linkedin', post, koreanEssay.sourceUrl);
    expect(linkedinIntent).toBe(
      'https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fexample.kr%2F%25EA%25B8%2580'
    );
  });

  it('omits curly quotes around list selections and formats list alt text cleanly', () => {
    const orderedSelection = {
      text: 'Finish what you start. Readers stay longer.',
      blockType: 'list' as const,
      ordered: true,
      items: ['Finish what you start.', 'Readers stay longer.'],
    };
    const post = buildPostText(koreanEssay, orderedSelection, 'linkedin');
    expect(post.startsWith('1. Finish what you start.\n2. Readers stay longer.')).toBe(true);
    expect(post).not.toContain('“');
    expect(post).not.toContain('”');

    const orderedAlt = buildAltText(koreanEssay, orderedSelection);
    expect(orderedAlt).toBe(
      'List card: Three Habits: 1. Finish what you start., 2. Readers stay longer. — Hannah Lindqvist, Commonplace Dispatch'
    );
    expect(orderedAlt.startsWith('—')).toBe(false);

    const unorderedSelection = {
      text: 'Keep plain words. Cut filler.',
      blockType: 'list' as const,
      ordered: false,
      items: ['Keep plain words.', 'Cut filler.'],
    };
    const unorderedPost = buildPostText(koreanEssay, unorderedSelection, 'threads');
    expect(unorderedPost.startsWith('- Keep plain words.\n- Cut filler.')).toBe(true);
    expect(unorderedPost).not.toContain('“');

    const unorderedAlt = buildAltText(koreanEssay, unorderedSelection);
    expect(unorderedAlt).toBe(
      'List card: Three Habits: Keep plain words., Cut filler. — Hannah Lindqvist, Commonplace Dispatch'
    );
    expect(unorderedAlt).not.toContain(': —');
  });
});

describe('all-5-sizes batch export list', () => {
  it('includes 1.91:1 and 9:16 alongside 1:1, 4:5, and 16:9', () => {
    expect(ALL_EXPORT_RATIOS).toEqual(['1:1', '4:5', '16:9', '1.91:1', '9:16']);
  });
});

describe('sentence pointer gesture handling (layout shifts & click suppression)', () => {
  it('ignores stationary layout-shift pointerenter events and selects only the clicked sentence', () => {
    const g0 = startSentencePointerGesture({
      pointerId: 1,
      blockId: 'p1',
      sentIdx: 0,
      isSelectedAtDown: true,
      clientX: 120,
      clientY: 200,
      shiftKey: false,
      source: 'inline',
    });

    // Simulate sentences 1 & 2 shifting underneath the stationary pointer before pointerup
    const shifted1 = evaluateSentenceDragMove(g0, {
      pointerId: 1,
      clientX: 120,
      clientY: 200,
      targetBlockId: 'p1',
      targetSentIdx: 1,
    });
    expect(shifted1?.action).toBe('ignore');
    expect(shifted1?.gesture.dragActivated).toBe(false);

    // Small sub-threshold jitter also ignored
    const jitter = evaluateSentenceDragMove(shifted1!.gesture, {
      pointerId: 1,
      clientX: 120 + SENTENCE_DRAG_THRESHOLD_PX - 2,
      clientY: 200,
      targetBlockId: 'p1',
      targetSentIdx: 2,
    });
    expect(jitter?.action).toBe('ignore');

    const finish = finishSentencePointerGesture(jitter!.gesture, false);
    expect(finish).toEqual({
      action: 'select-single',
      blockId: 'p1',
      sentIdx: 0,
      suppressClick: true,
    });

    // Trailing synthetic click right after pointerup must be suppressed once
    const suppressUntil = 1000 + POST_GESTURE_CLICK_SUPPRESS_MS;
    expect(consumeSuppressedPostGestureClick(suppressUntil, 1020)).toEqual({
      suppress: true,
      nextSuppressUntilMs: null,
    });
    // Subsequent unrelated click passes through
    expect(consumeSuppressedPostGestureClick(null, 1050)).toEqual({
      suppress: false,
      nextSuppressUntilMs: null,
    });
    // Expired suppression window passes through
    expect(consumeSuppressedPostGestureClick(suppressUntil, suppressUntil + 10)).toEqual({
      suppress: false,
      nextSuppressUntilMs: null,
    });
  });

  it('activates drag only after crossing threshold, establishes anchor, and extends across moved targets', () => {
    const g0 = startSentencePointerGesture({
      pointerId: 7,
      blockId: 'p1',
      sentIdx: 0,
      isSelectedAtDown: true,
      clientX: 100,
      clientY: 100,
      shiftKey: false,
      source: 'inline',
    });

    // Cross threshold within sentence 0 -> establishes drag anchor
    const started = evaluateSentenceDragMove(g0, {
      pointerId: 7,
      clientX: 100,
      clientY: 110,
      targetBlockId: 'p1',
      targetSentIdx: 0,
    });
    expect(started?.action).toBe('start');
    expect(started?.selectAnchorFirst).toBe(true);
    expect(started?.gesture.dragActivated).toBe(true);

    // Mid-drag layout shift at identical coordinates must be ignored
    const midShift = evaluateSentenceDragMove(started!.gesture, {
      pointerId: 7,
      clientX: 100,
      clientY: 110,
      targetBlockId: 'p1',
      targetSentIdx: 2,
    });
    expect(midShift?.action).toBe('ignore');

    // Genuine drag motion onto sentence 1 extends selection
    const moved = evaluateSentenceDragMove(midShift!.gesture, {
      pointerId: 7,
      clientX: 100,
      clientY: 132,
      targetBlockId: 'p1',
      targetSentIdx: 1,
    });
    expect(moved?.action).toBe('extend');
    expect(moved?.selectAnchorFirst).toBe(false);

    // Releasing after drag does not collapse selection back to single sentence, and suppresses trailing click
    expect(finishSentencePointerGesture(moved!.gesture, false)).toEqual({
      action: 'none',
      blockId: 'p1',
      sentIdx: 0,
      suppressClick: true,
    });
  });

  it('handles unselected block tap and Shift-click correctly', () => {
    const unselectedTap = startSentencePointerGesture({
      pointerId: 2,
      blockId: 'p2',
      sentIdx: 1,
      isSelectedAtDown: false,
      clientX: 150,
      clientY: 420,
      shiftKey: false,
      source: 'inline',
    });
    expect(finishSentencePointerGesture(unselectedTap, false)).toEqual({
      action: 'select-block-and-sentence',
      blockId: 'p2',
      sentIdx: 1,
      suppressClick: true,
    });

    const shiftClick = startSentencePointerGesture({
      pointerId: 3,
      blockId: 'p1',
      sentIdx: 2,
      isSelectedAtDown: true,
      clientX: 180,
      clientY: 240,
      shiftKey: true,
      source: 'inline',
    });
    expect(finishSentencePointerGesture(shiftClick, false)).toEqual({
      action: 'extend',
      blockId: 'p1',
      sentIdx: 2,
      suppressClick: true,
    });
  });
});

describe('reduced motion & transition-safe auto-fit measurement', () => {
  it('disables animations and transitions with none instead of 0.01ms under prefers-reduced-motion', async () => {
    const fsMod = (await import(/* @vite-ignore */ ('node:fs' as string))) as {
      readFileSync: (path: URL, encoding: string) => string;
    };
    const css = fsMod.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    const reducedBlock = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/);
    expect(reducedBlock).not.toBeNull();
    const body = reducedBlock![1];
    expect(body).toContain('transition: none !important;');
    expect(body).toContain('animation: none !important;');
    expect(body).not.toContain('transition-duration: 0.01ms');
    expect(body).not.toContain('animation-duration: 0.01ms');
    expect(css).toContain('[data-measure-content="true"]');
  });

  it('forces transition: none before measuring so stale sizes never corrupt overflow decisions', () => {
    const makeFakeNode = (opts: { heightForSize: (px: number) => number; initiallyStale?: boolean }) => {
      let currentSize = 24;
      const props = new Map<string, string>();
      const style = {
        fontSize: '24px',
        lineHeight: '1.2',
        transition: opts.initiallyStale ? 'all 0.01ms linear' : '',
        setProperty(name: string, value: string) {
          props.set(name, value);
        },
      };
      return {
        style,
        get scrollHeight() {
          // Simulate a CSS transition returning stale previous height unless transitions are disabled
          const measuredSize = style.transition === 'none'
            ? Number.parseFloat(style.fontSize)
            : currentSize;
          currentSize = Number.parseFloat(style.fontSize);
          return opts.heightForSize(measuredSize);
        },
        get scrollWidth() {
          return 400;
        },
      };
    };

    // Long card that only fits at 32px: without transition: none it would falsely accept max (100px)!
    const longNode = makeFakeNode({
      initiallyStale: true,
      heightForSize: (px) => px * 15,
    });
    const longFit = measureAutoFitSize({
      content: longNode,
      availableW: 800,
      availableH: 520,
      max: 100,
      min: 24,
      step: 2,
      getLineHeight: () => 1.2,
    });
    expect(longNode.style.transition).toBe('none');
    expect(longFit.didFit).toBe(true);
    expect(longFit.chosen).toBe(32);

    // Extremely long card that overflows even at min (24px) must report didFit = false
    const overflowNode = makeFakeNode({
      initiallyStale: true,
      heightForSize: (px) => px * 40,
    });
    const overflowFit = measureAutoFitSize({
      content: overflowNode,
      availableW: 800,
      availableH: 520,
      max: 100,
      min: 24,
      step: 2,
      getLineHeight: () => 1.2,
    });
    expect(overflowFit.didFit).toBe(false);
    expect(overflowFit.chosen).toBe(24);
  });
});

