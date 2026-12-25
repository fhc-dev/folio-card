import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickDefaultBlock, scoreBlockForDefault } from '../lib/blockScoring';
import {
  checkRateLimit,
  classifyJunkBlock,
  extractBlocksFromHtml,
  fetchWithTimeout,
  getAllowedCorsOrigin,
  handleImportRequest,
  INVALID_URL_MESSAGE,
  isBlockedHost,
  MAX_IMAGE_BYTES,
  MAX_REDIRECTS,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  readBodyWithLimit,
  resetRateLimiter,
  ResponseTooLargeError,
  stripHtml,
  validatePublicUrl,
} from '../lib/importer';
import { buildSetEntryFilename } from '../lib/batchExport';
import {
  applyBrandKit,
  DEFAULT_BRAND_KIT,
  loadBrandKit,
  loadPreferences,
  normalizeHexColor,
  resolveEffectivePresetId,
  saveBrandKit,
  savePreferences,
  validateBrandKit,
  validatePreferences,
} from '../lib/studioStorage';
import { parsePastedWriting } from '../lib/textParser';
import { getAutoFitBounds } from '../lib/typography';
import { canExportPreset, isStudioPreset, STUDIO_PRESET_IDS } from '../lib/entitlements';
import {
  clearStoredLicenseKey,
  LICENSE_PUBLIC_KEY_JWK,
  LICENSE_STORAGE_KEY,
  loadStoredLicenseKey,
  normalizeLicenseKey,
  saveStoredLicenseKey,
  verifyLicenseKey,
} from '../lib/license';
import {
  CHECKOUT_LOAD_ERROR,
  handlePaddleEvent,
  PADDLE_CLIENT_TOKEN,
  PADDLE_PRICE_ID,
  PADDLE_SCRIPT_URL,
  setCheckoutCompletedHandler,
} from '../lib/paddle';
import {
  clearStudioPreview,
  getCheckoutMode,
  loadStudioPreview,
  saveStudioPreview,
  STUDIO_PREVIEW_STORAGE_KEY,
} from '../lib/checkoutMode';
import { LandingPage } from '../components/LandingPage';
import { TopBar } from '../components/TopBar';
import { UnlockDialog } from '../components/UnlockDialog';
import type { EssayBlock, ImportedEssay, PresetId } from '../types/folio';

describe('importer URL & SSRF validation', () => {
  it('blocks loopback, private RFC1918, link-local, and local hostnames', () => {
    const blocked = [
      'localhost',
      'sub.localhost',
      'printer.local',
      '0.0.0.0',
      '127.0.0.1',
      '10.0.0.5',
      '172.16.4.10',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      '[::1]',
      'fe80::1',
      'fd00::1',
    ];
    for (const host of blocked) {
      expect(isBlockedHost(host), `expected ${host} to be blocked`).toBe(true);
    }
  });

  it('allows public domains and normalizes missing protocol', () => {
    expect(validatePublicUrl('lessig.substack.com/p/test').toString()).toBe(
      'https://lessig.substack.com/p/test'
    );
    expect(validatePublicUrl('https://www.noahpinion.blog/p/the-universe-has-memory-now').hostname).toBe(
      'www.noahpinion.blog'
    );
  });

  it('rejects non-http schemes and private URLs', () => {
    expect(() => validatePublicUrl('file:///etc/passwd')).toThrow();
    expect(() => validatePublicUrl('javascript:alert(1)')).toThrow();
    expect(() => validatePublicUrl('http://127.0.0.1:8080/admin')).toThrow();
    expect(() => validatePublicUrl('http://169.254.169.254/latest/meta-data')).toThrow();
  });
});

describe('stripHtml footnotes (Fix 7)', () => {
  it('removes Substack footnote anchors and sup markers while preserving link text', () => {
    const html =
      'or even heard of.<a class="footnote-anchor" data-component-name="FootnoteAnchorToDOM" id="footnote-anchor-3" href="#footnote-3" target="_self">3</a> It was called “<a href="https://example.com">The Iron Law</a>”<sup>2</sup>.';
    expect(stripHtml(html)).toBe('or even heard of. It was called “The Iron Law”.');
  });

  it('strips footnote digits before trailing colons', () => {
    const html =
      'looks like this<a class="footnote-anchor" data-component-name="FootnoteAnchorToDOM" id="footnote-anchor-1" href="#footnote-1">1</a>:';
    expect(stripHtml(html)).toBe('looks like this:');
  });
});

