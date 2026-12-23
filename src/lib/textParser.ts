import type { EssayBlock, ImportedEssay } from '../types/folio';

interface PasteOptions {
  rawText: string;
  title?: string;
  author?: string;
  authorHandle?: string;
  publication?: string;
}

/**
 * Parses pasted plain text or markdown-like writing into tappable verbatim blocks
 * (pull quotes, paragraphs, and numbered/bulleted lists). Never rewrites words.
 */
export function parsePastedWriting({
  rawText,
  title,
  author,
  authorHandle,
  publication,
}: PasteOptions): ImportedEssay {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  const sections = normalized
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);

  const blocks: EssayBlock[] = [];
  let pCount = 0;
  let qCount = 0;
  let lCount = 0;

  sections.forEach((section) => {
    const lines = section
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // Blockquote lines starting with >
    if (lines.every((l) => l.startsWith('>'))) {
      const text = lines.map((l) => l.replace(/^>\s?/, '')).join(' ').trim();
      if (text) {
        qCount += 1;
        blocks.push({
          id: `paste-q-${qCount}`,
          type: 'quote',
          label: qCount === 1 ? 'Pull Quote' : `Pull Quote ${qCount}`,
          text,
        });
      }
      return;
    }

    // Bullet or numbered list
    const isOrderedList = lines.length >= 2 && lines.every((l) => /^\d+[.)]\s+/.test(l));
    const isBulletList = lines.length >= 2 && lines.every((l) => /^[-*•—]\s+/.test(l));

    if (isOrderedList || isBulletList) {
      const items = lines.map((l) =>
        isOrderedList ? l.replace(/^\d+[.)]\s+/, '').trim() : l.replace(/^[-*•—]\s+/, '').trim()
      );
      lCount += 1;
      blocks.push({
        id: `paste-l-${lCount}`,
        type: 'list',
        ordered: isOrderedList,
        label: `${isOrderedList ? 'Numbered List' : 'List'} · ${items.length} items`,
        text: items.join('\n'),
        items: items.slice(0, 7),
      });
      return;
    }

    // Single list-with-heading pattern (e.g. "Three rules:\n1. ...")
    if (lines.length >= 3) {
      const tail = lines.slice(1);
      const tailOrdered = tail.every((l) => /^\d+[.)]\s+/.test(l));
      const tailBullet = tail.every((l) => /^[-*•—]\s+/.test(l));
      if (tailOrdered || tailBullet) {
        const items = tail.map((l) =>
          tailOrdered ? l.replace(/^\d+[.)]\s+/, '').trim() : l.replace(/^[-*•—]\s+/, '').trim()
        );
        lCount += 1;
        blocks.push({
          id: `paste-l-${lCount}`,
          type: 'list',
          ordered: tailOrdered,
          label: `${tailOrdered ? 'Numbered List' : 'List'} · ${items.length} items`,
          text: lines[0],
          items: items.slice(0, 7),
        });
        return;
      }
    }

    const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) return;

    // Short punchy single line wrapped in quotes or standalone aphorism -> quote
    const isWrappedQuote = /^[“"'].*[”"']$/.test(joined) && joined.length < 320;
    if (isWrappedQuote || (blocks.length === 0 && joined.length <= 180)) {
      qCount += 1;
      blocks.push({
        id: `paste-q-${qCount}`,
        type: 'quote',
        label: qCount === 1 ? 'Quote' : `Quote ${qCount}`,
        text: joined.replace(/^[“"]|[”"]$/g, '').trim(),
      });
    } else {
      pCount += 1;
      blocks.push({
        id: `paste-p-${pCount}`,
        type: 'paragraph',
        label: `Paragraph ${pCount}`,
        text: joined,
      });
    }
  });

  return {
    sourceUrl: 'pasted://local',
    sourceType: 'paste',
    title: title?.trim() || '',
    publication: publication?.trim() || '',
    author: author?.trim() || '',
    authorHandle: authorHandle?.trim() || undefined,
    blocks,
  };
}
