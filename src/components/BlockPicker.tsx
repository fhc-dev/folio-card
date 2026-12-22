import React, { useMemo, useState } from 'react';
import { AlertCircle, AlignLeft, ExternalLink, ListOrdered, Quote } from 'lucide-react';
import type { BlockType, EssayBlock, ImportedEssay } from '../types/folio';

interface BlockPickerProps {
  essay: ImportedEssay;
  selectedBlockId: string;
  onSelectBlock: (block: EssayBlock) => void;
  importError?: string | null;
}

type FilterTab = 'all' | BlockType;

export const BlockPicker: React.FC<BlockPickerProps> = ({
  essay,
  selectedBlockId,
  onSelectBlock,
  importError,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');

  const counts = useMemo(() => {
    const c = { all: essay.blocks.length, quote: 0, list: 0, paragraph: 0 };
    for (const b of essay.blocks) c[b.type] += 1;
    return c;
  }, [essay.blocks]);

  const filteredBlocks = useMemo(() => {
    if (filter === 'all') return essay.blocks;
    return essay.blocks.filter((b) => b.type === filter);
  }, [essay.blocks, filter]);

  const sourceHost = useMemo(() => {
    try {
      if (essay.sourceUrl.startsWith('http')) {
        return new URL(essay.sourceUrl).hostname.replace(/^www\./, '');
      }
      if (essay.sourceType === 'paste') return 'Pasted text';
      return 'Curated sample';
    } catch {
      return essay.sourceType;
    }
  }, [essay.sourceUrl, essay.sourceType]);

  const iconForType = (type: BlockType) => {
    if (type === 'quote') return <Quote className="w-3 h-3" />;
    if (type === 'list') return <ListOrdered className="w-3 h-3" />;
    return <AlignLeft className="w-3 h-3" />;
  };

  return (
    <aside className="w-full lg:w-[292px] shrink-0 bg-[#f8f6f2] border-r border-[#dfd9cf] flex flex-col min-h-0">
      {/* Essay header summary */}
      <div className="p-4 border-b border-[#e5dfd5]">
        <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.09em] text-[#8a8377] font-medium">
          <span className="truncate">{essay.publication || sourceHost}</span>
          {essay.sourceUrl.startsWith('http') && (
            <a
              href={essay.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[#8a8377] hover:text-[#1b1a18] transition-colors shrink-0"
              title="Open original essay"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        <h2
          className="mt-1.5 text-[18px] leading-[1.2] text-[#1b1a18] line-clamp-2"
          style={{ fontFamily: "'Gambarino', Georgia, serif" }}
        >
          {essay.title}
        </h2>
        <p className="mt-1 text-[12px] text-[#5c574f] truncate">
          {essay.author}
          {essay.authorHandle ? ` · ${essay.authorHandle}` : ''}
        </p>

        {importError && (
          <div className="mt-3 p-2.5 rounded-md bg-[#fbf0ec] border border-[#e7c6bc] text-[#8f3822] text-[12px] leading-snug flex gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{importError}</span>
          </div>
        )}

        {essay.warnings?.map((warn, i) => (
          <div
            key={i}
            className="mt-2.5 p-2 rounded-md bg-[#f5f0e2] border border-[#e1d6b8] text-[#6d5928] text-[11.5px] leading-snug"
          >
            {warn}
          </div>
        ))}
      </div>

      {/* Filter tabs */}
      <div className="px-3 pt-2.5 pb-2 border-b border-[#e5dfd5] flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'quote', label: 'Quotes' },
            { id: 'list', label: 'Lists' },
            { id: 'paragraph', label: 'Body' },
          ] as Array<{ id: FilterTab; label: string }>
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2 py-1 rounded text-[11.5px] font-medium transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                active
                  ? 'bg-[#1b1a18] text-[#f8f6f2]'
                  : 'text-[#5c574f] hover:bg-[#eee9e0] hover:text-[#1b1a18]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[10px] tabular-nums ${
                  active ? 'text-[#f8f6f2]/65' : 'text-[#8a8377]'
                }`}
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Scrollable verbatim block list */}
      <div className="flex-1 overflow-y-auto editorial-scroll p-2.5 space-y-1.5">
        {filteredBlocks.length === 0 ? (
          <div className="p-6 text-center text-[12.5px] text-[#8a8377]">
            No {filter} blocks found in this essay.
          </div>
        ) : (
          filteredBlocks.map((block) => {
            const isSelected = block.id === selectedBlockId;
            return (
              <button
                key={block.id}
                type="button"
                onClick={() => onSelectBlock(block)}
                className={`w-full text-left p-3 rounded-md transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-[#ffffff] border-[#1b1a18]/30 shadow-[0_1px_3px_rgba(27,26,24,0.08)]'
                    : 'bg-transparent border-transparent hover:bg-[#f0ece4]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`inline-flex items-center gap-1 text-[10.5px] uppercase tracking-[0.08em] font-medium ${
                      isSelected ? 'text-[#a34a32]' : 'text-[#8a8377]'
                    }`}
                  >
                    {iconForType(block.type)}
                    <span>{block.label || block.type}</span>
                  </span>
                  {isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#a34a32]" aria-hidden="true" />
                  )}
                </div>

                {block.type === 'list' && block.items ? (
                  <ul className="space-y-1 text-[12.5px] leading-[1.4] text-[#2b2925]">
                    {block.items.slice(0, 3).map((item, i) => (
                      <li key={i} className="line-clamp-1">
                        <span className="text-[#8a8377] mr-1.5 tabular-nums">
                          {block.ordered ? `${i + 1}.` : '—'}
                        </span>
                        {item}
                      </li>
                    ))}
                    {block.items.length > 3 && (
                      <li className="text-[11px] text-[#8a8377]">
                        +{block.items.length - 3} more items
                      </li>
                    )}
                  </ul>
                ) : (
                  <p
                    className={`text-[13px] leading-[1.45] line-clamp-3 ${
                      block.type === 'quote' ? 'text-[#1b1a18] italic' : 'text-[#33302b]'
                    }`}
                    style={
                      block.type === 'quote'
                        ? { fontFamily: "'Boska', Georgia, serif", fontSize: '14px' }
                        : undefined
                    }
                  >
                    {block.text}
                  </p>
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
