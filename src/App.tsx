import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Check, ChevronLeft, ChevronRight, Copy, Download, Highlighter, Loader2, Lock, Share2 } from 'lucide-react';
import presetsData from './data/presets.json';
import { SAMPLE_ESSAY, SAMPLE_INITIAL_HIGHLIGHTS } from './data/sampleEssay';
import { BlockPicker } from './components/BlockPicker';
import { CardCanvas } from './components/CardCanvas';
import { PasteModal } from './components/PasteModal';
import { PresetInspector } from './components/PresetInspector';
import { TopBar } from './components/TopBar';
import { UnlockDialog } from './components/UnlockDialog';
import { resolveAttribution } from './lib/attribution';
import {
  ALL_EXPORT_RATIOS,
  CARD_SET_MAX,
  buildSetEntryFilename,
  buildSingleFilename,
  createZipBlob,
  downloadBlob,
  slugifyEssayTitle,
} from './lib/batchExport';
import { pickDefaultBlock } from './lib/blockScoring';
import {
  clearStudioPreview,
  getCheckoutMode,
  loadStudioPreview,
  saveStudioPreview,
} from './lib/checkoutMode';
import { canExportPreset } from './lib/entitlements';
import {
  copyCardPngToClipboard,
  exportCardAsPng,
  renderCardPngBlob,
  supportsClipboardImageCopy,
} from './lib/exportPng';
import { buildPostText, type PostSelectionInput } from './lib/postText';
import {
  applySentenceSelectionToBlocks,
  type SentenceSelection,
} from './lib/sentences';
import {
  LICENSE_PUBLIC_KEY_JWK,
  clearStoredLicenseKey,
  isDevStudioOverrideEnabled,
  loadStoredLicenseKey,
  normalizeLicenseKey,
  saveStoredLicenseKey,
  verifyLicenseKey,
} from './lib/license';
import {
  DEFAULT_BRAND_KIT,
  applyBrandKit,
  loadBrandKit,
  loadPreferences,
  normalizeHexColor,
  resolveEffectivePresetId,
  saveBrandKit,
  savePreferences,
  type BrandKit,
} from './lib/studioStorage';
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
const EDITORIAL_PAPER_PRESET = PRESETS.find((p) => p.id === 'editorial-paper') ?? PRESETS[0];

