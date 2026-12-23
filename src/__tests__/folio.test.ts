import { describe, expect, it } from 'vitest';
import { pickDefaultBlock, scoreBlockForDefault } from '../lib/blockScoring';
import {
  classifyJunkBlock,
  extractBlocksFromHtml,
  isBlockedHost,
  stripHtml,
  validatePublicUrl,
} from '../lib/importer';
import { parsePastedWriting } from '../lib/textParser';
import { getAutoFitBounds } from '../lib/typography';
import type { EssayBlock } from '../types/folio';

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
