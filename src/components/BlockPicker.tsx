import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  ListOrdered,
  Plus,
  Quote,
} from 'lucide-react';
import type { BlockType, EssayBlock, ImportedEssay } from '../types/folio';

interface BlockPickerProps {
  essay: ImportedEssay;
  selectedBlockIds: string[];
  onSelectBlock: (block: EssayBlock) => void;
  onToggleJoinBlock: (block: EssayBlock) => void;
  onClearJoin: () => void;
  importError?: string | null;
}

type FilterTab = 'all' | 'quote' | 'list' | 'paragraph' | 'code';

export const BlockPicker: React.FC<BlockPickerProps> = ({
  essay,
  selectedBlockIds,
  onSelectBlock,
  onToggleJoinBlock,
  onClearJoin,
  importError,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [showFiltered, setShowFiltered] = useState(false);

  const cleanBlocks = useMemo(
    () => essay.blocks.filter((b) => !b.junk),
    [essay.blocks]
  );
  const junkBlocks = useMemo(
    () => essay.blocks.filter((b) => Boolean(b.junk)),
    [essay.blocks]
  );

  const counts = useMemo(() => {
    const c = { all: cleanBlocks.length, quote: 0, list: 0, paragraph: 0, code: 0 };
    for (const b of cleanBlocks) c[b.type] += 1;
    return c;
  }, [cleanBlocks]);

  const filteredBlocks = useMemo(() => {
    if (filter === 'all') return cleanBlocks;
    return cleanBlocks.filter((b) => b.type === filter);
  }, [cleanBlocks, filter]);

  // Determine which paragraph/quote blocks are immediately adjacent to current joined range
  const joinEligibility = useMemo(() => {
    const selectedSet = new Set(selectedBlockIds);
    const indices = selectedBlockIds
      .map((id) => cleanBlocks.findIndex((b) => b.id === id))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b);

    const minIdx = indices[0] ?? -1;
    const maxIdx = indices[indices.length - 1] ?? -1;
    const canAddMore = selectedBlockIds.length < 3;

    const map = new Map<string, { joined: boolean; canToggle: boolean; reason: string }>();
    cleanBlocks.forEach((b, idx) => {
      if (b.type === 'list' || b.type === 'code') {
        map.set(b.id, {
          joined: selectedSet.has(b.id),
          canToggle: false,
          reason: 'Lists and code blocks cannot be joined with paragraphs',
        });
        return;
      }
      if (selectedSet.has(b.id)) {
        const isEdge = idx === minIdx || idx === maxIdx;
        const canRemove = selectedBlockIds.length > 1 && isEdge;
        map.set(b.id, {
          joined: true,
          canToggle: canRemove,
          reason: canRemove
            ? 'Remove from combined card'
            : selectedBlockIds.length === 1
              ? 'Selected block'
              : 'Remove outer blocks first',
        });
        return;
      }
      const isAdjacent = minIdx >= 0 && (idx === minIdx - 1 || idx === maxIdx + 1);
      const selectedHasNonText = cleanBlocks.some(
        (item) => selectedSet.has(item.id) && (item.type === 'list' || item.type === 'code')
      );
      const canToggle = canAddMore && isAdjacent && !selectedHasNonText;
      map.set(b.id, {
        joined: false,
        canToggle,
        reason: canToggle
          ? 'Join this consecutive block onto the card'
          : !canAddMore
            ? 'Maximum 3 blocks combined'
            : 'Only consecutive paragraphs or quotes can be joined',
      });
    });
    return map;
  }, [cleanBlocks, selectedBlockIds]);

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
    if (type === 'code') return <Code2 className="w-3 h-3" />;
    return <AlignLeft className="w-3 h-3" />;
  };

  const renderBlockCard = (block: EssayBlock, isJunkCard = false) => {
    const state = joinEligibility.get(block.id);
    const isSelected = selectedBlockIds.includes(block.id);
    const showJoinBtn = !isJunkCard && block.type !== 'list' && block.type !== 'code';

    return (
      <div
        key={block.id}
        className={`group relative rounded-md transition-all border ${
          isSelected
            ? 'bg-[#ffffff] border-[#1b1a18]/30 shadow-[0_1px_3px_rgba(27,26,24,0.08)]'
            : isJunkCard
              ? 'bg-transparent border-transparent opacity-75 hover:opacity-100 hover:bg-[#f0ece4]'
              : 'bg-transparent border-transparent hover:bg-[#f0ece4]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectBlock(block)}
          className={`w-full text-left p-3 ${showJoinBtn ? 'pr-9' : 'pr-3'} cursor-pointer block`}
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
          ) : block.type === 'code' ? (
            <div className="space-y-1">
              {block.leadIn && (
                <p className="text-[12px] text-[#454038] line-clamp-1">{block.leadIn}</p>
              )}
              <pre
                className="text-[11px] leading-[1.35] text-[#1b1a18] bg-[#efebe3] border border-[#ded7c9] rounded px-2 py-1 overflow-hidden line-clamp-2 whitespace-pre-wrap"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                {block.code ?? block.text}
              </pre>
            </div>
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

        {showJoinBtn && state && (
          <button
            type="button"
            id={`join-btn-${block.id}`}
            onClick={(e) => {
              e.stopPropagation();
              if (state.canToggle) onToggleJoinBlock(block);
            }}
            disabled={!state.canToggle}
            title={state.reason}
            aria-label={state.reason}
            className={`absolute top-2.5 right-2 w-6 h-6 rounded flex items-center justify-center border transition-colors ${
              state.joined && selectedBlockIds.length > 1
                ? 'bg-[#a34a32] border-[#a34a32] text-white cursor-pointer hover:bg-[#8d3f2a]'
                : state.joined
                  ? 'bg-[#1b1a18] border-[#1b1a18] text-white opacity-90 cursor-default'
                  : state.canToggle
                    ? 'bg-white border-[#d2c9b8] text-[#4a453d] hover:border-[#a34a32] hover:text-[#a34a32] cursor-pointer'
                    : 'bg-transparent border-transparent text-[#b8b0a3] opacity-40 cursor-not-allowed'
            }`}
          >
            {state.joined ? <Check className="w-3 h-3" /> : <Plus className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    );
  };

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'quote', label: 'Quotes' },
    { id: 'list', label: 'Lists' },
    { id: 'paragraph', label: 'Body' },
    ...(counts.code > 0 ? [{ id: 'code' as FilterTab, label: 'Code' }] : []),
  ];

  return (
    <aside className="order-3 lg:order-1 w-full lg:w-[292px] shrink-0 bg-[#f8f6f2] border-t lg:border-t-0 lg:border-r border-[#dfd9cf] flex flex-col min-h-0">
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
        {essay.title ? (
          <h2
            className="mt-1.5 text-[18px] leading-[1.2] text-[#1b1a18] line-clamp-2"
            style={{ fontFamily: "'Gambarino', Georgia, serif" }}
          >
            {essay.title}
          </h2>
        ) : essay.sourceType === 'paste' ? (
          <p className="mt-1.5 text-[12px] text-[#7a7367]">
            No title or author set — add them in the inspector if you like.
          </p>
        ) : null}
        {essay.author && (
          <p className="mt-1 text-[12px] text-[#5c574f] truncate">
            {essay.author}
            {essay.authorHandle ? ` · ${essay.authorHandle}` : ''}
          </p>
        )}

        {selectedBlockIds.length > 1 && (
          <div className="mt-2.5 flex items-center justify-between px-2.5 py-1.5 rounded-md bg-[#f1ede5] border border-[#dad2c4] text-[11.5px] text-[#3a362f]">
            <span>{selectedBlockIds.length} blocks combined</span>
            <button
              type="button"
              onClick={onClearJoin}
              className="text-[#a34a32] font-medium hover:underline cursor-pointer"
            >
              Split
            </button>
          </div>
        )}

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
        {tabs.map((tab) => {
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

      {/* Scrollable clean verbatim block list + collapsed Filtered group */}
      <div className="lg:flex-1 lg:overflow-y-auto max-h-[380px] lg:max-h-none overflow-y-auto editorial-scroll p-2.5 space-y-1.5">
        {filteredBlocks.length === 0 ? (
          <div className="p-6 text-center text-[12.5px] text-[#8a8377]">
            No {filter} blocks found in this essay.
          </div>
        ) : (
          filteredBlocks.map((block) => renderBlockCard(block, false))
        )}

        {junkBlocks.length > 0 && filter === 'all' && (
          <div className="pt-2 mt-2 border-t border-[#e5dfd5]">
            <button
              type="button"
              id="toggle-filtered-blocks-btn"
              onClick={() => setShowFiltered((v) => !v)}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] hover:bg-[#eee9e0] transition-colors cursor-pointer"
            >
              <span>Filtered / Furniture ({junkBlocks.length})</span>
              {showFiltered ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {showFiltered && (
              <div className="mt-1.5 space-y-1">
                {junkBlocks.map((block) => renderBlockCard(block, true))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
