import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  Layers,
  ListOrdered,
  Loader2,
  Lock,
  Plus,
  Quote,
} from 'lucide-react';
import { CARD_SET_MAX } from '../lib/batchExport';
import {
  POST_GESTURE_CLICK_SUPPRESS_MS,
  consumeSuppressedPostGestureClick,
  evaluateSentenceDragMove,
  finishSentencePointerGesture,
  isSentenceSelected,
  splitSentences,
  startSentencePointerGesture,
  type SentencePointerGesture,
  type SentenceSelection,
} from '../lib/sentences';
import type { BlockType, EssayBlock, ImportedEssay, PresetId } from '../types/folio';

interface BlockPickerProps {
  essay: ImportedEssay;
  activePresetId: PresetId;
  selectedBlockIds: string[];
  onSelectBlock: (block: EssayBlock) => void;
  onToggleJoinBlock: (block: EssayBlock) => void;
  onClearJoin: () => void;
  sentenceSelection: SentenceSelection | null;
  onChangeSentenceSelection: (selection: SentenceSelection | null) => void;
  isSetMode: boolean;
  onToggleSetMode: () => void;
  setBlockIds: string[];
  onToggleSetBlock: (block: EssayBlock) => void;
  onClearSet: () => void;
  onExportCardSet: () => void;
  isBatchExporting: boolean;
  batchProgressLabel?: string | null;
  batchExportKind?: 'all-sizes' | 'card-set' | null;
  isStudio: boolean;
  importError?: string | null;
}

type FilterTab = 'all' | 'quote' | 'list' | 'paragraph' | 'code';

