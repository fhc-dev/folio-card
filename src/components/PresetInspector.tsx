import React, { useRef } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  RotateCcw,
  Share2,
} from 'lucide-react';
import highlightsData from '../data/highlights.json';
import { canExportPreset, isStudioPreset } from '../lib/entitlements';
import type { PostSelectionInput } from '../lib/postText';
import { normalizeHexColor, type BrandKit } from '../lib/studioStorage';
import {
  RATIO_ORDER,
  RATIO_SPECS,
  type AspectRatio,
  type CardPreset,
  type HighlightColor,
  type HighlightColorId,
  type ImportedEssay,
  type PresetId,
} from '../types/folio';
import { CaptionPanel } from './CaptionPanel';

const HIGHLIGHTS = highlightsData as HighlightColor[];

interface PresetInspectorProps {
  essay: ImportedEssay;
  postSelection: PostSelectionInput;
  needsAuthorPrompt: boolean;
  presets: CardPreset[];
  activePresetId: PresetId;
  onSelectPreset: (id: PresetId) => void;
  ratio: AspectRatio;
  onSelectRatio: (ratio: AspectRatio) => void;
  activeHighlightColor: HighlightColorId;
  onSelectHighlightColor: (color: HighlightColorId) => void;
  highlightCount: number;
  onClearHighlights: () => void;
  showTitle: boolean;
  onToggleShowTitle: () => void;
  showAuthor: boolean;
  onToggleShowAuthor: () => void;
  showDate: boolean;
  onToggleShowDate: () => void;
  useSourceAccent: boolean;
  onToggleSourceAccent: () => void;
  hasSourceAccent: boolean;
  brandKit: BrandKit;
  onUpdateBrandKit: (patch: Partial<BrandKit>) => void;
  customPhotoUrl: string | null;
  onUploadPhoto: (dataUrl: string) => void;
  onResetPhoto: () => void;
  isExporting: boolean;
  isOverflowing: boolean;
  exportSuccess: boolean;
  onExportPng: () => void;
  onExportAllSizes: () => void;
  batchProgressLabel?: string | null;
  batchExportKind?: 'all-sizes' | 'card-set' | null;
  cardSetCount: number;
  cardSetOverCap: boolean;
  onExportCardSet: () => void;
  canCopyImage: boolean;
  isCopying: boolean;
  copySuccess: boolean;
  onCopyImage: () => void;
  canShareFiles: boolean;
  isSharing: boolean;
  onShareCard: () => void;
  isListSelected: boolean;
  isPasteMode: boolean;
  pasteTitle: string;
  pasteAuthor: string;
  pasteHandle: string;
  pastePublication: string;
  onUpdatePasteMeta: (patch: {
    title?: string;
    author?: string;
    authorHandle?: string;
    publication?: string;
  }) => void;
  isStudio: boolean;
  onOpenUnlock: () => void;
  lastExportLabel?: string | null;
}