describe('extractBlocksFromHtml, junk classification & code blocks (Fixes 5 & 8)', () => {
  it('extracts paragraphs, pull quotes without duplication, and lists verbatim', () => {
    const html = `
      <figure><img src="cover.jpg" /><figcaption>Photo by Someone</figcaption></figure>
      <p>Subscribe now</p>
      <p>Share</p>
      <p>This is a genuine opening paragraph that has enough substance to become a card verbatim.</p>
      <blockquote><p>Constraints do not flatten voice; they give ordinary sentences a frame sturdy enough to travel.</p></blockquote>
      <ol>
        <li>Keep the author words verbatim</li>
        <li>Give the serif room to breathe</li>
      </ol>
      <ul>
        <li>First note item here</li>
        <li>Second note item here</li>
      </ul>
      <p>Thanks for reading! Subscribe for free to receive new posts.</p>
    `;
    const blocks = extractBlocksFromHtml(html);
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'quote', 'list', 'list']);
    expect(blocks[1].text).toBe(
      'Constraints do not flatten voice; they give ordinary sentences a frame sturdy enough to travel.'
    );
    expect(blocks[2].ordered).toBe(true);
    expect(blocks[2].items).toHaveLength(2);
    expect(blocks[3].ordered).toBe(false);
  });

  it('does not silently drop paragraphs over 900 chars or essays over 48 blocks', () => {
    const longPara = 'A'.repeat(20) + ' ' + 'writing clearly takes steady discipline '.repeat(30) + 'done.';
    expect(longPara.length).toBeGreaterThan(900);
    const items = Array.from(
      { length: 72 },
      (_, i) =>
        `<p>Paragraph number ${i + 1} explores how calm tools and durable typography keep long essays readable for years.</p>`
    );
    items[2] = `<p>${longPara}</p>`;
    const blocks = extractBlocksFromHtml(items.join('\n'));
    expect(blocks.length).toBe(72);
    expect(blocks[2].text.length).toBeGreaterThan(900);
  });

  it('pairs <pre><code> blocks with their preceding lead-in paragraph and preserves indentation', () => {
    const html = `
      <p>For the moment though, you can get a package to install my version for Pyodide by adding this to <code>pyproject.toml</code>:</p>
      <pre><code><code>dependencies = [
    "google-re2; sys_platform != 'emscripten'",
    "re2-pyodide; sys_platform == 'emscripten'",
]</code></code></pre>
    `;
    const blocks = extractBlocksFromHtml(html);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('code');
    expect(blocks[0].leadIn).toContain('adding this to pyproject.toml:');
    expect(blocks[0].code).toContain('\n    "google-re2');
  });

  it('flags sponsor, promo, centered italic caption, lead-in, furniture, and sign-off blocks as junk', () => {
    expect(classifyJunkBlock('Sponsor message: Try our tool today.').junk).toBe(true);
    expect(classifyJunkBlock('Just a quick thing before this week’s post. If you’ve preordered the book, thank you.').junk).toBe(true);
    expect(
      classifyJunkBlock('(This is a prototype paperback; the real thing will be in hardcover)', {
        attrs: ' style="text-align: center;"',
        innerHtml: '<em>(This is a prototype paperback; the real thing will be in hardcover)</em>',
        afterMedia: true,
      }).junk
    ).toBe(true);
    expect(classifyJunkBlock('Here was my setup when I had two rabbits:').junk).toBe(true);
    expect(classifyJunkBlock('In this newsletter:').junk).toBe(true);
    expect(classifyJunkBlock('Plus 7 links, 4 quotations, 9 releases, and 1 tool').junk).toBe(true);
    expect(
      classifyJunkBlock('Release: datasette 1.0a49', {
        innerHtml: '<strong>Release:</strong> <a href="https://example.com">datasette 1.0a49</a>',
      }).junk
    ).toBe(true);
    expect(
      classifyJunkBlock('Experimental History is produced in the kidneys', {
        attrs: ' class="cta-caption"',
        nearEnd: true,
      }).junk
    ).toBe(true);
    expect(classifyJunkBlock('Similar to cats, really. Quiet, clumsy, vegan cats.').junk).toBe(false);
  });

  it('keeps content-bearing paragraphs ending in ":" in the main list (false positives 1-4)', () => {
    const falsePositives = [
      'Rabbits like to chew electrical cords. This is dangerous for the rabbit and for your house. One way to protect your cords is to put them behind a fenced-off area:',
      'Even if we take Rossi at his word and there are as-yet-unnamed programs out there that are reliable and effective, the question still remains: why aren’t there more of them? Why do so many of our best-laid plans end up like this:',
      'In this way, I think the illusion of control may be another triple-decker fallacy, much like the one I described in Bamboozle Me, Daddy:',
      'The release is overshadowed by Anthropic’s recent announcement of new restrictions on how their models can be used, best expressed in this tweet by Anthropic co-founder Sam McCandlish:',
    ];
    for (const text of falsePositives) {
      expect(classifyJunkBlock(text).junk, `expected main-list keep for: ${text}`).toBe(false);
    }
    const longRossi =
      'In 1987, the sociologist Peter Rossi wrote a tongue-in-cheek paper that accidentally became his intellectual legacy. He would later refer to it as “far from being one of my favorites” and “the source of considerable embarrassment”, and yet it’s the only thing of his that I’ve ever read or even heard of. It was called “The Iron Law of Evaluation” and other metallic rules, and it contained these laws (lightly paraphrased):';
    expect(classifyJunkBlock(longRossi).junk).toBe(false);
  });

  it('still flags short introductory lead-ins and short media pointers ending in ":"', () => {
    const realLeadIns = [
      'Here was my setup when I had two rabbits:',
      'That having been said, without further ado:',
      'Here are the three basic rabbit arrangements that I think are OK:',
      'B) Pen: You can keep your rabbit in an “exercise pen“:',
      'Hay goes in a hay feeder:',
      'Most of those are left-coded failures, so here are some right-coded failures:',
      'As Seneca put it nearly 2,000 years ago:',
      'Other times an academic made a joke that went on to become their most prominent work:',
      'I wrote a book! It’s called The Strangest Idea in the World and you can get it here and looks like this:',
      'If you’re in the UK, you can get it here and it looks like this:',
      'Plus, I’m extremely pleased with how the look of the book turned out. Take a look at some of these pages:',
      'I ran this prompt in the Claude iPhone app, using Opus 5.6 at Medium effort level:',
      'I ramped the effort level up to Max and ran this prompt (used previously with GPT-6.3 Astra):',
      'Claude cranked for 50 minutes and made this (here’s the shared transcript):',
      'Claude was at a disadvantage against GPT-6.3 Astra here for a couple of reasons:',
      'Meanwhile Anthropic’s Alex Albert ran his own variant:',
      'The video Opus 5.6 produced is pretty special:',
      'Two new plugins for Datasette Advent today:',
      'In an essay attacking some of my least favorite AI tropes, I wrote:',
      'Put more starkly, there are three options:',
    ];
    for (const text of realLeadIns) {
      expect(classifyJunkBlock(text).junk, `expected filtered lead-in for: ${text}`).toBe(true);
    }
  });
});

describe('paste metadata defaults (Fix 4)', () => {
  it('leaves missing paste Title, Author, and Publication empty instead of placeholders', () => {
    const paste = parsePastedWriting({
      rawText: 'First thought.\n\n> A thread is a way of hiding one good sentence behind nine average ones.',
    });
    expect(paste.title).toBe('');
    expect(paste.author).toBe('');
    expect(paste.publication).toBe('');
    expect(pickDefaultBlock(paste.blocks)?.text).toBe(
      'A thread is a way of hiding one good sentence behind nine average ones.'
    );
  });
});

