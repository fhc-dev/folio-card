import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Download, Highlighter, Loader2 } from 'lucide-react';
import presetsData from './data/presets.json';
import { SAMPLE_ESSAY, SAMPLE_INITIAL_HIGHLIGHTS } from './data/sampleEssay';
import { BlockPicker } from './components/BlockPicker';
import { CardCanvas } from './components/CardCanvas';
import { PasteModal } from './components/PasteModal';
import { PresetInspector } from './components/PresetInspector';
import { TopBar } from './components/TopBar';
import { pickDefaultBlock } from './lib/blockScoring';
import {
  copyCardPngToClipboard,
  exportCardAsPng,
  renderCardPngBlob,
  supportsClipboardImageCopy,
} from './lib/exportPng';
import {
  RATIO_SPECS,
  type AspectRatio,
  type CardPreset,
  type EssayBlock,
  type HighlightColorId,
  type ImportedEssay,
  type PresetId,
  type WordHighlightMap,
} from './types/folio';

const PRESETS = presetsData as CardPreset[];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function App() {
  const [essay, setEssay] = useState<ImportedEssay>(SAMPLE_ESSAY);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([SAMPLE_ESSAY.blocks[0].id]);
  const [activePresetId, setActivePresetId] = useState<PresetId>('editorial-paper');
  const [ratio, setRatio] = useState<AspectRatio>('1:1');
  const [highlights, setHighlights] = useState<WordHighlightMap>(SAMPLE_INITIAL_HIGHLIGHTS);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColorId>('ochre');
  const [customPhotoUrl, setCustomPhotoUrl] = useState<string | null>(null);

  const [showTitle, setShowTitle] = useState(true);
  const [showAuthor, setShowAuthor] = useState(true);
  const [showDate, setShowDate] = useState(true);
  const [useSourceAccent, setUseSourceAccent] = useState(false);

  const [topMode, setTopMode] = useState<'import' | 'paste'>('import');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [lastExportLabel, setLastExportLabel] = useState<string | null>(null);
  const [canCopyImage, setCanCopyImage] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 760, height: 640 });

  useEffect(() => {
    setCanCopyImage(supportsClipboardImageCopy());
  }, []);

  // Measure the studio drafting-table stage to compute the cleanest fit scale
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      setStageSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === activePresetId) ?? PRESETS[0],
    [activePresetId]
  );

  const cleanBlocks = useMemo(() => {
    const filtered = essay.blocks.filter((b) => !b.junk);
    return filtered.length > 0 ? filtered : essay.blocks;
  }, [essay.blocks]);

  const selectedBlocks = useMemo(() => {
    const resolved = selectedBlockIds
      .map((id) => essay.blocks.find((b) => b.id === id))
      .filter((b): b is EssayBlock => Boolean(b));
    return resolved.length > 0 ? resolved : [cleanBlocks[0]];
  }, [cleanBlocks, essay.blocks, selectedBlockIds]);

  const activeBlock: EssayBlock = selectedBlocks[0];
  const isListSelected = selectedBlocks.length === 1 && activeBlock.type === 'list';
  const activeBlockIndex = useMemo(() => {
    const idx = cleanBlocks.findIndex((b) => b.id === activeBlock.id);
    return idx >= 0 ? idx : 0;
  }, [cleanBlocks, activeBlock.id]);

  // Automatically fall back to Editorial Paper if a non-list block is active while List/Framework is selected
  useEffect(() => {
    if (activePresetId === 'list-framework' && !isListSelected) {
      setActivePresetId('editorial-paper');
      setExportError(null);
    }
  }, [activePresetId, isListSelected]);

  const previewScale = useMemo(() => {
    const spec = RATIO_SPECS[ratio];
    const isMobile = stageSize.width < 640;
    const availW = Math.max(220, stageSize.width - (isMobile ? 28 : 72));
    const availH = isMobile
      ? Math.max(240, Math.min(460, window.innerHeight * 0.56))
      : Math.max(220, stageSize.height - 96);
    const scaleX = availW / spec.width;
    const scaleY = availH / spec.height;
    return Math.min(scaleX, scaleY, 0.72);
  }, [ratio, stageSize.height, stageSize.width]);

  const blockHighlightCount = useMemo(() => {
    const prefixes = selectedBlocks.map((b) => `${b.id}::`);
    return Object.keys(highlights).filter((k) => prefixes.some((p) => k.startsWith(p))).length;
  }, [selectedBlocks, highlights]);

  const handleSelectPreset = useCallback(
    (id: PresetId) => {
      if (id === 'list-framework' && !isListSelected) {
        return;
      }
      setActivePresetId(id);
      setExportError(null);
      const preset = PRESETS.find((p) => p.id === id);
      if (preset) {
        setActiveHighlightColor(preset.defaultHighlightColor);
      }
    },
    [isListSelected]
  );

  const handleUpdatePasteMeta = useCallback(
    (patch: { title?: string; author?: string; authorHandle?: string; publication?: string }) => {
      setEssay((prev) => ({
        ...prev,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.author !== undefined ? { author: patch.author } : {}),
        ...(patch.authorHandle !== undefined
          ? { authorHandle: patch.authorHandle || undefined }
          : {}),
        ...(patch.publication !== undefined ? { publication: patch.publication } : {}),
      }));
    },
    []
  );

  const handleSelectSingleBlock = useCallback((block: EssayBlock) => {
    setSelectedBlockIds([block.id]);
  }, []);

  const handleToggleJoinBlock = useCallback(
    (block: EssayBlock) => {
      if (block.type === 'list' || block.type === 'code') return;
      setSelectedBlockIds((prev) => {
        if (prev.includes(block.id)) {
          if (prev.length <= 1) return prev;
          return prev.filter((id) => id !== block.id);
        }
        if (prev.length >= 3) return prev;
        const combined = [...prev, block.id];
        // Sort in essay reading order
        combined.sort(
          (a, b) =>
            essay.blocks.findIndex((item) => item.id === a) -
            essay.blocks.findIndex((item) => item.id === b)
        );
        return combined;
      });
    },
    [essay.blocks]
  );

  const handleClearJoin = useCallback(() => {
    setSelectedBlockIds((prev) => (prev.length > 0 ? [prev[0]] : [cleanBlocks[0].id]));
  }, [cleanBlocks]);

  const handleToggleWord = useCallback(
    (wordKey: string) => {
      setHighlights((prev) => {
        const next = { ...prev };
        if (next[wordKey] === activeHighlightColor) {
          delete next[wordKey];
        } else {
          next[wordKey] = activeHighlightColor;
        }
        return next;
      });
    },
    [activeHighlightColor]
  );

  const handleClearBlockHighlights = useCallback(() => {
    const prefixes = selectedBlocks.map((b) => `${b.id}::`);
    setHighlights((prev) => {
      const next: WordHighlightMap = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!prefixes.some((p) => k.startsWith(p))) next[k] = v;
      }
      return next;
    });
  }, [selectedBlocks]);

  const handleTrySample = useCallback(() => {
    setEssay(SAMPLE_ESSAY);
    setSelectedBlockIds([SAMPLE_ESSAY.blocks[0].id]);
    setHighlights(SAMPLE_INITIAL_HIGHLIGHTS);
    setCustomPhotoUrl(null);
    setImportError(null);
    setExportError(null);
    setTopMode('import');
  }, []);

  const handleImportUrl = useCallback(async (rawUrl: string) => {
    setIsImporting(true);
    setImportError(null);
    setExportError(null);
    try {
      const res = await fetch(`/api/import?url=${encodeURIComponent(rawUrl)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not import that URL.');
      }
      const imported = data as ImportedEssay;
      if (!imported.blocks || imported.blocks.length === 0) {
        throw new Error('No readable paragraphs, quotes, or lists were found on that page.');
      }
      setEssay(imported);
      const best = pickDefaultBlock(imported.blocks) ?? imported.blocks[0];
      setSelectedBlockIds([best.id]);
      setHighlights({});
      setCustomPhotoUrl(null);
      if (imported.accentColor) {
        setUseSourceAccent(true);
      }
      if (best.type !== 'list' && activePresetId === 'list-framework') {
        setActivePresetId('editorial-paper');
      }
      setTopMode('import');
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Import failed. Try pasting the passage directly with Paste Text.'
      );
    } finally {
      setIsImporting(false);
    }
  }, [activePresetId]);

  const initialUrlHandledRef = useRef(false);
  useEffect(() => {
    if (initialUrlHandledRef.current) return;
    const urlParam = new URLSearchParams(window.location.search).get('url')?.trim();
    if (!urlParam) return;
    initialUrlHandledRef.current = true;
    void handleImportUrl(urlParam);
  }, [handleImportUrl]);

  const handleParsedPaste = useCallback((parsed: ImportedEssay) => {
    setEssay(parsed);
    const best = pickDefaultBlock(parsed.blocks) ?? parsed.blocks[0];
    setSelectedBlockIds([best.id]);
    setHighlights({});
    setCustomPhotoUrl(null);
    setImportError(null);
    setExportError(null);
    setTopMode('import');
    if (best.type === 'list') {
      setActivePresetId('list-framework');
    } else if (activePresetId === 'list-framework') {
      setActivePresetId('editorial-paper');
    }
  }, [activePresetId]);

  const handleStepBlock = useCallback(
    (delta: number) => {
      if (cleanBlocks.length <= 1) return;
      const nextIdx = (activeBlockIndex + delta + cleanBlocks.length) % cleanBlocks.length;
      setSelectedBlockIds([cleanBlocks[nextIdx].id]);
    },
    [activeBlockIndex, cleanBlocks]
  );

  const exportActive = isExporting || isCopying;

  const waitForExportNode = async (): Promise<HTMLElement> => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    const node = exportRef.current;
    if (!node) throw new Error('Export canvas unavailable.');
    return node;
  };

  const handleExportPng = useCallback(async () => {
    if (exportActive) return;
    setIsExporting(true);
    setExportSuccess(false);
    setExportError(null);

    try {
      const node = await waitForExportNode();
      const slug = (essay.title || 'folio-card')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const filename = `${slug || 'folio-card'}-${activePresetId}-${ratio.replace(':', 'x')}-2x.png`;
      const rendered = await exportCardAsPng({
        element: node,
        ratio,
        presetId: activePresetId,
        filename,
      });
      setLastExportLabel(`${rendered.width}×${rendered.height} · ${formatBytes(rendered.bytes)} · ${rendered.colors}c`);
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 2600);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setIsExporting(false);
    }
  }, [activePresetId, essay.title, exportActive, ratio]);

  const handleCopyImage = useCallback(async () => {
    if (exportActive || !canCopyImage) return;
    setIsCopying(true);
    setCopySuccess(false);
    setExportError(null);

    try {
      const node = await waitForExportNode();
      const rendered = await renderCardPngBlob({
        element: node,
        ratio,
        presetId: activePresetId,
      });
      await copyCardPngToClipboard(rendered);
      setLastExportLabel(`${rendered.width}×${rendered.height} · ${formatBytes(rendered.bytes)} · ${rendered.colors}c`);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2400);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not copy image to clipboard.');
    } finally {
      setIsCopying(false);
    }
  }, [activePresetId, canCopyImage, exportActive, ratio]);

  const spec = RATIO_SPECS[ratio];

  return (
    <div className="min-h-screen lg:h-screen w-full max-w-full flex flex-col lg:overflow-hidden overflow-x-hidden bg-[#ece8e1] text-[#1b1a18]">
      <TopBar
        activeMode={topMode}
        onModeChange={setTopMode}
        onImportUrl={handleImportUrl}
        onTrySample={handleTrySample}
        isImporting={isImporting}
        isSampleLoaded={essay.sourceType === 'sample'}
      />

      {exportError && (
        <div
          role="alert"
          className="bg-[#fbf0ec] border-b border-[#e7c6bc] text-[#8f3822] px-4 py-2 text-[12.5px] flex items-center justify-between gap-3 shrink-0"
        >
          <span>{exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            className="text-[11.5px] font-medium underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden w-full min-w-0 pb-[68px] lg:pb-0">
        {/* Desktop left / Mobile order 3: Essay Block Picker */}
        <BlockPicker
          essay={essay}
          selectedBlockIds={selectedBlockIds}
          onSelectBlock={handleSelectSingleBlock}
          onToggleJoinBlock={handleToggleJoinBlock}
          onClearJoin={handleClearJoin}
          importError={importError}
        />

        {/* Desktop center / Mobile order 1: Live Editorial Card Preview */}
        <section
          ref={stageRef}
          className="order-1 lg:order-2 flex-1 min-w-0 studio-stage flex flex-col items-center justify-center relative overflow-hidden px-3 sm:px-4 py-5 lg:py-6"
        >
          <CardCanvas
            essay={essay}
            block={activeBlock}
            joinedBlocks={selectedBlocks}
            preset={activePreset}
            ratio={ratio}
            highlights={highlights}
            customPhotoUrl={customPhotoUrl}
            showTitle={showTitle}
            showAuthor={showAuthor}
            showDate={showDate}
            useSourceAccent={useSourceAccent}
            onToggleWord={handleToggleWord}
            scale={previewScale}
          />

          {/* Calm floating studio footer strip */}
          <div className="mt-4 lg:mt-5 flex items-center gap-2.5 sm:gap-3 px-3 py-1.5 rounded-full bg-[#f8f6f2]/88 backdrop-blur-sm border border-[#dcd5c9] shadow-[0_2px_8px_rgba(20,17,14,0.06)] text-[11.5px] text-[#5c574f] max-w-full">
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => handleStepBlock(-1)}
                disabled={cleanBlocks.length <= 1}
                aria-label="Previous block"
                className="p-1 rounded-full hover:bg-[#ebe5da] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span
                className="px-1.5 tabular-nums text-[#1b1a18]"
                style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px' }}
              >
                {selectedBlocks.length > 1
                  ? `${selectedBlocks.length} joined`
                  : `${activeBlockIndex + 1}/${cleanBlocks.length}`}
              </span>
              <button
                type="button"
                onClick={() => handleStepBlock(1)}
                disabled={cleanBlocks.length <= 1}
                aria-label="Next block"
                className="p-1 rounded-full hover:bg-[#ebe5da] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="h-3 w-px bg-[#d6cfc3] shrink-0" />

            <span className="inline-flex items-center gap-1.5 truncate">
              <Highlighter className="w-3 h-3 text-[#a34a32] shrink-0" />
              <span className="truncate">Click words to highlight</span>
            </span>

            <span className="hidden sm:inline h-3 w-px bg-[#d6cfc3] shrink-0" />

            <span
              className="hidden sm:inline tabular-nums text-[#7a7367] shrink-0"
              style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px' }}
            >
              {spec.label} · {spec.exportWidth}×{spec.exportHeight}
            </span>
          </div>
        </section>

        {/* Desktop right / Mobile order 2: Preset & Format Inspector */}
        <PresetInspector
          presets={PRESETS}
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          ratio={ratio}
          onSelectRatio={setRatio}
          activeHighlightColor={activeHighlightColor}
          onSelectHighlightColor={setActiveHighlightColor}
          highlightCount={blockHighlightCount}
          onClearHighlights={handleClearBlockHighlights}
          showTitle={showTitle}
          onToggleShowTitle={() => setShowTitle((v) => !v)}
          showAuthor={showAuthor}
          onToggleShowAuthor={() => setShowAuthor((v) => !v)}
          showDate={showDate}
          onToggleShowDate={() => setShowDate((v) => !v)}
          useSourceAccent={useSourceAccent}
          onToggleSourceAccent={() => setUseSourceAccent((v) => !v)}
          hasSourceAccent={Boolean(essay.accentColor)}
          customPhotoUrl={customPhotoUrl}
          onUploadPhoto={setCustomPhotoUrl}
          onResetPhoto={() => setCustomPhotoUrl(null)}
          isExporting={isExporting}
          exportSuccess={exportSuccess}
          onExportPng={handleExportPng}
          canCopyImage={canCopyImage}
          isCopying={isCopying}
          copySuccess={copySuccess}
          onCopyImage={handleCopyImage}
          isListSelected={isListSelected}
          isPasteMode={essay.sourceType === 'paste'}
          pasteTitle={essay.title}
          pasteAuthor={essay.author}
          pasteHandle={essay.authorHandle ?? ''}
          pastePublication={essay.publication ?? ''}
          onUpdatePasteMeta={handleUpdatePasteMeta}
          lastExportLabel={lastExportLabel}
        />
      </main>

      {/* Fixed mobile bottom export bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#f8f6f2]/95 backdrop-blur-sm border-t border-[#dfd9cf] px-3 py-2.5 flex items-center gap-2 w-full shadow-[0_-4px_16px_rgba(20,17,14,0.06)]">
        {canCopyImage && (
          <button
            type="button"
            onClick={handleCopyImage}
            disabled={exportActive}
            className="h-10 px-3 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
          >
            {isCopying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : copySuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#2c6e49]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={handleExportPng}
          disabled={exportActive}
          className="flex-1 h-10 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Rendering 2x PNG…</span>
            </>
          ) : exportSuccess ? (
            <>
              <Check className="w-4 h-4 text-[#e9c44a]" />
              <span>Saved PNG</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Export PNG ({spec.exportWidth}px)</span>
            </>
          )}
        </button>
      </div>

      {/* Paste Writing modal */}
      {topMode === 'paste' && (
        <PasteModal onClose={() => setTopMode('import')} onParsed={handleParsedPaste} />
      )}

      {/* Offscreen unscaled canonical canvas mounted solely during 2x PNG rasterization */}
      {exportActive && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-99999px',
            top: 0,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          <CardCanvas
            ref={exportRef}
            essay={essay}
            block={activeBlock}
            joinedBlocks={selectedBlocks}
            preset={activePreset}
            ratio={ratio}
            highlights={highlights}
            customPhotoUrl={customPhotoUrl}
            showTitle={showTitle}
            showAuthor={showAuthor}
            showDate={showDate}
            useSourceAccent={useSourceAccent}
            onToggleWord={() => {}}
            exportMode={true}
          />
        </div>
      )}
    </div>
  );
}

export default App;