interface BatchRenderJob {
  key: string;
  block: EssayBlock;
  joinedBlocks: EssayBlock[];
  preset: CardPreset;
  ratio: AspectRatio;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function App() {
  const checkoutMode = useMemo(() => getCheckoutMode(), []);
  const initialDevStudio = useMemo(() => isDevStudioOverrideEnabled(), []);
  const initialPreviewStudio = useMemo(
    () => checkoutMode === 'demo' && loadStudioPreview(),
    [checkoutMode]
  );
  const [isPreviewMode, setIsPreviewMode] = useState(initialPreviewStudio);
  const [isStudio, setIsStudio] = useState(initialDevStudio || initialPreviewStudio);
  const hasRealLicenseRef = useRef(initialDevStudio);
  const studioHydratedRef = useRef(initialDevStudio);
  const [unlockDialogOpen, setUnlockDialogOpen] = useState(false);

  const initialPrefs = useMemo(
    () => (initialDevStudio ? loadPreferences() : {}),
    [initialDevStudio]
  );
  const [essay, setEssay] = useState<ImportedEssay>(SAMPLE_ESSAY);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([SAMPLE_ESSAY.blocks[0].id]);
  const [sentenceSelection, setSentenceSelection] = useState<SentenceSelection | null>(null);
  const [textOverflow, setTextOverflow] = useState(false);
  const [setBlockIds, setSetBlockIds] = useState<string[]>([]);
  const [isSetMode, setIsSetMode] = useState(false);
  const presetBeforeSetRef = useRef<PresetId | null>(null);
  const overrideBeforeSetRef = useRef<PresetId | null>(null);
  const highlightBeforeSetRef = useRef<HighlightColorId | null>(null);
  const [preferredPresetId, setPreferredPresetId] = useState<PresetId>(
    initialPrefs.presetId ?? 'editorial-paper'
  );
  const [displayPresetOverride, setDisplayPresetOverride] = useState<PresetId | null>(null);
  const [ratio, setRatio] = useState<AspectRatio>(initialPrefs.ratio ?? '1:1');
  const [highlights, setHighlights] = useState<WordHighlightMap>(SAMPLE_INITIAL_HIGHLIGHTS);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColorId>(
    initialPrefs.activeHighlightColor ?? 'ochre'
  );
  const [customPhotoUrl, setCustomPhotoUrl] = useState<string | null>(null);

  const [showTitle, setShowTitle] = useState(initialPrefs.showTitle ?? true);
  const [showAuthor, setShowAuthor] = useState(initialPrefs.showAuthor ?? true);
  const [showDate, setShowDate] = useState(initialPrefs.showDate ?? true);
  const [useSourceAccent, setUseSourceAccent] = useState(initialPrefs.useSourceAccent ?? false);
  const [brandKit, setBrandKit] = useState<BrandKit>(() =>
    initialDevStudio ? loadBrandKit() : { ...DEFAULT_BRAND_KIT }
  );

  const [topMode, setTopMode] = useState<'import' | 'paste'>('import');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [lastExportLabel, setLastExportLabel] = useState<string | null>(null);
  const [canCopyImage, setCanCopyImage] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  const [batchJob, setBatchJob] = useState<BatchRenderJob | null>(null);
  const [batchProgressLabel, setBatchProgressLabel] = useState<string | null>(null);
  const [batchExportKind, setBatchExportKind] = useState<'all-sizes' | 'card-set' | null>(null);
  const batchReadyResolverRef = useRef<(() => void) | null>(null);
  const batchExportRef = useRef<HTMLDivElement | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 760, height: 640 });

  const hydrateStudioFromStorage = useCallback(() => {
    const savedBrand = loadBrandKit();
    const savedPrefs = loadPreferences();
    setBrandKit(savedBrand);
    if (savedPrefs.presetId) setPreferredPresetId(savedPrefs.presetId);
    if (savedPrefs.ratio) setRatio(savedPrefs.ratio);
    if (savedPrefs.showTitle !== undefined) setShowTitle(savedPrefs.showTitle);
    if (savedPrefs.showAuthor !== undefined) setShowAuthor(savedPrefs.showAuthor);
    if (savedPrefs.showDate !== undefined) setShowDate(savedPrefs.showDate);
    if (savedPrefs.useSourceAccent !== undefined) setUseSourceAccent(savedPrefs.useSourceAccent);
    if (savedPrefs.activeHighlightColor) setActiveHighlightColor(savedPrefs.activeHighlightColor);
    studioHydratedRef.current = true;
  }, []);

  useEffect(() => {
    setCanCopyImage(supportsClipboardImageCopy());
    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        typeof File !== 'undefined'
      ) {
        const probe = new File([new Uint8Array([0])], 'folio-card.png', { type: 'image/png' });
        setCanShareFiles(navigator.canShare({ files: [probe] }));
      }
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  useEffect(() => {
    if (initialDevStudio) return;
    let cancelled = false;
    const storedKey = loadStoredLicenseKey();
    if (!storedKey) return;
    void verifyLicenseKey(storedKey, LICENSE_PUBLIC_KEY_JWK).then((result) => {
      if (cancelled) return;
      if (result.valid) {
        hasRealLicenseRef.current = true;
        clearStudioPreview();
        setIsPreviewMode(false);
        hydrateStudioFromStorage();
        setIsStudio(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hydrateStudioFromStorage, initialDevStudio]);

  useEffect(() => {
    if (!isStudio || !studioHydratedRef.current) return;
    saveBrandKit(brandKit);
  }, [brandKit, isStudio]);

  useEffect(() => {
    if (!isStudio || !studioHydratedRef.current) return;
    // While card-set mode is open, preset and highlight changes are temporary.
    // Keep persisting the values captured before set mode so reloading mid-set-mode
    // never overwrites the writer's earlier choice.
    const presetToPersist =
      isSetMode && presetBeforeSetRef.current ? presetBeforeSetRef.current : preferredPresetId;
    const highlightToPersist =
      isSetMode && highlightBeforeSetRef.current
        ? highlightBeforeSetRef.current
        : activeHighlightColor;
    savePreferences({
      presetId: presetToPersist,
      ratio,
      showTitle,
      showAuthor,
      showDate,
      useSourceAccent,
      activeHighlightColor: highlightToPersist,
    });
  }, [
    activeHighlightColor,
    isSetMode,
    isStudio,
    preferredPresetId,
    ratio,
    showAuthor,
    showDate,
    showTitle,
    useSourceAccent,
  ]);

  useEffect(() => {
    if (!batchJob) return;
    let cancelled = false;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!cancelled && batchReadyResolverRef.current) {
          const resolve = batchReadyResolverRef.current;
          batchReadyResolverRef.current = null;
          resolve();
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [batchJob?.key]);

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

  const cleanBlocks = useMemo(() => {
    const filtered = essay.blocks.filter((b) => !b.junk);
    return filtered.length > 0 ? filtered : essay.blocks;
  }, [essay.blocks]);

  const orderedSetBlocks = useMemo(() => {
    const setIds = new Set(setBlockIds);
    return cleanBlocks.filter((b) => setIds.has(b.id));
  }, [cleanBlocks, setBlockIds]);
  const cardSetOverCap = orderedSetBlocks.length > CARD_SET_MAX;

  const selectedBlocks = useMemo(() => {
    const resolved = selectedBlockIds
      .map((id) => essay.blocks.find((b) => b.id === id))
      .filter((b): b is EssayBlock => Boolean(b));
    return resolved.length > 0 ? resolved : [cleanBlocks[0]];
  }, [cleanBlocks, essay.blocks, selectedBlockIds]);

  const activeBlock: EssayBlock = selectedBlocks[0];
  const effectiveBlocks = useMemo(
    () => applySentenceSelectionToBlocks(selectedBlocks, sentenceSelection),
    [selectedBlocks, sentenceSelection]
  );
  const effectiveActiveBlock: EssayBlock = effectiveBlocks[0] ?? activeBlock;
  const isListSelected = selectedBlocks.length === 1 && activeBlock.type === 'list';
  const activeBlockIndex = useMemo(() => {
    const idx = cleanBlocks.findIndex((b) => b.id === activeBlock.id);
    return idx >= 0 ? idx : 0;
  }, [cleanBlocks, activeBlock.id]);

  // Automatically display Editorial Paper when List/Framework is active but a non-list block is selected,
  // without overwriting the writer's saved preset preference.
  const activePresetId = useMemo(
    () => resolveEffectivePresetId(preferredPresetId, isListSelected, displayPresetOverride),
    [displayPresetOverride, isListSelected, preferredPresetId]
  );

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === activePresetId) ?? PRESETS[0],
    [activePresetId]
  );

  // Non-mutating copy used solely for rendering & exporting cards when Brand kit is enabled.
  // Photo preset ignores brand accent completely so cover/default palette stays untouched.
  const applyBrandAccent = activePresetId !== 'photo-palette';
  const brandEssay = useMemo(
    () => (isStudio ? applyBrandKit(essay, brandKit, { applyAccent: applyBrandAccent }) : essay),
    [applyBrandAccent, brandKit, essay, isStudio]
  );
  const attribution = useMemo(() => resolveAttribution(brandEssay), [brandEssay]);
  const postSelection = useMemo<PostSelectionInput>(() => {
    if (effectiveBlocks.length === 1 && effectiveBlocks[0].type === 'list') {
      const b = effectiveBlocks[0];
      return {
        text: b.text,
        blockType: 'list',
        items: b.items,
        ordered: b.ordered,
      };
    }
    return {
      text: effectiveBlocks.map((b) => b.text.trim()).filter(Boolean).join('\n\n'),
      blockType: effectiveBlocks[0]?.type,
    };
  }, [effectiveBlocks]);
  const validBrandAccent =
    isStudio && brandKit.enabled ? normalizeHexColor(brandKit.accentColor) : null;
  const effectiveUseSourceAccent = Boolean(validBrandAccent && applyBrandAccent) || useSourceAccent;
  const presetLocked = !canExportPreset(activePresetId, isStudio);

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
      setDisplayPresetOverride(null);
      setPreferredPresetId(id);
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
    setSentenceSelection(null);
  }, []);

  const handleToggleJoinBlock = useCallback(
    (block: EssayBlock) => {
      if (block.type === 'list' || block.type === 'code') return;
      setSelectedBlockIds((prev) => {
        if (prev.includes(block.id)) {
          if (prev.length <= 1) return prev;
          const next = prev.filter((id) => id !== block.id);
          setSentenceSelection((curr) =>
            curr && (curr.startBlockId === block.id || curr.endBlockId === block.id) ? null : curr
          );
          return next;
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
    setSentenceSelection(null);
  }, [cleanBlocks]);

  const exportActive = isExporting || isCopying || isSharing;
  const isBatchExporting = Boolean(batchProgressLabel);
  const anyExportBusy = exportActive || isBatchExporting;

  const handleToggleWord = useCallback(
    (wordKey: string) => {
      if (anyExportBusy) return;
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
    [activeHighlightColor, anyExportBusy]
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

  const handleUpdateBrandKit = useCallback(
    (patch: Partial<BrandKit>) => {
      if (!isStudio) return;
      setBrandKit((prev) => ({ ...prev, ...patch }));
    },
    [isStudio]
  );

  const handleOpenUnlock = useCallback(() => {
    setUnlockDialogOpen(true);
  }, []);

  const handleUnlockLicense = useCallback(
    async (rawKey: string) => {
      if (!rawKey.trim()) {
        return { ok: false as const, message: 'Paste your license key first.' };
      }
      const normalized = normalizeLicenseKey(rawKey);
      const result = await verifyLicenseKey(normalized, LICENSE_PUBLIC_KEY_JWK);
      if (!result.valid) {
        return {
          ok: false as const,
          message:
            result.reason === 'unavailable' ? 'Licenses open soon.' : "That key isn't valid.",
        };
      }
      saveStoredLicenseKey(normalized);
      hasRealLicenseRef.current = true;
      clearStudioPreview();
      setIsPreviewMode(false);
      hydrateStudioFromStorage();
      setIsStudio(true);
      return { ok: true as const };
    },
    [hydrateStudioFromStorage]
  );

  const handleRemoveLicense = useCallback(() => {
    clearStoredLicenseKey();
    clearStudioPreview();
    hasRealLicenseRef.current = false;
    studioHydratedRef.current = false;
    setIsPreviewMode(false);
    setIsStudio(false);
    setBrandKit({ ...DEFAULT_BRAND_KIT });
  }, []);

  const handleEnableStudioPreview = useCallback(() => {
    if (checkoutMode !== 'demo') return;
    saveStudioPreview(true);
    setIsPreviewMode(true);
    setIsStudio(true);
  }, [checkoutMode]);

  const handleExitStudioPreview = useCallback(() => {
    clearStudioPreview();
    setIsPreviewMode(false);
    if (!hasRealLicenseRef.current) {
      studioHydratedRef.current = false;
      setIsStudio(false);
      setBrandKit({ ...DEFAULT_BRAND_KIT });
    }
  }, []);

  const handleToggleSetMode = useCallback(() => {
    if (!isSetMode) {
      presetBeforeSetRef.current = preferredPresetId;
      overrideBeforeSetRef.current = displayPresetOverride;
      highlightBeforeSetRef.current = activeHighlightColor;
      setIsSetMode(true);
      return;
    }
    const savedPreset = presetBeforeSetRef.current;
    const savedOverride = overrideBeforeSetRef.current;
    const savedHighlight = highlightBeforeSetRef.current;
    presetBeforeSetRef.current = null;
    overrideBeforeSetRef.current = null;
    highlightBeforeSetRef.current = null;
    if (savedPreset && (savedPreset !== preferredPresetId || savedOverride !== displayPresetOverride)) {
      setPreferredPresetId(savedPreset);
      setDisplayPresetOverride(savedOverride);
      if (savedHighlight) {
        setActiveHighlightColor(savedHighlight);
      }
    }
    setIsSetMode(false);
  }, [activeHighlightColor, displayPresetOverride, isSetMode, preferredPresetId]);

  const handleToggleSetBlock = useCallback((block: EssayBlock) => {
    // Do not change selectedBlockIds or activePresetId just because a passage is checked for a set
    setSetBlockIds((prev) =>
      prev.includes(block.id) ? prev.filter((id) => id !== block.id) : [...prev, block.id]
    );
  }, []);

  const handleClearSet = useCallback(() => {
    setSetBlockIds([]);
  }, []);

  const handleTrySample = useCallback(() => {
    setEssay(SAMPLE_ESSAY);
    setSelectedBlockIds([SAMPLE_ESSAY.blocks[0].id]);
    setSentenceSelection(null);
    setSetBlockIds([]);
    setIsSetMode(false);
    presetBeforeSetRef.current = null;
    overrideBeforeSetRef.current = null;
    highlightBeforeSetRef.current = null;
    setDisplayPresetOverride(null);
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
      setSentenceSelection(null);
      setSetBlockIds([]);
      setIsSetMode(false);
      presetBeforeSetRef.current = null;
      overrideBeforeSetRef.current = null;
      highlightBeforeSetRef.current = null;
      setDisplayPresetOverride(null);
      setHighlights({});
      setCustomPhotoUrl(null);
      if (imported.accentColor) {
        setUseSourceAccent(true);
      }
      setTopMode('import');
    } catch (err) {
      const rawMessage =
        err instanceof Error
          ? err.message
          : 'Import failed. Try pasting the passage directly with Paste Text.';
      const friendlyMessage = /^invalid url/i.test(rawMessage.trim())
        ? 'Please enter a valid article URL (for example, https://...).'
        : rawMessage;
      setImportError(friendlyMessage);
    } finally {
      setIsImporting(false);
    }
  }, []);

  const initialUnlockHandledRef = useRef(false);
  useEffect(() => {
    if (initialUnlockHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('unlock') !== '1') return;
    initialUnlockHandledRef.current = true;
    setUnlockDialogOpen(true);
    params.delete('unlock');
    const remaining = params.toString();
    const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  }, []);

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
    setSentenceSelection(null);
    setSetBlockIds([]);
    setIsSetMode(false);
    presetBeforeSetRef.current = null;
    overrideBeforeSetRef.current = null;
    highlightBeforeSetRef.current = null;
    setDisplayPresetOverride(best.type === 'list' ? 'list-framework' : null);
    setHighlights({});
    setCustomPhotoUrl(null);
    setImportError(null);
    setExportError(null);
    setTopMode('import');
  }, []);

  const handleStepBlock = useCallback(
    (delta: number) => {
      if (cleanBlocks.length <= 1) return;
      const nextIdx = (activeBlockIndex + delta + cleanBlocks.length) % cleanBlocks.length;
      setSelectedBlockIds([cleanBlocks[nextIdx].id]);
      setSentenceSelection(null);
    },
    [activeBlockIndex, cleanBlocks]
  );

  const waitForExportNode = async (): Promise<HTMLElement> => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    const node = exportRef.current;
    if (!node) throw new Error('Export canvas unavailable.');
    return node;
  };

  const renderBatchJob = useCallback(
    async (job: BatchRenderJob, options?: { skipIfOverflowing?: boolean }) => {
      const ready = new Promise<void>((resolve) => {
        batchReadyResolverRef.current = resolve;
      });
      setBatchJob(job);
      await ready;
      const node = batchExportRef.current;
      if (!node) throw new Error('Batch export canvas unavailable.');
      if (options?.skipIfOverflowing && node.dataset.overflowing === 'true') {
        return null;
      }
      return renderCardPngBlob({
        element: node,
        ratio: job.ratio,
        presetId: job.preset.id,
      });
    },
    []
  );

  const handleExportPng = useCallback(async () => {
    if (anyExportBusy) return;
    if (!canExportPreset(activePresetId, isStudio)) {
      setUnlockDialogOpen(true);
      return;
    }
    if (textOverflow) return;
    setIsExporting(true);
    setExportSuccess(false);
    setExportError(null);

    try {
      const node = await waitForExportNode();
      if (node.dataset.overflowing === 'true') {
        setTextOverflow(true);
        return;
      }
      const filename = buildSingleFilename(brandEssay.title, activePresetId, ratio);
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
  }, [activePresetId, anyExportBusy, brandEssay.title, isStudio, ratio, textOverflow]);

  const handleCopyImage = useCallback(async () => {
    if (anyExportBusy || !canCopyImage) return;
    if (!canExportPreset(activePresetId, isStudio)) {
      setUnlockDialogOpen(true);
      return;
    }
    if (textOverflow) return;
    setIsCopying(true);
    setCopySuccess(false);
    setExportError(null);

    try {
      const node = await waitForExportNode();
      if (node.dataset.overflowing === 'true') {
        setTextOverflow(true);
        return;
      }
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
  }, [activePresetId, anyExportBusy, canCopyImage, isStudio, ratio, textOverflow]);

  const handleShareCard = useCallback(async () => {
    if (anyExportBusy || !canShareFiles) return;
    if (!canExportPreset(activePresetId, isStudio)) {
      setUnlockDialogOpen(true);
      return;
    }
    if (textOverflow) return;
    setIsSharing(true);
    setExportError(null);

    try {
      const node = await waitForExportNode();
      if (node.dataset.overflowing === 'true') {
        setTextOverflow(true);
        return;
      }
      const filename = buildSingleFilename(brandEssay.title, activePresetId, ratio);
      const rendered = await renderCardPngBlob({
        element: node,
        ratio,
        presetId: activePresetId,
      });
      const pngFile = new File([rendered.blob], filename, { type: 'image/png' });
      const text = buildPostText(brandEssay, postSelection, 'generic');
      await navigator.share({ files: [pngFile], text });
      setLastExportLabel(`${rendered.width}×${rendered.height} · ${formatBytes(rendered.bytes)} · ${rendered.colors}c`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setExportError(err instanceof Error ? err.message : 'Could not share card.');
    } finally {
      setIsSharing(false);
    }
  }, [activePresetId, anyExportBusy, brandEssay, canShareFiles, isStudio, postSelection, ratio, textOverflow]);

  const handleExportAllSizes = useCallback(async () => {
    if (anyExportBusy) return;
    if (!isStudio) {
      setUnlockDialogOpen(true);
      return;
    }
    setExportError(null);
    setExportSuccess(false);
    setBatchExportKind('all-sizes');
    const total = ALL_EXPORT_RATIOS.length;
    const entries: Array<{ name: string; data: Uint8Array }> = [];
    const skippedRatios: string[] = [];
    let totalBytes = 0;

    try {
      for (let i = 0; i < total; i++) {
        const targetRatio = ALL_EXPORT_RATIOS[i];
        setBatchProgressLabel(`Rendering ${i + 1} of ${total}…`);
        const rendered = await renderBatchJob(
          {
            key: `all-${Date.now()}-${i}-${targetRatio}`,
            block: effectiveActiveBlock,
            joinedBlocks: effectiveBlocks,
            preset: activePreset,
            ratio: targetRatio,
          },
          { skipIfOverflowing: true }
        );
        if (!rendered) {
          skippedRatios.push(`${RATIO_SPECS[targetRatio].friendlyLabel} (${targetRatio})`);
          continue;
        }
        const buf = new Uint8Array(await rendered.blob.arrayBuffer());
        entries.push({
          name: buildSingleFilename(brandEssay.title, activePreset.id, targetRatio),
          data: buf,
        });
        totalBytes += rendered.bytes;
      }

      if (entries.length === 0) {
        setExportError(
          'None of the 5 formats could fit this selection without clipping. Select fewer sentences and try again.'
        );
        return;
      }

      const zipBlob = createZipBlob(entries);
      const slug = slugifyEssayTitle(brandEssay.title);
      downloadBlob(zipBlob, `${slug}-${activePreset.id}-all-sizes-2x.zip`);
      if (skippedRatios.length > 0) {
        setLastExportLabel(`${entries.length}/${total} sizes · ${formatBytes(totalBytes)} PNGs in ZIP`);
        setExportError(
          `Skipped ${skippedRatios.join(', ')} because the text did not fit without clipping.`
        );
      } else {
        setLastExportLabel(`${entries.length} sizes · ${formatBytes(totalBytes)} PNGs in ZIP`);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not export all sizes.');
    } finally {
      batchReadyResolverRef.current = null;
      setBatchJob(null);
      setBatchProgressLabel(null);
      setBatchExportKind(null);
    }
  }, [activePreset, anyExportBusy, brandEssay.title, effectiveActiveBlock, effectiveBlocks, isStudio, renderBatchJob]);

  const handleExportCardSet = useCallback(async () => {
    if (anyExportBusy || orderedSetBlocks.length === 0) return;
    if (!isStudio) {
      setUnlockDialogOpen(true);
      return;
    }
    setExportError(null);
    setExportSuccess(false);
    setBatchExportKind('card-set');
    const exportBlocks = orderedSetBlocks.slice(0, CARD_SET_MAX);
    const total = exportBlocks.length;
    const entries: Array<{ name: string; data: Uint8Array }> = [];
    const skippedCards: number[] = [];
    let totalBytes = 0;

    try {
      for (let i = 0; i < total; i++) {
        const blockItem = exportBlocks[i];
        const targetPreset =
          activePreset.id === 'list-framework' && blockItem.type !== 'list'
            ? EDITORIAL_PAPER_PRESET
            : activePreset;
        setBatchProgressLabel(`Rendering ${i + 1} of ${total}…`);
        const rendered = await renderBatchJob(
          {
            key: `set-${Date.now()}-${i}-${blockItem.id}`,
            block: blockItem,
            joinedBlocks: [blockItem],
            preset: targetPreset,
            ratio,
          },
          { skipIfOverflowing: true }
        );
        if (!rendered) {
          skippedCards.push(i + 1);
          continue;
        }
        const buf = new Uint8Array(await rendered.blob.arrayBuffer());
        entries.push({
          name: buildSetEntryFilename(i, brandEssay.title, targetPreset.id, ratio),
          data: buf,
        });
        totalBytes += rendered.bytes;
      }

      if (entries.length === 0) {
        setExportError(
          `None of the selected cards could fit in ${RATIO_SPECS[ratio].friendlyLabel} (${ratio}) without clipping. Switch to a taller format and try again.`
        );
        return;
      }

      const zipBlob = createZipBlob(entries);
      const slug = slugifyEssayTitle(brandEssay.title);
      downloadBlob(zipBlob, `${slug}-set-${entries.length}-cards-2x.zip`);
      if (skippedCards.length > 0) {
        setLastExportLabel(`${entries.length}/${total} cards · ${formatBytes(totalBytes)} PNGs in ZIP`);
        setExportError(
          `Skipped card(s) ${skippedCards.join(', ')} because the text did not fit without clipping.`
        );
      } else {
        setLastExportLabel(`${entries.length} cards · ${formatBytes(totalBytes)} PNGs in ZIP`);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not export card set.');
    } finally {
      batchReadyResolverRef.current = null;
      setBatchJob(null);
      setBatchProgressLabel(null);
      setBatchExportKind(null);
    }
  }, [activePreset, anyExportBusy, brandEssay.title, isStudio, orderedSetBlocks, ratio, renderBatchJob]);

  const spec = RATIO_SPECS[ratio];

  return (
    <div className="min-h-screen lg:h-screen w-full max-w-full flex flex-col lg:overflow-hidden overflow-x-hidden bg-[#ece8e1] text-[#1b1a18]">
      <TopBar
        activeMode={topMode}
        onModeChange={setTopMode}
        onImportUrl={handleImportUrl}
        onTrySample={handleTrySample}
        onOpenUnlock={handleOpenUnlock}
        isImporting={isImporting}
        isSampleLoaded={essay.sourceType === 'sample'}
        isStudio={isStudio}
        isPreviewMode={isPreviewMode}
        importError={importError}
        onDismissImportError={() => setImportError(null)}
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
          activePresetId={activePresetId}
          selectedBlockIds={selectedBlockIds}
          onSelectBlock={handleSelectSingleBlock}
          onToggleJoinBlock={handleToggleJoinBlock}
          onClearJoin={handleClearJoin}
          sentenceSelection={sentenceSelection}
          onChangeSentenceSelection={setSentenceSelection}
          isSetMode={isSetMode}
          onToggleSetMode={handleToggleSetMode}
          setBlockIds={setBlockIds}
          onToggleSetBlock={handleToggleSetBlock}
          onClearSet={handleClearSet}
          onExportCardSet={handleExportCardSet}
          isBatchExporting={anyExportBusy}
          batchProgressLabel={batchProgressLabel}
          batchExportKind={batchExportKind}
          isStudio={isStudio}
          importError={importError}
        />

        {/* Desktop center / Mobile order 1: Live Editorial Card Preview */}
        <section
          ref={stageRef}
          className="order-1 lg:order-2 flex-1 min-w-0 studio-stage flex flex-col items-center justify-center relative overflow-hidden px-3 sm:px-4 py-5 lg:py-6"
        >
          <CardCanvas
            essay={brandEssay}
            block={effectiveActiveBlock}
            joinedBlocks={effectiveBlocks}
            preset={activePreset}
            ratio={ratio}
            highlights={highlights}
            customPhotoUrl={customPhotoUrl}
            showTitle={showTitle}
            showAuthor={showAuthor}
            showDate={showDate}
            useSourceAccent={effectiveUseSourceAccent}
            onToggleWord={handleToggleWord}
            onOverflowChange={setTextOverflow}
            scale={previewScale}
          />

          {/* Calm floating studio footer strip */}
          <div className="mt-4 lg:mt-5 flex items-center gap-2.5 sm:gap-3 px-3 py-1.5 rounded-full bg-[#f8f6f2]/88 backdrop-blur-sm border border-[#dcd5c9] shadow-[0_2px_8px_rgba(20,17,14,0.06)] text-[12px] text-[#5c574f] max-w-full">
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => handleStepBlock(-1)}
                disabled={cleanBlocks.length <= 1 || anyExportBusy}
                aria-label="Previous block"
                className="p-1 rounded-full hover:bg-[#ebe5da] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span
                className="px-1.5 tabular-nums text-[#1b1a18]"
                style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px' }}
              >
                {sentenceSelection
                  ? 'Excerpt'
                  : selectedBlocks.length > 1
                    ? `${selectedBlocks.length} joined`
                    : `${activeBlockIndex + 1}/${cleanBlocks.length}`}
              </span>
              <button
                type="button"
                onClick={() => handleStepBlock(1)}
                disabled={cleanBlocks.length <= 1 || anyExportBusy}
                aria-label="Next block"
                className="p-1 rounded-full hover:bg-[#ebe5da] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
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
              className="hidden sm:inline tabular-nums text-[#635d53] shrink-0"
              style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px' }}
            >
              {spec.label} · {spec.exportWidth}×{spec.exportHeight}
            </span>
          </div>

          {textOverflow && (
            <p
              id="card-overflow-warning"
              role="alert"
              className="mt-2.5 max-w-md text-center px-3 py-1.5 rounded-md bg-[#fbf0ec] border border-[#e7c6bc] text-[#8f3822] text-[12px] leading-snug"
            >
              Text cannot fit at the minimum size for {spec.friendlyLabel} ({spec.label}). Export is
              disabled for this format — shorten the selection or switch to a taller format.
            </p>
          )}
        </section>

        {/* Desktop right / Mobile order 2: Preset & Format Inspector */}
        <PresetInspector
          essay={brandEssay}
          postSelection={postSelection}
          needsAuthorPrompt={attribution.needsAuthorPrompt}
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
          hasSourceAccent={Boolean(brandEssay.accentColor)}
          brandKit={brandKit}
          onUpdateBrandKit={handleUpdateBrandKit}
          customPhotoUrl={customPhotoUrl}
          onUploadPhoto={setCustomPhotoUrl}
          onResetPhoto={() => setCustomPhotoUrl(null)}
          isExporting={isExporting}
          isOverflowing={textOverflow}
          exportSuccess={exportSuccess}
          onExportPng={handleExportPng}
          onExportAllSizes={handleExportAllSizes}
          batchProgressLabel={batchProgressLabel}
          batchExportKind={batchExportKind}
          cardSetCount={orderedSetBlocks.length}
          cardSetOverCap={cardSetOverCap}
          onExportCardSet={handleExportCardSet}
          canCopyImage={canCopyImage}
          isCopying={isCopying}
          copySuccess={copySuccess}
          onCopyImage={handleCopyImage}
          canShareFiles={canShareFiles}
          isSharing={isSharing}
          onShareCard={handleShareCard}
          isListSelected={isListSelected}
          isPasteMode={essay.sourceType === 'paste'}
          pasteTitle={essay.title}
          pasteAuthor={essay.author}
          pasteHandle={essay.authorHandle ?? ''}
          pastePublication={essay.publication ?? ''}
          onUpdatePasteMeta={handleUpdatePasteMeta}
          isStudio={isStudio}
          onOpenUnlock={handleOpenUnlock}
          lastExportLabel={lastExportLabel}
        />
      </main>

      {/* Fixed mobile bottom export bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#f8f6f2]/95 border-t border-[#dfd9cf] px-3 py-2 flex flex-col gap-1.5 w-full shadow-[0_-4px_16px_rgba(20,17,14,0.06)]">
        {attribution.needsAuthorPrompt && (
          <p
            role="status"
            className="text-[12px] text-[#5c4a1e] text-center leading-tight"
          >
            Add the author so readers know who wrote this
          </p>
        )}
        <div className="flex items-center gap-1.5 w-full">
          {canShareFiles && (
            <button
              id="mobile-share-card-btn"
              type="button"
              onClick={presetLocked ? handleOpenUnlock : handleShareCard}
              disabled={anyExportBusy || (!presetLocked && textOverflow)}
              className="h-10 px-3 rounded-md bg-[#a34a32] text-[#f8f6f2] text-[12px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-60 shrink-0"
            >
              {presetLocked ? (
                <Lock className="w-3.5 h-3.5" />
              ) : isSharing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span>Share</span>
            </button>
          )}
          {canCopyImage && (
            <button
              type="button"
              onClick={presetLocked ? handleOpenUnlock : handleCopyImage}
              disabled={anyExportBusy || (!presetLocked && textOverflow)}
              className="h-10 px-2.5 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50 shrink-0"
            >
              {presetLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Unlock</span>
                </>
              ) : isCopying ? (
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
            onClick={isStudio ? handleExportAllSizes : handleOpenUnlock}
            disabled={anyExportBusy}
            aria-label="Export all 5 sizes as ZIP"
            className="h-10 px-2.5 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50 shrink-0"
          >
            {batchExportKind === 'all-sizes' && isBatchExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <>
                {isStudio ? (
                  <Archive className="w-3.5 h-3.5 text-[#a34a32]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#a34a32]" />
                )}
                <span>5 sizes</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={presetLocked ? handleOpenUnlock : handleExportPng}
            disabled={anyExportBusy || (!presetLocked && textOverflow)}
            className="flex-1 h-10 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60 min-w-0"
          >
            {presetLocked ? (
              <>
                <Lock className="w-4 h-4 shrink-0" />
                <span className="truncate">Unlock to export</span>
              </>
            ) : isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="truncate">Rendering…</span>
              </>
            ) : batchProgressLabel ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="truncate">{batchProgressLabel}</span>
              </>
            ) : exportSuccess ? (
              <>
                <Check className="w-4 h-4 text-[#e9c44a] shrink-0" />
                <span className="truncate">Saved PNG</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span className="truncate">Export PNG</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Paste Writing modal */}
      {topMode === 'paste' && (
        <PasteModal onClose={() => setTopMode('import')} onParsed={handleParsedPaste} />
      )}

      {/* Studio License Unlock dialog */}
      {unlockDialogOpen && (
        <UnlockDialog
          isStudio={isStudio}
          isPreviewMode={isPreviewMode}
          checkoutMode={checkoutMode}
          onClose={() => setUnlockDialogOpen(false)}
          onUnlock={handleUnlockLicense}
          onRemoveLicense={handleRemoveLicense}
          onEnablePreview={handleEnableStudioPreview}
          onExitPreview={handleExitStudioPreview}
        />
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
            essay={brandEssay}
            block={effectiveActiveBlock}
            joinedBlocks={effectiveBlocks}
            preset={activePreset}
            ratio={ratio}
            highlights={highlights}
            customPhotoUrl={customPhotoUrl}
            showTitle={showTitle}
            showAuthor={showAuthor}
            showDate={showDate}
            useSourceAccent={effectiveUseSourceAccent}
            onToggleWord={() => {}}
            exportMode={true}
          />
        </div>
      )}

      {/* Offscreen batch canvas used strictly during All-sizes / Card-set ZIP exports */}
      {batchJob && (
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
            key={batchJob.key}
            ref={batchExportRef}
            essay={brandEssay}
            block={batchJob.block}
            joinedBlocks={batchJob.joinedBlocks}
            preset={batchJob.preset}
            ratio={batchJob.ratio}
            highlights={highlights}
            customPhotoUrl={customPhotoUrl}
            showTitle={showTitle}
            showAuthor={showAuthor}
            showDate={showDate}
            useSourceAccent={effectiveUseSourceAccent}
            onToggleWord={() => {}}
            exportMode={true}
          />
        </div>
      )}
    </div>
  );
}

export default App;