describe('default block scoring (Fix 6)', () => {
  it('skips Noahpinion-style epigraph attribution and photo caption in favor of a real paragraph', () => {
    const blocks: EssayBlock[] = [
      { id: 'b0', type: 'paragraph', text: '“That was me! I lived!” — Darian Frey' },
      {
        id: 'b1',
        type: 'paragraph',
        text: 'My father’s name was Steven M. Smith. He was a psychology professor at Texas A&M University who spent his career studying human memory, context-dependent recall, and why ideas stick in the mind long after the moment has passed.',
      },
      {
        id: 'b2',
        type: 'paragraph',
        text: 'Here’s a more fun picture, of him holding me in front of my childhood home:',
      },
    ];
    expect(scoreBlockForDefault(blocks[0], 0)).toBeLessThan(0);
    expect(scoreBlockForDefault(blocks[2], 2)).toBeLessThan(0);
    expect(pickDefaultBlock(blocks)?.id).toBe('b1');
  });

  it('rewards short self-contained rabbits line over meta intro and skips junk/fragment/prompt quotes', () => {
    const intro: EssayBlock = {
      id: 'intro',
      type: 'paragraph',
      text: 'In the meantime, though, I want to help other people know the joy of taking care of rabbits! So I thought I’d re-post my guide, with some updates.',
    };
    const cats: EssayBlock = {
      id: 'cats',
      type: 'paragraph',
      text: 'Similar to cats, really. Quiet, clumsy, vegan cats.',
    };
    const fragQuote: EssayBlock = {
      id: 'frag',
      type: 'quote',
      text: '…cutting open a victim’s back, severing the ribs from the spine, and pulling the lungs out.',
    };
    const promptQuote: EssayBlock = {
      id: 'prompt',
      type: 'quote',
      isCodeQuote: true,
      text: 'Research detailed diagram maps of the layout of SFO airport, and then build me an animation.',
    };
    const junk: EssayBlock = {
      id: 'junk',
      type: 'paragraph',
      junk: true,
      text: 'Sponsor message: buy something great today.',
    };
    const solid: EssayBlock = {
      id: 'solid',
      type: 'paragraph',
      text: 'Before anybody enacts a major social policy or launches any philanthropic programs, they should sacrifice a goat.',
    };

    expect(pickDefaultBlock([junk, intro, cats])?.id).toBe('cats');
    expect(pickDefaultBlock([fragQuote, promptQuote, solid])?.id).toBe('solid');
  });

  it('prefers a strong pull quote over a regular paragraph', () => {
    const blocks: EssayBlock[] = [
      {
        id: 'p1',
        type: 'paragraph',
        text: 'Writers often reach for more ornament when they feel unsure about a sentence, adding extra frames and loud color gradients that pull focus away from the idea itself.',
      },
      {
        id: 'q1',
        type: 'quote',
        text: 'The best software feels less like a cockpit and more like a well-lit room with a single good chair and a quiet table.',
      },
    ];
    expect(pickDefaultBlock(blocks)?.id).toBe('q1');
  });

  it('preserves or raises 16:9 auto-fit ceilings compared to 819f2be', () => {
    expect(getAutoFitBounds('16:9', 'book', false).max).toBeGreaterThanOrEqual(108);
    expect(getAutoFitBounds('16:9', 'list', false).max).toBeGreaterThanOrEqual(96);
    expect(getAutoFitBounds('16:9', 'dark', false).max).toBeGreaterThanOrEqual(118);
    expect(getAutoFitBounds('16:9', 'paper', false).max).toBeGreaterThanOrEqual(124);
  });
});

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('brand kit validation & application', () => {
  const sampleEssay: ImportedEssay = {
    sourceUrl: 'https://example.substack.com/p/test',
    sourceType: 'substack-post',
    title: 'Sample Title',
    publication: 'Source Pub',
    author: 'Source Author',
    authorHandle: '@source',
    accentColor: '#123456',
    blocks: [{ id: 'b1', type: 'paragraph', text: 'Verbatim author words.' }],
  };

  it('validates strict 6-digit hex colors and ignores invalid input', () => {
    expect(normalizeHexColor('#a34a32')).toBe('#A34A32');
    expect(normalizeHexColor('2c4a3e')).toBe('#2C4A3E');
    expect(normalizeHexColor('#fff')).toBeNull();
    expect(normalizeHexColor('#12345678')).toBeNull();
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor('  ')).toBeNull();
    expect(normalizeHexColor('#zzzzzz')).toBeNull();
  });

  it('leaves essay untouched when disabled or fields are empty, and never mutates input', () => {
    const disabled = applyBrandKit(sampleEssay, {
      enabled: false,
      name: 'Brand Author',
      handle: '@brand',
      publication: 'Brand Pub',
      accentColor: '#AA5533',
    });
    expect(disabled).toEqual(sampleEssay);

    const partial = applyBrandKit(sampleEssay, {
      enabled: true,
      name: 'Brand Author',
      handle: '   ',
      publication: '',
      accentColor: 'not-a-hex',
    });
    expect(partial.author).toBe('Brand Author');
    expect(partial.authorHandle).toBe('@source');
    expect(partial.publication).toBe('Source Pub');
    expect(partial.accentColor).toBe('#123456');
    expect(partial).not.toBe(sampleEssay);
    // Input essay must remain strictly unmutated
    expect(sampleEssay.author).toBe('Source Author');
    expect(sampleEssay.accentColor).toBe('#123456');
  });

  it('overrides pasted and imported metadata when enabled with valid values', () => {
    const pasted: ImportedEssay = {
      sourceUrl: 'pasted://local',
      sourceType: 'paste',
      title: '',
      publication: 'Drafts',
      author: 'Paste Author',
      blocks: [{ id: 'p1', type: 'paragraph', text: 'Original words stay identical.' }],
    };
    const branded = applyBrandKit(pasted, {
      enabled: true,
      name: 'Studio Owner',
      handle: '@owner',
      publication: 'My Newsletter',
      accentColor: '2C4A3E',
    });
    expect(branded.author).toBe('Studio Owner');
    expect(branded.authorHandle).toBe('@owner');
    expect(branded.publication).toBe('My Newsletter');
    expect(branded.accentColor).toBe('#2C4A3E');
    expect(branded.blocks).toBe(pasted.blocks);
    expect(pasted.author).toBe('Paste Author');
  });

  it('skips brand accent when applyAccent is false (e.g. Photo preset)', () => {
    const pastedNoAccent: ImportedEssay = {
      sourceUrl: 'pasted://local',
      sourceType: 'paste',
      title: '',
      publication: '',
      author: '',
      blocks: [{ id: 'p1', type: 'paragraph', text: 'Pasted quote.' }],
    };
    const forPhoto = applyBrandKit(
      pastedNoAccent,
      {
        enabled: true,
        name: 'Studio Owner',
        handle: '@owner',
        publication: 'My Newsletter',
        accentColor: '#2C4A3E',
      },
      { applyAccent: false }
    );
    expect(forPhoto.author).toBe('Studio Owner');
    expect(forPhoto.authorHandle).toBe('@owner');
    expect(forPhoto.publication).toBe('My Newsletter');
    expect(forPhoto.accentColor).toBeUndefined();

    const importedForPhoto = applyBrandKit(
      sampleEssay,
      {
        enabled: true,
        name: 'Studio Owner',
        handle: '@owner',
        publication: 'My Newsletter',
        accentColor: '#2C4A3E',
      },
      { applyAccent: false }
    );
    expect(importedForPhoto.accentColor).toBe('#123456');
  });

  it('sanitizes stored brand kit and handles throwing storage safely', () => {
    expect(
      validateBrandKit({
        enabled: true,
        name: 'Ada',
        handle: 123,
        publication: 'Notes',
        accentColor: '#fff',
      })
    ).toEqual({
      enabled: true,
      name: 'Ada',
      handle: '',
      publication: 'Notes',
      accentColor: '',
    });

    const mem = createMemoryStorage();
    expect(
      saveBrandKit(
        { enabled: true, name: 'Ada', handle: '@ada', publication: 'Notes', accentColor: '#a34a32' },
        mem
      )
    ).toBe(true);
    expect(loadBrandKit(mem)).toEqual({
      enabled: true,
      name: 'Ada',
      handle: '@ada',
      publication: 'Notes',
      accentColor: '#A34A32',
    });

    const throwingStorage = {
      ...createMemoryStorage(),
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } as Storage;
    expect(loadBrandKit(throwingStorage)).toEqual(DEFAULT_BRAND_KIT);
    expect(saveBrandKit(DEFAULT_BRAND_KIT, throwingStorage)).toBe(false);
  });
});

