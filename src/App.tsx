import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Highlighter } from 'lucide-react';
import presetsData from './data/presets.json';
import { SAMPLE_ESSAY, SAMPLE_INITIAL_HIGHLIGHTS } from './data/sampleEssay';
import { BlockPicker } from './components/BlockPicker';
import { CardCanvas } from './components/CardCanvas';
import { PasteModal } from './components/PasteModal';
import { PresetInspector } from './components/PresetInspector';
import { TopBar } from './components/TopBar';
import { exportCardAsPng } from './lib/exportPng';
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

export function App() {
  const [essay, setEssay] = useState<ImportedEssay>(SAMPLE_ESSAY);
  const [selectedBlockId, setSelectedBlockId] = useState<string>(SAMPLE_ESSAY.blocks[0].id);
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
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 760, height: 640 });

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

  const activeBlockIndex = useMemo(() => {
    const idx = essay.blocks.findIndex((b) => b.id === selectedBlockId);
    return idx >= 0 ? idx : 0;
  }, [essay.blocks, selectedBlockId]);

  const activeBlock: EssayBlock = essay.blocks[activeBlockIndex] ?? essay.blocks[0];

  const previewScale = useMemo(() => {
    const spec = RATIO_SPECS[ratio];
    const availW = Math.max(240, stageSize.width - 72);
    const availH = Math.max(220, stageSize.height - 96);
    const scaleX = availW / spec.width;
    const scaleY = availH / spec.height;
    return Math.min(scaleX, scaleY, 0.72);
  }, [ratio, stageSize.height, stageSize.width]);

  const blockHighlightCount = useMemo(() => {
    const prefix = `${activeBlock.id}::`;
    return Object.keys(highlights).filter((k) => k.startsWith(prefix)).length;
  }, [activeBlock.id, highlights]);

  const handleSelectPreset = useCallback((id: PresetId) => {
    setActivePresetId(id);
    const preset = PRESETS.find((p) => p.id === id);
    if (preset) {
      setActiveHighlightColor(preset.defaultHighlightColor);
    }
  }, []);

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
    const prefix = `${activeBlock.id}::`;
    setHighlights((prev) => {
      const next: WordHighlightMap = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(prefix)) next[k] = v;
      }
      return next;
    });
  }, [activeBlock.id]);

  const handleTrySample = useCallback(() => {
    setEssay(SAMPLE_ESSAY);
    setSelectedBlockId(SAMPLE_ESSAY.blocks[0].id);
    setHighlights(SAMPLE_INITIAL_HIGHLIGHTS);
    setCustomPhotoUrl(null);
    setImportError(null);
    setTopMode('import');
  }, []);

  const handleImportUrl = useCallback(async (rawUrl: string) => {
    setIsImporting(true);
    setImportError(null);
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
      // Prefer the first pull quote or strong opening block
      const preferred =
        imported.blocks.find((b) => b.type === 'quote') ?? imported.blocks[0];
      setSelectedBlockId(preferred.id);
      setHighlights({});
      setCustomPhotoUrl(null);
      if (imported.accentColor) {
        setUseSourceAccent(true);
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
  }, []);

  const handleParsedPaste = useCallback((parsed: ImportedEssay) => {
    setEssay(parsed);
    const preferred = parsed.blocks.find((b) => b.type === 'quote') ?? parsed.blocks[0];
    setSelectedBlockId(preferred.id);
    setHighlights({});
    setCustomPhotoUrl(null);
    setImportError(null);
    setTopMode('import');
    if (preferred.type === 'list') {
      setActivePresetId('list-framework');
    }
  }, []);

  const handleStepBlock = useCallback(
    (delta: number) => {
      if (essay.blocks.length <= 1) return;
      const nextIdx = (activeBlockIndex + delta + essay.blocks.length) % essay.blocks.length;
      setSelectedBlockId(essay.blocks[nextIdx].id);
    },
    [activeBlockIndex, essay.blocks]
  );

  const handleExportPng = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportSuccess(false);

    // Give React one commit + paint cycle to mount the unscaled export node
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    try {
      const node = exportRef.current;
      if (!node) throw new Error('Export canvas unavailable.');
      const slug = (essay.title || 'folio-card')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const filename = `${slug || 'folio-card'}-${activePresetId}-${ratio.replace(':', 'x')}-2x.png`;
      await exportCardAsPng({ element: node, ratio, filename });
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 2400);
    } catch (err) {
      setImportError(
        err instanceof Error ? `Export failed: ${err.message}` : 'PNG export failed.'
      );
    } finally {
      setIsExporting(false);
    }
  }, [activePresetId, essay.title, isExporting, ratio]);

  const spec = RATIO_SPECS[ratio];

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#ece8e1] text-[#1b1a18]">
      <TopBar
        activeMode={topMode}
        onModeChange={setTopMode}
        onImportUrl={handleImportUrl}
        onTrySample={handleTrySample}
        isImporting={isImporting}
        isSampleLoaded={essay.sourceType === 'sample'}
      />

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left panel: Essay Block Picker */}
        <BlockPicker
          essay={essay}
          selectedBlockId={activeBlock.id}
          onSelectBlock={(block) => setSelectedBlockId(block.id)}
          importError={importError}
        />

        {/* Center stage: Live Editorial Card Preview */}
        <section
          ref={stageRef}
          className="flex-1 min-w-0 min-h-[360px] studio-stage flex flex-col items-center justify-center relative overflow-hidden px-4 py-6"
        >
          <CardCanvas
            essay={essay}
            block={activeBlock}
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
          <div className="mt-5 flex items-center gap-3 px-3 py-1.5 rounded-full bg-[#f8f6f2]/88 backdrop-blur-sm border border-[#dcd5c9] shadow-[0_2px_8px_rgba(20,17,14,0.06)] text-[11.5px] text-[#5c574f]">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => handleStepBlock(-1)}
                disabled={essay.blocks.length <= 1}
                aria-label="Previous block"
                className="p-1 rounded-full hover:bg-[#ebe5da] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span
                className="px-1.5 tabular-nums text-[#1b1a18]"
                style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px' }}
              >
                {activeBlockIndex + 1}/{essay.blocks.length}
              </span>
              <button
                type="button"
                onClick={() => handleStepBlock(1)}
                disabled={essay.blocks.length <= 1}
                aria-label="Next block"
                className="p-1 rounded-full hover:bg-[#ebe5da] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="h-3 w-px bg-[#d6cfc3]" />

            <span className="inline-flex items-center gap-1.5">
              <Highlighter className="w-3 h-3 text-[#a34a32]" />
              <span>Click words to highlight</span>
            </span>

            <span className="hidden sm:inline h-3 w-px bg-[#d6cfc3]" />

            <span
              className="hidden sm:inline tabular-nums text-[#7a7367]"
              style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px' }}
            >
              {spec.label} · {spec.exportWidth}×{spec.exportHeight}
            </span>
          </div>
        </section>

        {/* Right panel: Preset & Format Inspector */}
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
        />
      </main>

      {/* Paste Writing modal */}
      {topMode === 'paste' && (
        <PasteModal onClose={() => setTopMode('import')} onParsed={handleParsedPaste} />
      )}

      {/* Offscreen unscaled canonical canvas mounted solely during 2x PNG rasterization */}
      {isExporting && (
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