export const PresetInspector: React.FC<PresetInspectorProps> = ({
  essay,
  postSelection,
  needsAuthorPrompt,
  presets,
  activePresetId,
  onSelectPreset,
  ratio,
  onSelectRatio,
  activeHighlightColor,
  onSelectHighlightColor,
  highlightCount,
  onClearHighlights,
  showTitle,
  onToggleShowTitle,
  showAuthor,
  onToggleShowAuthor,
  showDate,
  onToggleShowDate,
  useSourceAccent,
  onToggleSourceAccent,
  hasSourceAccent,
  brandKit,
  onUpdateBrandKit,
  customPhotoUrl,
  onUploadPhoto,
  onResetPhoto,
  isExporting,
  isOverflowing,
  exportSuccess,
  onExportPng,
  onExportAllSizes,
  batchProgressLabel,
  batchExportKind,
  cardSetCount,
  cardSetOverCap,
  onExportCardSet,
  canCopyImage,
  isCopying,
  copySuccess,
  onCopyImage,
  canShareFiles,
  isSharing,
  onShareCard,
  isListSelected,
  isPasteMode,
  pasteTitle,
  pasteAuthor,
  pasteHandle,
  pastePublication,
  onUpdatePasteMeta,
  isStudio,
  onOpenUnlock,
  lastExportLabel,
}) => {
  const validBrandAccent = normalizeHexColor(brandKit.accentColor);
  const hasInvalidBrandHex = isStudio && Boolean(brandKit.accentColor.trim()) && !validBrandAccent;
  const isBusy = isExporting || isCopying || isSharing || Boolean(batchProgressLabel);
  const presetLocked = !canExportPreset(activePresetId, isStudio);
  const brandDisabled = isBusy || !isStudio;
  const isBrandAccentActive = Boolean(
    isStudio && brandKit.enabled && validBrandAccent && activePresetId !== 'photo-palette'
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const spec = RATIO_SPECS[ratio];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <aside className="order-2 lg:order-3 w-full lg:w-[296px] shrink-0 bg-[#f8f6f2] border-t lg:border-t-0 lg:border-l border-[#dfd9cf] flex flex-col min-h-0">
      <div className="lg:flex-1 lg:overflow-y-auto editorial-scroll px-4 py-3.5 space-y-4">
        {/* Aspect Ratio Selector */}
        <section>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5c574f]">
              Format
            </h3>
            <span
              className="text-[12px] text-[#635d53] tabular-nums"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              {spec.exportWidth}×{spec.exportHeight}
            </span>
          </div>
          <div
            role="group"
            aria-label="Export aspect ratio"
            className="space-y-1 bg-[#efebe3] p-1 rounded-md border border-[#e0d9cc]"
          >
            {RATIO_ORDER.map((id) => {
              const r = RATIO_SPECS[id];
              const active = ratio === id;
              const secondaryText = r.platform ? `${r.label} (${r.platform})` : r.label;
              return (
                <button
                  key={id}
                  id={`ratio-btn-${id.replace(':', 'x')}`}
                  type="button"
                  disabled={isBusy}
                  aria-pressed={active}
                  onClick={() => onSelectRatio(id)}
                  className={`w-full py-1.5 px-2.5 rounded-[4px] flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 ${
                    isBusy ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    active
                      ? 'bg-white text-[#1b1a18] shadow-[0_1px_2px_rgba(27,26,24,0.1)]'
                      : 'text-[#5c574f] hover:text-[#1b1a18] hover:bg-white/60'
                  }`}
                >
                  <span className="text-[12px] font-medium leading-tight shrink-0">
                    {r.friendlyLabel}
                  </span>
                  <span
                    className={`text-[12px] tabular-nums leading-tight ${
                      active ? 'text-[#5c574f]' : 'text-[#635d53]'
                    }`}
                  >
                    {secondaryText}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5 Editorial Presets */}
        <section>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] mb-1.5">
            Editorial Presets
          </h3>
          <div className="space-y-1">
            {presets.map((preset) => {
              const active = preset.id === activePresetId;
              const listDisabled = preset.id === 'list-framework' && !isListSelected;
              const disabled = listDisabled || isBusy;
              return (
                <button
                  key={preset.id}
                  id={`preset-btn-${preset.id}`}
                  type="button"
                  disabled={disabled}
                  title={listDisabled ? 'Select a list block to use List / Framework' : undefined}
                  onClick={() => {
                    if (!disabled) onSelectPreset(preset.id);
                  }}
                  className={`w-full flex items-center gap-2.5 p-2 rounded-md border text-left transition-all ${
                    listDisabled
                      ? 'bg-transparent border-transparent opacity-45 cursor-not-allowed'
                      : active
                        ? `bg-white border-[#1b1a18]/35 shadow-[0_1px_3px_rgba(27,26,24,0.08)] ${isBusy ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`
                        : `bg-transparent border-transparent ${isBusy ? 'opacity-50 cursor-not-allowed' : 'hover:bg-[#f0ece4] cursor-pointer'}`
                  }`}
                >
                  <div
                    className="w-9 h-9 rounded-[4px] shrink-0 border border-black/10 flex flex-col justify-center items-start px-1.5 relative overflow-hidden"
                    style={{ backgroundColor: preset.background }}
                  >
                    {preset.id === 'photo-palette' && (
                      <div
                        className="absolute inset-x-0 top-0 h-[44%]"
                        style={{
                          background: 'linear-gradient(135deg, #b5835a 0%, #5c3d28 100%)',
                        }}
                      />
                    )}
                    {preset.id === 'book-excerpt' && (
                      <div
                        className="absolute inset-[3px] border"
                        style={{ borderColor: preset.ruleColor }}
                      />
                    )}
                    <span
                      className="text-[13px] leading-none relative z-10"
                      style={{
                        fontFamily: preset.headlineFont,
                        color: preset.textColor,
                        marginTop: preset.id === 'photo-palette' ? '14px' : 0,
                      }}
                    >
                      Aa
                    </span>
                    <span
                      className="w-4 h-[2px] mt-1 relative z-10"
                      style={{ backgroundColor: preset.accentColor }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-[#1b1a18] truncate">
                        {preset.name}
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        {isStudioPreset(preset.id) && (
                          <span
                            className="text-[9.5px] uppercase tracking-[0.06em] text-[#7a7367]"
                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          >
                            Studio
                          </span>
                        )}
                        {active && <Check className="w-3.5 h-3.5 text-[#a34a32]" />}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#7a7367] line-clamp-1 mt-0.5">
                      {listDisabled
                        ? 'Select a list block'
                        : preset.shortName === 'Photo'
                          ? 'Cover image + extracted palette'
                          : preset.shortName === 'List'
                            ? 'Numbered & bulleted framework'
                            : preset.shortName === 'Dark'
                              ? 'Charcoal #121214 · Geist 500'
                              : preset.shortName === 'Excerpt'
                                ? 'Literary page & marker highlight'
                                : 'Cream grain & Newsreader serif'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Editable metadata for pasted text */}
        {isPasteMode && (
          <section className="pt-1 border-t border-[#e5dfd5] space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] mt-3.5">
              Attribution (Optional)
            </h3>
            <div className="space-y-1.5">
              <input
                id="inspector-paste-title"
                type="text"
                disabled={isBusy}
                value={pasteTitle}
                onChange={(e) => onUpdatePasteMeta({ title: e.target.value })}
                placeholder="Title (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#a34a32] focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <input
                id="inspector-paste-author"
                type="text"
                disabled={isBusy}
                value={pasteAuthor}
                onChange={(e) => onUpdatePasteMeta({ author: e.target.value })}
                placeholder="Author (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#a34a32] focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <input
                id="inspector-paste-handle"
                type="text"
                disabled={isBusy}
                value={pasteHandle}
                onChange={(e) => onUpdatePasteMeta({ authorHandle: e.target.value })}
                placeholder="Handle e.g. @you (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#a34a32] focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <input
                id="inspector-paste-publication"
                type="text"
                disabled={isBusy}
                value={pastePublication}
                onChange={(e) => onUpdatePasteMeta({ publication: e.target.value })}
                placeholder="Publication (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#a34a32] focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              {isStudio && brandKit.enabled && (
                <p className="text-[11px] text-[#7a7367] leading-snug">
                  Brand kit overrides these while it is on.
                </p>
              )}
            </div>
          </section>
        )}

        {/* Photo Upload */}
        {activePresetId === 'photo-palette' && (
          <section className="pt-1 border-t border-[#e5dfd5]">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] mt-3.5 mb-2">
              Cover Photograph
            </h3>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              disabled={isBusy}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] hover:border-[#1b1a18]/40 text-[12px] font-medium text-[#1b1a18] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#a34a32]" />
                <span>{customPhotoUrl ? 'Replace photo' : 'Upload photo'}</span>
              </button>
              {customPhotoUrl && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onResetPhoto}
                  title="Revert to essay cover image"
                  className="h-8 px-2 rounded-md border border-[#d6cfc3] text-[#5c574f] hover:bg-[#ece6dc] disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* Word-Level Highlighter */}
        <section className="pt-1 border-t border-[#e5dfd5]">
          <div className="flex items-center justify-between mt-3.5 mb-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] inline-flex items-center gap-1.5">
              <Highlighter className="w-3 h-3" />
              <span>Highlighter Ink</span>
            </h3>
            {highlightCount > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onClearHighlights}
                className="text-[11px] text-[#7a7367] hover:text-[#a34a32] inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Eraser className="w-3 h-3" />
                <span>Clear ({highlightCount})</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {HIGHLIGHTS.map((swatch) => {
              const active = swatch.id === activeHighlightColor;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onSelectHighlightColor(swatch.id)}
                  title={swatch.name}
                  className={`h-8 rounded-md flex items-center justify-center border transition-all ${
                    isBusy ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    active ? 'ring-2 ring-[#1b1a18] ring-offset-1 ring-offset-[#f8f6f2]' : ''
                  }`}
                  style={{
                    backgroundColor: swatch.hex,
                    borderColor: swatch.swatchBorder,
                  }}
                >
                  {active && <Check className="w-3.5 h-3.5 text-[#1b1a18]" />}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-[#7a7367] leading-snug">
            Click any word directly on the card to toggle a hand-drawn brush stroke.
          </p>
        </section>

        {/* Clean Metadata Toggles */}
        <section className="pt-1 border-t border-[#e5dfd5]">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] mt-3.5 mb-2">
            Card Details
          </h3>
          <div className="space-y-1.5">
            {(
              [
                { label: 'Show essay title', checked: showTitle, onToggle: onToggleShowTitle, disabled: isBusy },
                { label: 'Show author attribution', checked: showAuthor, onToggle: onToggleShowAuthor, disabled: isBusy },
                { label: 'Show publish date', checked: showDate, onToggle: onToggleShowDate, disabled: isBusy },
                ...(hasSourceAccent && activePresetId !== 'photo-palette'
                  ? [
                      isBrandAccentActive
                        ? {
                            label: 'Brand accent',
                            checked: true,
                            onToggle: () => {},
                            disabled: true,
                          }
                        : {
                            label: 'Use publication accent',
                            checked: useSourceAccent,
                            onToggle: onToggleSourceAccent,
                            disabled: isBusy,
                          },
                    ]
                  : []),
              ] as Array<{ label: string; checked: boolean; onToggle: () => void; disabled: boolean }>
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  if (!item.disabled) item.onToggle();
                }}
                className={`w-full flex items-center justify-between py-1.5 px-1 rounded transition-colors ${
                  item.disabled
                    ? 'opacity-60 cursor-not-allowed'
                    : 'hover:bg-[#f0ece4] cursor-pointer'
                }`}
              >
                <span className="text-[12.5px] text-[#2f2c27]">{item.label}</span>
                <span
                  className={`w-8 h-[18px] rounded-full p-0.5 transition-colors flex items-center ${
                    item.checked ? 'bg-[#1b1a18] justify-end' : 'bg-[#d4cdc0] justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Browser-local Brand kit */}
        <section className="pt-1 border-t border-[#e5dfd5] space-y-2.5">
          <div className="flex items-center justify-between mt-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367]">
              Brand kit
            </h3>
            <span className="text-[10.5px] text-[#8a8377]">
              {isStudio ? 'Saved locally' : 'Studio'}
            </span>
          </div>

          {!isStudio && (
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#5c574f]">
              <span>Part of the Studio license.</span>
              <button
                id="brand-unlock-btn"
                type="button"
                onClick={onOpenUnlock}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#a34a32] hover:underline cursor-pointer shrink-0"
              >
                <Lock className="w-3 h-3" />
                <span>Unlock</span>
              </button>
            </div>
          )}

          <button
            id="brand-apply-toggle"
            type="button"
            disabled={brandDisabled}
            onClick={() => {
              if (isStudio) onUpdateBrandKit({ enabled: !brandKit.enabled });
            }}
            className={`w-full flex items-center justify-between py-1.5 px-1 rounded transition-colors ${
              brandDisabled ? 'opacity-60 cursor-not-allowed' : 'hover:bg-[#f0ece4] cursor-pointer'
            }`}
          >
            <span className="text-[12.5px] text-[#2f2c27]">Apply brand to every card</span>
            <span
              className={`w-8 h-[18px] rounded-full p-0.5 transition-colors flex items-center ${
                isStudio && brandKit.enabled ? 'bg-[#a34a32] justify-end' : 'bg-[#d4cdc0] justify-start'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
            </span>
          </button>

          <div className="space-y-1.5">
            <input
              id="brand-name-input"
              type="text"
              disabled={brandDisabled}
              value={isStudio ? brandKit.name : ''}
              onChange={(e) => onUpdateBrandKit({ name: e.target.value })}
              placeholder="Display name"
              aria-label="Brand display name"
              className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 disabled:opacity-60 disabled:cursor-not-allowed outline-none"
            />
            <input
              id="brand-handle-input"
              type="text"
              disabled={brandDisabled}
              value={isStudio ? brandKit.handle : ''}
              onChange={(e) => onUpdateBrandKit({ handle: e.target.value })}
              placeholder="Handle (e.g. @you)"
              aria-label="Brand handle"
              className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 disabled:opacity-60 disabled:cursor-not-allowed outline-none"
            />
            <input
              id="brand-publication-input"
              type="text"
              disabled={brandDisabled}
              value={isStudio ? brandKit.publication : ''}
              onChange={(e) => onUpdateBrandKit({ publication: e.target.value })}
              placeholder="Publication name"
              aria-label="Brand publication"
              className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 disabled:opacity-60 disabled:cursor-not-allowed outline-none"
            />
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-md border border-[#d6cfc3] shrink-0"
                style={{
                  backgroundColor: isStudio ? validBrandAccent ?? '#ebe6dd' : '#ebe6dd',
                }}
              />
              <input
                id="brand-accent-input"
                type="text"
                disabled={brandDisabled}
                value={isStudio ? brandKit.accentColor : ''}
                onChange={(e) => onUpdateBrandKit({ accentColor: e.target.value })}
                placeholder="Accent hex (#A34A32)"
                aria-label="Brand accent color hex"
                className="flex-1 h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 disabled:opacity-60 disabled:cursor-not-allowed outline-none min-w-0"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              />
            </div>
            {hasInvalidBrandHex && (
              <p className="text-[11px] text-[#8f3822] leading-snug">
                Use a 6-digit hex like #A34A32. Invalid values are ignored.
              </p>
            )}
            {isStudio && brandKit.enabled && activePresetId === 'photo-palette' && validBrandAccent && (
              <p className="text-[11px] text-[#7a7367] leading-snug">
                Photo preset keeps colors extracted from the cover image.
              </p>
            )}
          </div>
        </section>

        {/* Post Caption & Alt Text Panel */}
        <CaptionPanel
          essay={essay}
          selection={postSelection}
          disabled={isBusy}
        />
      </div>

      {/* Pinned Desktop Export Footer */}
      <div className="hidden lg:flex flex-col gap-2 p-4 border-t border-[#dfd9cf] bg-[#f5f2ec]">
        {needsAuthorPrompt && (
          <p
            id="missing-author-prompt"
            role="status"
            className="px-2.5 py-1.5 rounded-md bg-[#f5f0e2] border border-[#e1d6b8] text-[#5c4a1e] text-[12px] leading-snug"
          >
            Add the author so readers know who wrote this
          </p>
        )}

        {canShareFiles && (
          <button
            id="share-card-btn"
            type="button"
            onClick={presetLocked ? onOpenUnlock : onShareCard}
            disabled={isBusy || (!presetLocked && isOverflowing)}
            title={!presetLocked && isOverflowing ? 'Shorten the selection or choose a taller format before sharing.' : undefined}
            className="w-full h-10 rounded-md bg-[#a34a32] text-[#f8f6f2] text-[13px] font-medium flex items-center justify-center gap-2 hover:bg-[#8d3f2a] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1b1a18] focus-visible:outline-offset-2"
          >
            {presetLocked ? (
              <>
                <Lock className="w-4 h-4" />
                <span>Unlock to share</span>
              </>
            ) : isSharing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Preparing…</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </>
            )}
          </button>
        )}

        <div className="flex items-center gap-2">
          {canCopyImage && (
            <button
              id="copy-image-btn"
              type="button"
              onClick={presetLocked ? onOpenUnlock : onCopyImage}
              disabled={isBusy || (!presetLocked && isOverflowing)}
              title={!presetLocked && isOverflowing ? 'Shorten the selection or choose a taller format before copying.' : undefined}
              className="h-10 px-3 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#efebe3] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1"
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
                  <span>Copy image</span>
                </>
              )}
            </button>
          )}
          <button
            id="export-png-btn"
            type="button"
            onClick={presetLocked ? onOpenUnlock : onExportPng}
            disabled={isBusy || (!presetLocked && isOverflowing)}
            title={!presetLocked && isOverflowing ? 'Shorten the selection or choose a taller format before exporting.' : undefined}
            className="flex-1 h-10 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium flex items-center justify-center gap-2 hover:bg-[#2f2c27] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-2"
          >
            {presetLocked ? (
              <>
                <Lock className="w-4 h-4" />
                <span>Unlock to export</span>
              </>
            ) : isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Rendering…</span>
              </>
            ) : exportSuccess ? (
              <>
                <Check className="w-4 h-4 text-[#e9c44a]" />
                <span>Saved PNG</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Export PNG</span>
              </>
            )}
          </button>
        </div>

        <button
          id="export-all-sizes-btn"
          type="button"
          onClick={isStudio ? onExportAllSizes : onOpenUnlock}
          disabled={isBusy}
          className="w-full h-9 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#efebe3] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1"
        >
          {batchExportKind === 'all-sizes' && batchProgressLabel ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{batchProgressLabel}</span>
            </>
          ) : (
            <>
              {isStudio ? (
                <Archive className="w-3.5 h-3.5 text-[#a34a32]" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#a34a32]" />
              )}
              <span>All 5 sizes (.zip)</span>
            </>
          )}
        </button>

        {cardSetCount > 0 && (
          <button
            id="inspector-export-set-btn"
            type="button"
            onClick={isStudio ? onExportCardSet : onOpenUnlock}
            disabled={isBusy}
            className="w-full h-9 rounded-md bg-transparent border border-[#cfc7b9] text-[#3a362f] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#ebe5da] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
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
                <span>
                  Export set ({Math.min(cardSetCount, 8)}){cardSetOverCap ? ' — first 8' : ''} (.zip)
                </span>
              </>
            )}
          </button>
        )}

        {lastExportLabel && (
          <div
            className="text-center text-[10.5px] text-[#7a7367] tabular-nums"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {lastExportLabel}
          </div>
        )}
      </div>
    </aside>
  );
};