describe('remembered studio preferences & batch filenames', () => {
  it('ignores unknown stored values and drops essay text, highlights, and photos', () => {
    const sanitized = validatePreferences({
      presetId: 'dark-tech-minimal',
      ratio: '99:1',
      showTitle: false,
      showAuthor: 'yes',
      showDate: true,
      useSourceAccent: true,
      activeHighlightColor: 'neon-purple',
      essay: { title: 'Should not load' },
      highlights: { 'b1::main::0': 'ochre' },
      customPhotoUrl: 'data:image/png;base64,abc',
    });
    expect(sanitized).toEqual({
      presetId: 'dark-tech-minimal',
      showTitle: false,
      showDate: true,
      useSourceAccent: true,
    });

    const mem = createMemoryStorage();
    expect(
      savePreferences(
        {
          presetId: 'book-excerpt',
          ratio: '4:5',
          showTitle: true,
          showAuthor: false,
          showDate: false,
          useSourceAccent: true,
          activeHighlightColor: 'sage',
        },
        mem
      )
    ).toBe(true);
    expect(loadPreferences(mem)).toEqual({
      presetId: 'book-excerpt',
      ratio: '4:5',
      showTitle: true,
      showAuthor: false,
      showDate: false,
      useSourceAccent: true,
      activeHighlightColor: 'sage',
    });

    const throwingStorage = {
      ...createMemoryStorage(),
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    } as Storage;
    expect(loadPreferences(throwingStorage)).toEqual({});
    expect(savePreferences({ ratio: '16:9' }, throwingStorage)).toBe(false);
  });

  it('formats card set zip filenames in padded essay order', () => {
    expect(buildSetEntryFilename(0, 'My Great Essay!', 'editorial-paper', '4:5')).toBe(
      '01-my-great-essay-editorial-paper-4x5-2x.png'
    );
    expect(buildSetEntryFilename(7, '', 'dark-tech-minimal', '16:9')).toBe(
      '08-folio-card-dark-tech-minimal-16x9-2x.png'
    );
  });

  it('falls back to editorial-paper only for display when list-framework is saved on a non-list block', () => {
    expect(resolveEffectivePresetId('list-framework', false)).toBe('editorial-paper');
    expect(resolveEffectivePresetId('list-framework', true)).toBe('list-framework');
    expect(resolveEffectivePresetId('editorial-paper', true, 'list-framework')).toBe('list-framework');
    expect(resolveEffectivePresetId('editorial-paper', false, 'list-framework')).toBe('editorial-paper');
    expect(resolveEffectivePresetId('dark-tech-minimal', false)).toBe('dark-tech-minimal');
    expect(resolveEffectivePresetId('dark-tech-minimal', true)).toBe('dark-tech-minimal');
    expect(resolveEffectivePresetId('photo-palette', false)).toBe('photo-palette');
    expect(resolveEffectivePresetId('book-excerpt', true)).toBe('book-excerpt');
  });
});

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generateTestKeyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, publicJwk };
}

