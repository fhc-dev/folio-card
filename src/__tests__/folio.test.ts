import { describe, expect, it } from 'vitest';
import { pickDefaultBlock, scoreBlockForDefault } from '../lib/blockScoring';
import { extractBlocksFromHtml, isBlockedHost, validatePublicUrl } from '../lib/importer';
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

describe('extractBlocksFromHtml', () => {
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
});

describe('default block scoring', () => {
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

  it('penalizes blocks under 60 chars, trailing colons, and standalone attribution lines', () => {
    const shortFrag: EssayBlock = { id: 's', type: 'paragraph', text: 'I start with the second first.' };
    const colonLead: EssayBlock = {
      id: 'c',
      type: 'paragraph',
      text: 'As I reflect on the lessons of the last twenty years, several patterns stand out clearly:',
    };
    const attrib: EssayBlock = { id: 'a', type: 'paragraph', text: '— Hannah Lindqvist' };
    const solid: EssayBlock = {
      id: 'ok',
      type: 'paragraph',
      text: 'Taste is rarely the act of inventing a new ornament. It is the quieter discipline of choosing one serif with real bones and giving it room to breathe.',
    };

    expect(scoreBlockForDefault(shortFrag)).toBeLessThan(scoreBlockForDefault(solid));
    expect(scoreBlockForDefault(colonLead)).toBeLessThan(scoreBlockForDefault(solid));
    expect(scoreBlockForDefault(attrib)).toBeLessThan(scoreBlockForDefault(solid));
    expect(pickDefaultBlock([shortFrag, colonLead, attrib, solid])?.id).toBe('ok');
  });
});