export const BlockPicker: React.FC<BlockPickerProps> = ({
  essay,
  activePresetId,
  selectedBlockIds,
  onSelectBlock,
  onToggleJoinBlock,
  onClearJoin,
  sentenceSelection,
  onChangeSentenceSelection,
  isSetMode,
  onToggleSetMode,
  setBlockIds,
  onToggleSetBlock,
  onClearSet,
  onExportCardSet,
  isBatchExporting,
  batchProgressLabel,
  batchExportKind,
  isStudio,
  importError,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [showFiltered, setShowFiltered] = useState(false);
  const [sentencePickerOpen, setSentencePickerOpen] = useState(false);
  const anchorRef = useRef<{ blockId: string; sentIdx: number } | null>(null);
  const pointerGestureRef = useRef<SentencePointerGesture | null>(null);
  const suppressClickUntilRef = useRef<number | null>(null);
  const sentenceButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const inlineSentenceRefs = useRef<Map<string, HTMLSpanElement>>(new Map());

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

  const orderedSetBlocks = useMemo(() => {
    const selectedSet = new Set(setBlockIds);
    return cleanBlocks.filter((b) => selectedSet.has(b.id));
  }, [cleanBlocks, setBlockIds]);

  const orderedSetIds = useMemo(
    () => orderedSetBlocks.map((b) => b.id),
    [orderedSetBlocks]
  );

  const hasNonListInSet = useMemo(
    () => orderedSetBlocks.slice(0, CARD_SET_MAX).some((b) => b.type !== 'list'),
    [orderedSetBlocks]
  );
  const showListFallbackNote = activePresetId === 'list-framework' && hasNonListInSet;

  const setOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    orderedSetIds.forEach((id, idx) => map.set(id, idx + 1));
    return map;
  }, [orderedSetIds]);

  const isOverCap = orderedSetIds.length > CARD_SET_MAX;
  const exportableCount = Math.min(orderedSetIds.length, CARD_SET_MAX);

  const selectedProseBlocks = useMemo(() => {
    return selectedBlockIds
      .map((id) => essay.blocks.find((b) => b.id === id))
      .filter((b): b is EssayBlock => Boolean(b && b.type !== 'list' && b.type !== 'code'));
  }, [essay.blocks, selectedBlockIds]);

  const selectedSentencesByBlock = useMemo(() => {
    return selectedProseBlocks.map((b) => ({
      block: b,
      sentences: splitSentences(b.text),
    }));
  }, [selectedProseBlocks]);

  const flatSentences = useMemo(() => {
    const list: Array<{ key: string; blockId: string; sentIdx: number; text: string }> = [];
    for (const entry of selectedSentencesByBlock) {
      for (const s of entry.sentences) {
        list.push({
          key: `${entry.block.id}::${s.index}`,
          blockId: entry.block.id,
          sentIdx: s.index,
          text: s.text,
        });
      }
    }
    return list;
  }, [selectedSentencesByBlock]);

  const canPickSentences = !isSetMode && flatSentences.length >= 2;
  const selectedSentenceCount = useMemo(() => {
    if (!sentenceSelection) return 0;
    return flatSentences.filter((s) =>
      isSentenceSelected(selectedProseBlocks, sentenceSelection, s.blockId, s.sentIdx)
    ).length;
  }, [flatSentences, selectedProseBlocks, sentenceSelection]);

  const selectSingleSentence = (blockId: string, sentIdx: number) => {
    anchorRef.current = { blockId, sentIdx };
    onChangeSentenceSelection({
      startBlockId: blockId,
      startIndex: sentIdx,
      endBlockId: blockId,
      endIndex: sentIdx,
    });
  };

  const extendSentenceSelection = (blockId: string, sentIdx: number) => {
    const anchor = anchorRef.current ?? (sentenceSelection
      ? { blockId: sentenceSelection.startBlockId, sentIdx: sentenceSelection.startIndex }
      : { blockId, sentIdx });
    anchorRef.current = anchor;
    onChangeSentenceSelection({
      startBlockId: anchor.blockId,
      startIndex: anchor.sentIdx,
      endBlockId: blockId,
      endIndex: sentIdx,
    });
  };

  const latestRef = useRef({
    essayBlocks: essay.blocks,
    selectedBlockIds,
    isBatchExporting,
    onSelectBlock,
    selectSingleSentence,
    extendSentenceSelection,
  });
  latestRef.current = {
    essayBlocks: essay.blocks,
    selectedBlockIds,
    isBatchExporting,
    onSelectBlock,
    selectSingleSentence,
    extendSentenceSelection,
  };

  const applyDragTarget = (
    pointerId: number | undefined,
    clientX: number,
    clientY: number,
    targetBlockId: string,
    targetSentIdx: number
  ) => {
    const gesture = pointerGestureRef.current;
    if (!gesture || latestRef.current.isBatchExporting) return;
    if (gesture.source === 'inline') {
      const allowed = gesture.isSelectedAtDown
        ? latestRef.current.selectedBlockIds.includes(targetBlockId)
        : targetBlockId === gesture.blockId;
      if (!allowed) return;
    }

    const evaluated = evaluateSentenceDragMove(gesture, {
      pointerId,
      clientX,
      clientY,
      targetBlockId,
      targetSentIdx,
    });
    if (!evaluated) return;
    pointerGestureRef.current = evaluated.gesture;

    if (evaluated.selectAnchorFirst) {
      if (!gesture.isSelectedAtDown) {
        const anchorBlock = latestRef.current.essayBlocks.find((b) => b.id === gesture.blockId);
        if (anchorBlock) latestRef.current.onSelectBlock(anchorBlock);
      }
      latestRef.current.selectSingleSentence(gesture.blockId, gesture.sentIdx);
    }
    if (evaluated.action === 'start-and-extend' || evaluated.action === 'extend') {
      latestRef.current.extendSentenceSelection(targetBlockId, targetSentIdx);
    }
  };

  useEffect(() => {
    const parseSentenceKey = (attrValue: string | null): { blockId: string; sentIdx: number } | null => {
      if (!attrValue) return null;
      const sep = attrValue.lastIndexOf('::');
      if (sep <= 0) return null;
      const blockId = attrValue.slice(0, sep);
      const sentIdx = Number.parseInt(attrValue.slice(sep + 2), 10);
      if (!Number.isFinite(sentIdx)) return null;
      return { blockId, sentIdx };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const gesture = pointerGestureRef.current;
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const attrName =
        gesture.source === 'inline' ? 'data-inline-sentence-key' : 'data-sentence-key';
      const hit = el?.closest?.(`[${attrName}]`);
      const parsed = parseSentenceKey(hit?.getAttribute(attrName) ?? null);
      if (!parsed) return;
      applyDragTarget(e.pointerId, e.clientX, e.clientY, parsed.blockId, parsed.sentIdx);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const gesture = pointerGestureRef.current;
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      pointerGestureRef.current = null;
      if (latestRef.current.isBatchExporting) return;

      const result = finishSentencePointerGesture(gesture, e.shiftKey);
      if (result.suppressClick) {
        suppressClickUntilRef.current = performance.now() + POST_GESTURE_CLICK_SUPPRESS_MS;
      }
      if (result.action === 'select-block-and-sentence') {
        const block = latestRef.current.essayBlocks.find((b) => b.id === result.blockId);
        if (block) {
          latestRef.current.onSelectBlock(block);
          latestRef.current.selectSingleSentence(result.blockId, result.sentIdx);
        }
      } else if (result.action === 'extend') {
        latestRef.current.extendSentenceSelection(result.blockId, result.sentIdx);
      } else if (result.action === 'select-single') {
        latestRef.current.selectSingleSentence(result.blockId, result.sentIdx);
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const gesture = pointerGestureRef.current;
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      pointerGestureRef.current = null;
    };

    const handleClickCapture = (e: MouseEvent) => {
      const checked = consumeSuppressedPostGestureClick(
        suppressClickUntilRef.current,
        performance.now()
      );
      suppressClickUntilRef.current = checked.nextSuppressUntilMs;
      if (checked.suppress) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('click', handleClickCapture, true);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('click', handleClickCapture, true);
    };
  }, []);

  const beginSentencePointerGesture = (
    e: React.PointerEvent<HTMLElement>,
    blockId: string,
    sentIdx: number,
    isSelectedAtDown: boolean,
    source: 'inline' | 'list'
  ) => {
    if (e.button !== 0 || isBatchExporting) return;
    e.stopPropagation();
    suppressClickUntilRef.current = null;
    pointerGestureRef.current = startSentencePointerGesture({
      pointerId: e.pointerId,
      blockId,
      sentIdx,
      isSelectedAtDown,
      clientX: e.clientX,
      clientY: e.clientY,
      shiftKey: e.shiftKey,
      source,
    });
  };

  const handleSentencePointerEnter = (
    e: React.PointerEvent<HTMLElement>,
    blockId: string,
    sentIdx: number
  ) => {
    applyDragTarget(e.pointerId, e.clientX, e.clientY, blockId, sentIdx);
  };

  const handleSentenceKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    flatIdx: number,
    blockId: string,
    sentIdx: number
  ) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = flatSentences[Math.min(flatSentences.length - 1, flatIdx + 1)];
      if (next) {
        sentenceButtonRefs.current.get(next.key)?.focus();
        if (e.shiftKey) {
          extendSentenceSelection(next.blockId, next.sentIdx);
        }
      }
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = flatSentences[Math.max(0, flatIdx - 1)];
      if (prev) {
        sentenceButtonRefs.current.get(prev.key)?.focus();
        if (e.shiftKey) {
          extendSentenceSelection(prev.blockId, prev.sentIdx);
        }
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.shiftKey) {
        extendSentenceSelection(blockId, sentIdx);
      } else if (
        sentenceSelection &&
        selectedSentenceCount === 1 &&
        isSentenceSelected(selectedProseBlocks, sentenceSelection, blockId, sentIdx)
      ) {
        onChangeSentenceSelection(null);
      } else {
        selectSingleSentence(blockId, sentIdx);
      }
    }
  };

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
    const setOrder = setOrderMap.get(block.id);
    const inSet = setOrder !== undefined;
    const skippedByCap = inSet && setOrder > CARD_SET_MAX;
    const showJoinBtn = !isSetMode && !isJunkCard && block.type !== 'list' && block.type !== 'code';
    const showSetCheckbox = isSetMode && !isJunkCard;

    const isProse = block.type !== 'list' && block.type !== 'code';
    const blockSentences =
      isProse && !isSetMode && !isJunkCard ? splitSentences(block.text) : [];
    const enableInlineSentences = blockSentences.length >= 2;

    const handleInlineSentenceKeyDown = (
      e: React.KeyboardEvent<HTMLSpanElement>,
      sentIdx: number
    ) => {
      const targetList = isSelected
        ? flatSentences
        : blockSentences.map((s) => ({
            key: `${block.id}::${s.index}`,
            blockId: block.id,
            sentIdx: s.index,
            text: s.text,
          }));
      const listIdx = targetList.findIndex(
        (item) => item.blockId === block.id && item.sentIdx === sentIdx
      );

      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        const next = targetList[Math.min(targetList.length - 1, listIdx + 1)];
        if (next) {
          inlineSentenceRefs.current.get(next.key)?.focus();
          if (e.shiftKey && isSelected) {
            extendSentenceSelection(next.blockId, next.sentIdx);
          }
        }
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = targetList[Math.max(0, listIdx - 1)];
        if (prev) {
          inlineSentenceRefs.current.get(prev.key)?.focus();
          if (e.shiftKey && isSelected) {
            extendSentenceSelection(prev.blockId, prev.sentIdx);
          }
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (isBatchExporting) return;
        if (!isSelected) {
          onSelectBlock(block);
          selectSingleSentence(block.id, sentIdx);
          return;
        }
        if (e.shiftKey) {
          extendSentenceSelection(block.id, sentIdx);
        } else if (
          sentenceSelection &&
          selectedSentenceCount === 1 &&
          isSentenceSelected(selectedProseBlocks, sentenceSelection, block.id, sentIdx)
        ) {
          onChangeSentenceSelection(null);
        } else {
          selectSingleSentence(block.id, sentIdx);
        }
      }
    };

    const renderInlineSentences = () => {
      let cursor = 0;
      return (
        <>
          {blockSentences.map((s) => {
            const gap = block.text.slice(cursor, s.start);
            cursor = s.end;
            const key = `${block.id}::${s.index}`;
            const sentSelected =
              isSelected &&
              Boolean(sentenceSelection) &&
              isSentenceSelected(selectedProseBlocks, sentenceSelection, block.id, s.index);
            const sentDimmed = isSelected && Boolean(sentenceSelection) && !sentSelected;
            return (
              <React.Fragment key={key}>
                {gap}
                <span
                  ref={(el) => {
                    if (el) inlineSentenceRefs.current.set(key, el);
                    else inlineSentenceRefs.current.delete(key);
                  }}
                  role="button"
                  tabIndex={isBatchExporting ? -1 : 0}
                  data-inline-sentence-key={key}
                  aria-pressed={sentSelected}
                  onPointerDown={(e) =>
                    beginSentencePointerGesture(e, block.id, s.index, isSelected, 'inline')
                  }
                  onPointerEnter={(e) => handleSentencePointerEnter(e, block.id, s.index)}
                  onKeyDown={(e) => handleInlineSentenceKeyDown(e, s.index)}
                  className={`rounded-[2px] px-[1px] -mx-[1px] transition-colors select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 ${
                    sentSelected
                      ? 'bg-[#e9c44a]/40 text-[#1b1a18] shadow-[inset_0_-1.5px_0_#a34a32]'
                      : sentDimmed
                        ? 'text-[#5c574f] hover:bg-[#e9c44a]/22 hover:text-[#1b1a18]'
                        : 'hover:bg-[#e9c44a]/25 hover:text-[#1b1a18]'
                  }`}
                >
                  {s.text}
                </span>
              </React.Fragment>
            );
          })}
          {block.text.slice(cursor)}
        </>
      );
    };

    const headerLabel = (
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className={`inline-flex items-center gap-1 text-[10.5px] uppercase tracking-[0.08em] font-medium ${
            inSet && isSetMode && !skippedByCap
              ? 'text-[#a34a32]'
              : isSelected
                ? 'text-[#a34a32]'
                : 'text-[#635d53]'
          }`}
        >
          {iconForType(block.type)}
          <span>{block.label || block.type}</span>
        </span>
        {skippedByCap && (
          <span className="text-[10px] text-[#8f3822] font-medium">Over cap</span>
        )}
      </div>
    );

    return (
      <div
        key={block.id}
        className={`group relative rounded-md transition-colors border ${
          inSet && isSetMode
            ? skippedByCap
              ? 'bg-[#f4f0e8] border-[#d8cbb6] opacity-70'
              : 'bg-[#f4efe6] border-[#a34a32]/45 shadow-[0_1px_3px_rgba(27,26,24,0.08)]'
            : isSelected
              ? 'bg-[#f4efe6] border-[#1b1a18]/30 shadow-[0_1px_3px_rgba(27,26,24,0.08)]'
              : isJunkCard
                ? 'bg-transparent border-transparent opacity-75 hover:opacity-100 hover:bg-[#f0ece4]'
                : 'bg-transparent border-transparent hover:bg-[#f0ece4]'
        }`}
      >
        {enableInlineSentences ? (
          <div className={`w-full text-left p-3 ${showJoinBtn || showSetCheckbox ? 'pr-10' : 'pr-3'}`}>
            <button
              type="button"
              disabled={isBatchExporting}
              onClick={() => onSelectBlock(block)}
              aria-label={`Select whole ${block.label || block.type} block`}
              className={`w-full text-left rounded-[3px] focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 ${
                isBatchExporting ? 'cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              {headerLabel}
            </button>
            <p
              className={`text-[13px] leading-[1.5] ${
                isSelected ? '' : 'line-clamp-3'
              } ${
                block.type === 'quote' ? 'text-[#1b1a18] italic' : 'text-[#33302b]'
              }`}
              style={
                block.type === 'quote'
                  ? { fontFamily: "'Newsreader', Georgia, serif", fontSize: '14px' }
                  : undefined
              }
            >
              {renderInlineSentences()}
            </p>
          </div>
        ) : (
          <button
            type="button"
            disabled={isBatchExporting}
            onClick={() => {
              if (showSetCheckbox) {
                onToggleSetBlock(block);
              } else {
                onSelectBlock(block);
              }
            }}
            className={`w-full text-left p-3 ${showJoinBtn || showSetCheckbox ? 'pr-10' : 'pr-3'} ${
              isBatchExporting ? 'cursor-not-allowed' : 'cursor-pointer'
            } block rounded-md focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1`}
          >
            {headerLabel}

            {block.type === 'list' && block.items ? (
              <ul className="space-y-1 text-[12.5px] leading-[1.4] text-[#2b2925]">
                {block.items.slice(0, 3).map((item, i) => (
                  <li key={i} className="line-clamp-1">
                    <span className="text-[#635d53] mr-1.5 tabular-nums">
                      {block.ordered ? `${i + 1}.` : '—'}
                    </span>
                    {item}
                  </li>
                ))}
                {block.items.length > 3 && (
                  <li className="text-[11px] text-[#635d53]">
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
                    ? { fontFamily: "'Newsreader', Georgia, serif", fontSize: '14px' }
                    : undefined
                }
              >
                {block.text}
              </p>
            )}
          </button>
        )}

        {showSetCheckbox && (
          <button
            type="button"
            id={`set-toggle-${block.id}`}
            disabled={isBatchExporting}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSetBlock(block);
            }}
            aria-label={inSet ? `Remove passage ${setOrder} from card set` : 'Add passage to card set'}
            aria-pressed={inSet}
            className={`absolute top-2.5 right-2 w-6 h-6 rounded flex items-center justify-center border text-[10.5px] font-medium tabular-nums transition-colors ${
              isBatchExporting ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
            } ${
              inSet && !skippedByCap
                ? 'bg-[#a34a32] border-[#a34a32] text-white'
                : inSet && skippedByCap
                  ? 'bg-[#d8cbb6] border-[#c2b299] text-[#4f483d]'
                  : 'bg-[#f8f6f2] border-[#d2c9b8] text-[#8a8377] hover:border-[#a34a32] hover:text-[#a34a32]'
            }`}
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {inSet ? String(setOrder).padStart(2, '0') : ''}
          </button>
        )}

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
                    ? 'bg-[#f8f6f2] border-[#d2c9b8] text-[#4a453d] hover:border-[#a34a32] hover:text-[#a34a32] cursor-pointer'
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
            style={{ fontFamily: "'Newsreader', Georgia, serif" }}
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

        {/* Calm Card set toggle */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            id="toggle-card-set-mode-btn"
            disabled={isBatchExporting}
            onClick={onToggleSetMode}
            className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium px-2.5 py-1 rounded border transition-colors ${
              isBatchExporting ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
            } ${
              isSetMode
                ? 'bg-[#1b1a18] border-[#1b1a18] text-[#f8f6f2]'
                : 'bg-transparent border-[#d8d0c2] text-[#454038] hover:bg-[#efebe3]'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>{isSetMode ? 'Done selecting' : 'Select card set'}</span>
          </button>
          {orderedSetIds.length > 0 && (
            <button
              type="button"
              id="clear-card-set-btn"
              disabled={isBatchExporting}
              onClick={onClearSet}
              className="text-[11px] text-[#7a7367] hover:text-[#a34a32] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Clear ({orderedSetIds.length})
            </button>
          )}
        </div>

        {(isSetMode || orderedSetIds.length > 0) && (
          <div className="mt-2.5 space-y-2 pt-2 border-t border-[#e7e1d7]">
            <div className="flex items-center justify-between text-[11.5px] text-[#4c473f]">
              <span>
                {orderedSetIds.length === 0
                  ? `Pick up to ${CARD_SET_MAX} passages in order`
                  : `${exportableCount} of ${CARD_SET_MAX} ready for ZIP`}
              </span>
              {orderedSetIds.length > 0 && (
                <span
                  className="text-[10.5px] text-[#8a8377] tabular-nums"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {orderedSetIds.length} picked
                </span>
              )}
            </div>
            {showListFallbackNote && (
              <p className="text-[11px] leading-snug text-[#6a6357]">
                Non-list passages use Editorial Paper
              </p>
            )}
            {isOverCap && (
              <p
                role="status"
                className="text-[11px] leading-snug text-[#8f3822]"
              >
                Max {CARD_SET_MAX} cards per set — only the first {CARD_SET_MAX} in essay order will be exported.
              </p>
            )}
            {orderedSetIds.length > 0 && (
              <button
                type="button"
                id="picker-export-set-btn"
                onClick={onExportCardSet}
                disabled={isBatchExporting}
                className="w-full h-8 px-2.5 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#2f2c27] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {batchExportKind === 'card-set' && batchProgressLabel ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{batchProgressLabel}</span>
                  </>
                ) : (
                  <>
                    {isStudio ? (
                      <Layers className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>Export set ({exportableCount}) (.zip)</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {!isSetMode && selectedBlockIds.length > 1 && (
          <div className="mt-2.5 flex items-center justify-between px-2.5 py-1.5 rounded-md bg-[#f1ede5] border border-[#dad2c4] text-[12px] text-[#3a362f]">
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

        {canPickSentences && (
          <div className="mt-2.5 pt-2 border-t border-[#e7e1d7]">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                id="toggle-sentence-picker-btn"
                aria-expanded={sentencePickerOpen}
                onClick={() => setSentencePickerOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1b1a18] hover:text-[#a34a32] transition-colors cursor-pointer"
              >
                {sentencePickerOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>
                  {selectedSentenceCount > 0
                    ? `${selectedSentenceCount} of ${flatSentences.length} sentences`
                    : `Pick sentences (${flatSentences.length})`}
                </span>
              </button>
              {selectedSentenceCount > 0 && (
                <button
                  type="button"
                  id="clear-sentence-selection-btn"
                  onClick={() => {
                    anchorRef.current = null;
                    onChangeSentenceSelection(null);
                  }}
                  className="text-[12px] text-[#5c574f] hover:text-[#a34a32] cursor-pointer transition-colors"
                >
                  Whole block
                </button>
              )}
            </div>

            {sentencePickerOpen && (
              <div className="mt-2 space-y-1">
                <p className="text-[12px] leading-snug text-[#5c574f]">
                  Click to pick one sentence, Shift-click or drag to extend. Arrow keys move, Enter selects.
                </p>
                <div
                  role="group"
                  aria-label="Sentence selection"
                  className="mt-1.5 max-h-[168px] overflow-y-auto editorial-scroll space-y-1 pr-0.5"
                >
                  {flatSentences.map((sent, flatIdx) => {
                    const selected = isSentenceSelected(
                      selectedProseBlocks,
                      sentenceSelection,
                      sent.blockId,
                      sent.sentIdx
                    );
                    return (
                      <button
                        key={sent.key}
                        ref={(el) => {
                          if (el) sentenceButtonRefs.current.set(sent.key, el);
                          else sentenceButtonRefs.current.delete(sent.key);
                        }}
                        type="button"
                        data-sentence-key={sent.key}
                        aria-pressed={selected}
                        onPointerDown={(e) =>
                          beginSentencePointerGesture(e, sent.blockId, sent.sentIdx, true, 'list')
                        }
                        onPointerEnter={(e) =>
                          handleSentencePointerEnter(e, sent.blockId, sent.sentIdx)
                        }
                        onKeyDown={(e) => handleSentenceKeyDown(e, flatIdx, sent.blockId, sent.sentIdx)}
                        className={`w-full text-left px-2 py-1.5 rounded border text-[12px] leading-[1.45] transition-colors select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 ${
                          selected
                            ? 'bg-[#f4efe6] border-[#a34a32] text-[#1b1a18]'
                            : 'bg-white/70 border-[#dfd9cf] text-[#5c574f] hover:border-[#b8ae9e] hover:text-[#1b1a18]'
                        }`}
                      >
                        <span
                          className="mr-1.5 text-[12px] text-[#635d53] tabular-nums"
                          style={{ fontFamily: "'JetBrains Mono', monospace" }}
                        >
                          {flatIdx + 1}.
                        </span>
                        {sent.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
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