async function signTestPayload(
  privateKey: CryptoKey,
  payload: Record<string, unknown>
): Promise<{ key: string; payloadB64: string; sigB64: string }> {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = bytesToBase64Url(payloadBytes);
  const signingInput = new TextEncoder().encode(`FOLIO-1.${payloadB64}`);
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    signingInput
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return { key: `FOLIO-1.${payloadB64}.${sigB64}`, payloadB64, sigB64 };
}

describe('entitlements & offline Studio license verification', () => {
  const allPresets: PresetId[] = [
    'editorial-paper',
    'book-excerpt',
    'dark-tech-minimal',
    'photo-palette',
    'list-framework',
  ];

  it('gates all presets except Editorial Paper for export in free mode', () => {
    expect([...STUDIO_PRESET_IDS]).toEqual([
      'book-excerpt',
      'photo-palette',
      'dark-tech-minimal',
      'list-framework',
    ]);

    for (const id of allPresets) {
      expect(canExportPreset(id, true), `Studio should export ${id}`).toBe(true);
      expect(canExportPreset(id, false), `Free export rule for ${id}`).toBe(!isStudioPreset(id));
    }

    expect(canExportPreset('editorial-paper', false)).toBe(true);
    expect(canExportPreset('dark-tech-minimal', false)).toBe(false);
    expect(canExportPreset('list-framework', false)).toBe(false);
    expect(canExportPreset('book-excerpt', false)).toBe(false);
    expect(canExportPreset('photo-palette', false)).toBe(false);
  });

  it('verifies valid ECDSA P-256 keys and rejects tampered, wrong-key, malformed, and unavailable keys', async () => {
    const pairA = await generateTestKeyPair();
    const pairB = await generateTestKeyPair();
    const payload = { v: 1, id: 'test-license-001', plan: 'studio', iat: '2026-12-24' };
    const signed = await signTestPayload(pairA.privateKey, payload);

    // 1. Valid key
    const ok = await verifyLicenseKey(signed.key, pairA.publicJwk);
    expect(ok).toEqual({ valid: true, payload });

    // 2. Tampered payload
    const tamperedPayloadB64 = bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...payload, id: 'test-license-999' }))
    );
    expect(
      await verifyLicenseKey(`FOLIO-1.${tamperedPayloadB64}.${signed.sigB64}`, pairA.publicJwk)
    ).toEqual({ valid: false, reason: 'invalid' });

    // 3. Tampered signature (flip a byte inside the 64-byte payload, avoiding trailing base64 padding bits)
    const flippedChar = signed.sigB64[10] === 'A' ? 'B' : 'A';
    const tamperedSig =
      signed.sigB64.slice(0, 10) + flippedChar + signed.sigB64.slice(11);
    expect(
      await verifyLicenseKey(`FOLIO-1.${signed.payloadB64}.${tamperedSig}`, pairA.publicJwk)
    ).toEqual({ valid: false, reason: 'invalid' });

    // 4. Wrong public key
    expect(await verifyLicenseKey(signed.key, pairB.publicJwk)).toEqual({
      valid: false,
      reason: 'invalid',
    });

    // 5. Malformed string
    expect(await verifyLicenseKey('not-a-license-key', pairA.publicJwk)).toEqual({
      valid: false,
      reason: 'invalid',
    });
    expect(await verifyLicenseKey('FOLIO-2.abc.def', pairA.publicJwk)).toEqual({
      valid: false,
      reason: 'invalid',
    });

    // 6. Null public key
    expect(await verifyLicenseKey(signed.key, null)).toEqual({
      valid: false,
      reason: 'unavailable',
    });
  });

  it('safely loads, saves, and clears stored license keys without throwing', () => {
    const mem = createMemoryStorage();
    expect(loadStoredLicenseKey(mem)).toBeNull();
    expect(saveStoredLicenseKey('  FOLIO-1.abc.def  ', mem)).toBe(true);
    expect(mem.getItem(LICENSE_STORAGE_KEY)).toBe('FOLIO-1.abc.def');
    expect(loadStoredLicenseKey(mem)).toBe('FOLIO-1.abc.def');
    expect(clearStoredLicenseKey(mem)).toBe(true);
    expect(loadStoredLicenseKey(mem)).toBeNull();

    const throwingStorage = {
      ...createMemoryStorage(),
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    } as Storage;
    expect(loadStoredLicenseKey(throwingStorage)).toBeNull();
    expect(saveStoredLicenseKey('FOLIO-1.abc.def', throwingStorage)).toBe(false);
    expect(clearStoredLicenseKey(throwingStorage)).toBe(false);
  });

  it('ships a valid P-256 public JWK with no private field and rejects malformed keys', async () => {
    expect(LICENSE_PUBLIC_KEY_JWK).not.toBeNull();
    expect(LICENSE_PUBLIC_KEY_JWK?.kty).toBe('EC');
    expect(LICENSE_PUBLIC_KEY_JWK?.crv).toBe('P-256');
    expect(LICENSE_PUBLIC_KEY_JWK?.key_ops).toEqual(['verify']);
    expect(typeof LICENSE_PUBLIC_KEY_JWK?.x).toBe('string');
    expect(typeof LICENSE_PUBLIC_KEY_JWK?.y).toBe('string');
    expect('d' in (LICENSE_PUBLIC_KEY_JWK ?? {})).toBe(false);

    // Ensure WebCrypto imports the shipped public key cleanly
    const imported = await crypto.subtle.importKey(
      'jwk',
      LICENSE_PUBLIC_KEY_JWK!,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    expect(imported.type).toBe('public');

    // Malformed keys must be rejected as invalid, not unavailable
    expect(await verifyLicenseKey('')).toEqual({ valid: false, reason: 'invalid' });
    expect(await verifyLicenseKey('FOLIO-1.not-valid.sig')).toEqual({
      valid: false,
      reason: 'invalid',
    });
  });

  it('renders enabled Get a license buttons for live Paddle checkout on landing and unlock dialog', () => {
    expect(PADDLE_SCRIPT_URL).toBe('https://cdn.paddle.com/paddle/v2/paddle.js');
    expect(PADDLE_CLIENT_TOKEN).toBe('live_46cc3914b9a03c2f286377c9f8f');
    expect(PADDLE_PRICE_ID).toBe('pri_01mamvfhg4wpa9dvdtrk38ehyn');
    expect(CHECKOUT_LOAD_ERROR).toBe("Checkout couldn't load. Please try again.");

    const landingHtml = renderToStaticMarkup(
      createElement(LandingPage, { checkoutMode: 'paddle' })
    );
    const landingBtnMatch = landingHtml.match(
      /<button[^>]*id="pricing-get-license-btn"[^>]*>([\s\S]*?)<\/button>/
    );
    expect(landingBtnMatch).not.toBeNull();
    expect(landingBtnMatch![0]).not.toMatch(/\sdisabled(=|>|\s)/);
    expect(landingBtnMatch![1]).toContain('Get a license');
    expect(landingHtml).toContain('License key is emailed within 24 hours of purchase.');
    expect(landingHtml).toContain('href="/app?unlock=1"');
    expect(landingHtml).toContain('Enter license key');
    expect(landingHtml).not.toContain('Licenses open soon');

    const dialogHtml = renderToStaticMarkup(
      createElement(UnlockDialog, {
        isStudio: false,
        checkoutMode: 'paddle',
        onClose: () => {},
        onUnlock: async () => ({ ok: false, message: "That key isn't valid." }),
        onRemoveLicense: () => {},
      })
    );
    const dialogBtnMatch = dialogHtml.match(
      /<button[^>]*id="unlock-get-license-btn"[^>]*>([\s\S]*?)<\/button>/
    );
    expect(dialogBtnMatch).not.toBeNull();
    expect(dialogBtnMatch![0]).not.toMatch(/\sdisabled(=|>|\s)/);
    expect(dialogBtnMatch![1]).toContain('Get a license — $49');
    expect(dialogHtml).toContain('Paste the key from your purchase email to unlock Studio in this browser.');
    expect(dialogHtml).toContain('Don’t have a key yet?');
    expect(dialogHtml).toContain('swlee.dev.9511@gmail.com');
    expect(dialogHtml).not.toContain('Licenses open soon');
  });

  it('defaults to demo checkout mode with session-only Studio Preview and never stores fake license keys', () => {
    expect(getCheckoutMode(undefined)).toBe('demo');
    expect(getCheckoutMode('')).toBe('demo');
    expect(getCheckoutMode('demo')).toBe('demo');
    expect(getCheckoutMode('anything-else')).toBe('demo');
    expect(getCheckoutMode('paddle')).toBe('paddle');
    expect(getCheckoutMode('  PADDLE  ')).toBe('paddle');

    const sessionMem = createMemoryStorage();
    const localMem = createMemoryStorage();
    expect(loadStudioPreview(sessionMem)).toBe(false);
    expect(saveStudioPreview(true, sessionMem)).toBe(true);
    expect(sessionMem.getItem(STUDIO_PREVIEW_STORAGE_KEY)).toBe('1');
    expect(loadStudioPreview(sessionMem)).toBe(true);
    expect(loadStoredLicenseKey(localMem)).toBeNull();
    expect(localMem.length).toBe(0);
    expect(clearStudioPreview(sessionMem)).toBe(true);
    expect(loadStudioPreview(sessionMem)).toBe(false);

    // Default LandingPage renders honest demo preview notice without Paddle checkout CTA
    const demoLandingHtml = renderToStaticMarkup(createElement(LandingPage));
    expect(demoLandingHtml).toContain('id="pricing-enable-preview-btn"');
    expect(demoLandingHtml).toContain('Enable Studio Preview (this session)');
    expect(demoLandingHtml).toContain('paused for portfolio preview');
    expect(demoLandingHtml).not.toContain('id="pricing-get-license-btn"');
    expect(demoLandingHtml).toContain('href="/app?unlock=1"');

    // Default UnlockDialog shows session preview CTA while keeping offline key input
    const demoDialogHtml = renderToStaticMarkup(
      createElement(UnlockDialog, {
        isStudio: false,
        onClose: () => {},
        onUnlock: async () => ({ ok: false, message: "That key isn't valid." }),
        onRemoveLicense: () => {},
      })
    );
    expect(demoDialogHtml).toContain('id="unlock-enable-preview-btn"');
    expect(demoDialogHtml).toContain('Enable Studio Preview (this session)');
    expect(demoDialogHtml).toContain('id="license-key-input"');
    expect(demoDialogHtml).not.toContain('id="unlock-get-license-btn"');

    // Active preview UnlockDialog shows Exit preview mode instead of Remove license
    const activePreviewDialogHtml = renderToStaticMarkup(
      createElement(UnlockDialog, {
        isStudio: true,
        isPreviewMode: true,
        onClose: () => {},
        onUnlock: async () => ({ ok: false, message: "That key isn't valid." }),
        onRemoveLicense: () => {},
      })
    );
    expect(activePreviewDialogHtml).toContain('id="exit-preview-btn"');
    expect(activePreviewDialogHtml).toContain('Exit preview mode');
    expect(activePreviewDialogHtml).not.toContain('id="remove-license-btn"');

    // TopBar shows subtle Preview label during session preview mode
    const previewTopBarHtml = renderToStaticMarkup(
      createElement(TopBar, {
        activeMode: 'import',
        onModeChange: () => {},
        onImportUrl: () => {},
        onTrySample: () => {},
        onOpenUnlock: () => {},
        isImporting: false,
        isSampleLoaded: true,
        isStudio: true,
        isPreviewMode: true,
      })
    );
    expect(previewTopBarHtml).toContain('>Preview</button>');
  });

  it('normalizes pasted license keys with quotes, wrapper text, spaces, and line breaks', async () => {
    const pair = await generateTestKeyPair();
    const payload = { v: 1, id: 'norm-test-001', plan: 'studio', iat: '2026-12-24' };
    const signed = await signTestPayload(pair.privateKey, payload);
    const midPayload = Math.floor(signed.payloadB64.length / 2);
    const midSig = Math.floor(signed.sigB64.length / 2);

    const wrapped = [
      'Your license key: "FOLIO-1.',
      `  ${signed.payloadB64.slice(0, midPayload)}`,
      `  ${signed.payloadB64.slice(midPayload)}.`,
      `  ${signed.sigB64.slice(0, midSig)} ${signed.sigB64.slice(midSig)}"`,
      '',
      'Thanks for supporting Folio Card!',
    ].join('\n');

    expect(normalizeLicenseKey(wrapped)).toBe(signed.key);
    expect(normalizeLicenseKey(`  “${signed.key}”  `)).toBe(signed.key);
    expect(normalizeLicenseKey('   ')).toBe('');

    // Verify end-to-end with messy paste + storage persistence
    expect(await verifyLicenseKey(wrapped, pair.publicJwk)).toEqual({ valid: true, payload });
    const mem = createMemoryStorage();
    expect(saveStoredLicenseKey(wrapped, mem)).toBe(true);
    expect(mem.getItem(LICENSE_STORAGE_KEY)).toBe(signed.key);
  });

  it('invokes checkout.completed callback with customer email and ignores other Paddle events', () => {
    const calls: Array<{ email?: string }> = [];
    setCheckoutCompletedHandler((details) => calls.push(details));
    try {
      handlePaddleEvent({ name: 'checkout.opened', data: { customer: { email: 'a@b.com' } } });
      handlePaddleEvent({ name: 'checkout.completed', data: { customer: { email: '  buyer@example.com  ' } } });
      handlePaddleEvent({ name: 'checkout.completed', data: {} });
      handlePaddleEvent({ name: 'checkout.closed' });
    } finally {
      setCheckoutCompletedHandler(null);
    }
    expect(calls).toEqual([{ email: 'buyer@example.com' }, { email: undefined }]);
  });

  it('returns a friendly error message for invalid URL strings', () => {
    for (const bad of ['', '   ', 'http://', 'https://exa mple.com', '://missing-scheme']) {
      expect(() => validatePublicUrl(bad), `expected friendly error for ${JSON.stringify(bad)}`).toThrow(
        INVALID_URL_MESSAGE
      );
    }
    expect(INVALID_URL_MESSAGE).toBe('Please enter a valid article URL (for example, https://...).');
  });
});

describe('importer security hardening', () => {
  beforeEach(() => {
    resetRateLimiter();
  });

  afterEach(() => {
    resetRateLimiter();
    vi.restoreAllMocks();
  });

  it('allows legitimate fc*/fd* domains and blocks trailing-dot, internal, IPv6, and IPv4-mapped hosts', () => {
    const allowed = ['fcbarcelona.com', 'fdic.gov', 'www.fdic.gov', 'fe80.example.com'];
    for (const host of allowed) {
      expect(isBlockedHost(host), `expected ${host} to be allowed`).toBe(false);
      expect(validatePublicUrl(`https://${host}/article`).hostname).toBe(host);
    }

    const blocked = [
      'localhost.',
      'sub.localhost.',
      'metadata.google.internal',
      'metadata.google.internal.',
      'service.internal',
      '::',
      '0:0:0:0:0:0:0:0',
      '0:0:0:0:0:0:0:1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '[::ffff:127.0.0.1]',
      '0000:0000:0000:0000:0000:ffff:7f00:0001',
      'fc00::1',
      'fd12::1',
      'fe80::1',
    ];
    for (const host of blocked) {
      expect(isBlockedHost(host), `expected ${host} to be blocked`).toBe(true);
    }
  });

  it('rejects embedded credentials and non-standard ports while allowing standard HTTP/HTTPS ports', () => {
    expect(() => validatePublicUrl('http://user:pass@example.com')).toThrow(/credentials/i);
    expect(() => validatePublicUrl('https://token@example.com/post')).toThrow(/credentials/i);
    expect(() => validatePublicUrl('http://example.com:6379')).toThrow(/ports/i);
    expect(() => validatePublicUrl('https://example.com:8080/api')).toThrow(/ports/i);
    expect(() => validatePublicUrl('http://example.com:3000')).toThrow(/ports/i);

    expect(validatePublicUrl('http://example.com:80/post').hostname).toBe('example.com');
    expect(validatePublicUrl('https://example.com:443/post').hostname).toBe('example.com');
    expect(validatePublicUrl('https://example.com/post').hostname).toBe('example.com');
  });

  it('blocks SSRF redirects and enforces maximum redirect hops', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: 'http://169.254.169.254/latest/meta-data/' },
      })
    );

    await expect(fetchWithTimeout('https://example.com/start')).rejects.toThrow(/private/i);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[1]?.redirect).toBe('manual');

    // Relative redirect on a valid public host succeeds
    fetchSpy.mockReset();
    fetchSpy
      .mockResolvedValueOnce(
        new Response(null, { status: 301, headers: { Location: '/final-post' } })
      )
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));
    const okRes = await fetchWithTimeout('https://example.com/old-post');
    expect(okRes.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('https://example.com/final-post');

    // Exceeding MAX_REDIRECTS fails cleanly
    fetchSpy.mockReset();
    fetchSpy.mockImplementation(
      async () =>
        new Response(null, {
          status: 302,
          headers: { Location: 'https://example.com/loop' },
        })
    );
    await expect(fetchWithTimeout('https://example.com/loop')).rejects.toThrow(
      new RegExp(`Too many redirects \\(max ${MAX_REDIRECTS}\\)`)
    );
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it('rejects SVG and non-raster image proxy responses with 415 and adds nosniff/sandbox headers on PNG', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    for (const mime of ['image/svg+xml', 'image/svg+xml; charset=utf-8', 'text/html']) {
      fetchSpy.mockResolvedValueOnce(
        new Response('<svg onload="alert(1)"></svg>', {
          status: 200,
          headers: { 'Content-Type': mime },
        })
      );
      const res = await handleImportRequest(
        new Request('https://folio-card.pages.dev/api/import?image=https://cdn.example.com/a.svg')
      );
      expect(res.status, `expected 415 for ${mime}`).toBe(415);
    }

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    fetchSpy.mockResolvedValueOnce(
      new Response(pngBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/png; charset=binary' },
      })
    );
    const pngRes = await handleImportRequest(
      new Request('https://folio-card.pages.dev/api/import?image=https://cdn.example.com/cover.png')
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('content-type')).toBe('image/png');
    expect(pngRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(pngRes.headers.get('content-security-policy')).toBe('sandbox');
    expect(new Uint8Array(await pngRes.arrayBuffer())).toEqual(pngBytes);
  });

  it('enforces streaming byte limits without buffering past the cap and returns 413 for oversized images', async () => {
    // 1. Oversized Content-Length rejects before reading stream
    let pullCount = 0;
    const cancelSpy = vi.fn();
    const declaredStream = new ReadableStream<Uint8Array>({
      pull() {
        pullCount += 1;
      },
      cancel: cancelSpy,
    });
    await expect(
      readBodyWithLimit(
        new Response(declaredStream, { headers: { 'Content-Length': '500' } }),
        100
      )
    ).rejects.toBeInstanceOf(ResponseTooLargeError);
    expect(pullCount).toBe(0);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // 2. Chunk-by-chunk stream cancels immediately when crossing maxBytes
    const chunks = [new Uint8Array(40), new Uint8Array(40), new Uint8Array(40), new Uint8Array(40)];
    let index = 0;
    const streamCancel = vi.fn();
    const chunkedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index < chunks.length) {
          controller.enqueue(chunks[index]);
          index += 1;
        } else {
          controller.close();
        }
      },
      cancel: streamCancel,
    });
    await expect(readBodyWithLimit(new Response(chunkedStream), 100)).rejects.toBeInstanceOf(
      ResponseTooLargeError
    );
    expect(index).toBeLessThan(chunks.length);
    expect(streamCancel).toHaveBeenCalledTimes(1);

    // 3. Oversized image proxy response returns HTTP 413
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(1), {
        status: 200,
        headers: {
          'Content-Type': 'image/jpeg',
          'Content-Length': String(MAX_IMAGE_BYTES + 1),
        },
      })
    );
    const tooLargeRes = await handleImportRequest(
      new Request('https://folio-card.pages.dev/api/import?image=https://cdn.example.com/huge.jpg')
    );
    expect(tooLargeRes.status).toBe(413);
  });

  it('restricts HTTP methods, scopes CORS origins with Vary: Origin, and enforces per-IP rate limits', async () => {
    // Disallowed method returns 405 with Allow header
    const postRes = await handleImportRequest(
      new Request('https://folio-card.pages.dev/api/import?url=https://example.com', {
        method: 'POST',
      })
    );
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get('allow')).toBe('GET, OPTIONS');

    // Allowed origins are echoed with Vary: Origin
    const allowedOrigins = [
      'https://folio-card.pages.dev',
      'https://abc123.folio-card.pages.dev',
      'http://localhost:5173',
      'http://127.0.0.1:4173',
    ];
    for (const origin of allowedOrigins) {
      const optRes = await handleImportRequest(
        new Request('https://folio-card.pages.dev/api/import', {
          method: 'OPTIONS',
          headers: { Origin: origin },
        })
      );
      expect(optRes.status).toBe(204);
      expect(optRes.headers.get('access-control-allow-origin')).toBe(origin);
      expect(optRes.headers.get('vary')).toBe('Origin');
    }

    // Disallowed origins and missing Origin never get Access-Control-Allow-Origin
    const disallowedOrigins = [
      'https://evil.example',
      'https://evil-folio-card.pages.dev',
      'https://folio-card.pages.dev.evil.com',
      'http://localhost.evil.com:5173',
      'null',
    ];
    for (const origin of disallowedOrigins) {
      const req = new Request('https://folio-card.pages.dev/api/import', {
        method: 'OPTIONS',
        headers: { Origin: origin },
      });
      expect(getAllowedCorsOrigin(req), `expected ${origin} disallowed`).toBeNull();
      const res = await handleImportRequest(req);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
      expect(res.headers.get('vary')).toBe('Origin');
    }

    const noOriginRes = await handleImportRequest(
      new Request('https://folio-card.pages.dev/api/import')
    );
    expect(noOriginRes.headers.get('access-control-allow-origin')).toBeNull();
    expect(noOriginRes.headers.get('vary')).toBe('Origin');

    // Rate limiting: 30 allowed per window per IP, 31st returns 429 with Retry-After
    for (let i = 0; i < RATE_LIMIT_MAX; i += 1) {
      const res = await handleImportRequest(
        new Request('https://folio-card.pages.dev/api/import', {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        })
      );
      expect(res.status).toBe(400); // missing ?url=, still counted
    }
    const limitedRes = await handleImportRequest(
      new Request('https://folio-card.pages.dev/api/import', {
        headers: { 'CF-Connecting-IP': '203.0.113.10' },
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(Number(limitedRes.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    const limitedBody = (await limitedRes.json()) as { error?: string };
    expect(limitedBody.error).toMatch(/too many requests/i);

    // Different IP via X-Forwarded-For is unaffected
    const otherIpRes = await handleImportRequest(
      new Request('https://folio-card.pages.dev/api/import', {
        headers: { 'X-Forwarded-For': '198.51.100.7, 10.0.0.1' },
      })
    );
    expect(otherIpRes.status).toBe(400);

    // Sliding window frees slots once the window expires
    resetRateLimiter();
    const baseTime = 1_000_000;
    for (let i = 0; i < RATE_LIMIT_MAX; i += 1) {
      expect(checkRateLimit('192.0.2.5', baseTime + i).allowed).toBe(true);
    }
    const blocked = checkRateLimit('192.0.2.5', baseTime + RATE_LIMIT_MAX);
    expect(blocked.allowed).toBe(false);
    expect(checkRateLimit('192.0.2.5', baseTime + RATE_LIMIT_WINDOW_MS + 1).allowed).toBe(true);
  });
});
