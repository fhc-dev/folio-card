import React, { useRef } from 'react';
import {
  Check,
  Copy,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import highlightsData from '../data/highlights.json';
import {
  RATIO_SPECS,
  type AspectRatio,
  type CardPreset,
  type HighlightColor,
  type HighlightColorId,
  type PresetId,
} from '../types/folio';

const HIGHLIGHTS = highlightsData as HighlightColor[];

interface PresetInspectorProps {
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
  customPhotoUrl: string | null;
  onUploadPhoto: (dataUrl: string) => void;
  onResetPhoto: () => void;
  isExporting: boolean;
  exportSuccess: boolean;
  onExportPng: () => void;
  canCopyImage: boolean;
  isCopying: boolean;
  copySuccess: boolean;
  onCopyImage: () => void;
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
  lastExportLabel?: string | null;
}

export const PresetInspector: React.FC<PresetInspectorProps> = ({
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
  customPhotoUrl,
  onUploadPhoto,
  onResetPhoto,
  isExporting,
  exportSuccess,
  onExportPng,
  canCopyImage,
  isCopying,
  copySuccess,
  onCopyImage,
  isListSelected,
  isPasteMode,
  pasteTitle,
  pasteAuthor,
  pasteHandle,
  pastePublication,
  onUpdatePasteMeta,
  lastExportLabel,
}) => {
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
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367]">
              Format
            </h3>
            <span
              className="text-[10.5px] text-[#8a8377] tabular-nums"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              {spec.exportWidth}×{spec.exportHeight}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 bg-[#efebe3] p-1 rounded-md border border-[#e0d9cc]">
            {(['1:1', '16:9', '4:5'] as AspectRatio[]).map((id) => {
              const r = RATIO_SPECS[id];
              const active = ratio === id;
              return (
                <button
                  key={id}
                  id={`ratio-btn-${id.replace(':', 'x')}`}
                  type="button"
                  onClick={() => onSelectRatio(id)}
                  className={`py-1.5 px-1 rounded-[4px] flex flex-col items-center justify-center transition-all cursor-pointer ${
                    active
                      ? 'bg-[#ffffff] text-[#1b1a18] shadow-[0_1px_2px_rgba(27,26,24,0.1)]'
                      : 'text-[#5c574f] hover:text-[#1b1a18]'
                  }`}
                >
                  <span
                    className="text-[12px] font-medium tabular-nums leading-none"
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    {r.label}
                  </span>
                  <span className="text-[9.5px] text-[#8a8377] mt-1 leading-none truncate max-w-full">
                    {id === '1:1' ? 'Notes' : id === '16:9' ? 'X' : 'LinkedIn'}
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
              const disabled = preset.id === 'list-framework' && !isListSelected;
              return (
                <button
                  key={preset.id}
                  id={`preset-btn-${preset.id}`}
                  type="button"
                  disabled={disabled}
                  title={disabled ? 'Select a list block to use List / Framework' : undefined}
                  onClick={() => {
                    if (!disabled) onSelectPreset(preset.id);
                  }}
                  className={`w-full flex items-center gap-2.5 p-2 rounded-md border text-left transition-all ${
                    disabled
                      ? 'bg-transparent border-transparent opacity-45 cursor-not-allowed'
                      : active
                        ? 'bg-white border-[#1b1a18]/35 shadow-[0_1px_3px_rgba(27,26,24,0.08)] cursor-pointer'
                        : 'bg-transparent border-transparent hover:bg-[#f0ece4] cursor-pointer'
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
                      {active && <Check className="w-3.5 h-3.5 text-[#a34a32] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#7a7367] line-clamp-1 mt-0.5">
                      {disabled
                        ? 'Select a list block'
                        : preset.shortName === 'Photo'
                          ? 'Cover image + extracted palette'
                          : preset.shortName === 'List'
                            ? 'Numbered & bulleted framework'
                            : preset.shortName === 'Dark'
                              ? 'Charcoal #121214 · Switzer 500'
                              : preset.shortName === 'Excerpt'
                                ? 'Literary page & marker highlight'
                                : 'Cream grain & Gambarino serif'}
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
                value={pasteTitle}
                onChange={(e) => onUpdatePasteMeta({ title: e.target.value })}
                placeholder="Title (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
              <input
                id="inspector-paste-author"
                type="text"
                value={pasteAuthor}
                onChange={(e) => onUpdatePasteMeta({ author: e.target.value })}
                placeholder="Author (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
              <input
                id="inspector-paste-handle"
                type="text"
                value={pasteHandle}
                onChange={(e) => onUpdatePasteMeta({ authorHandle: e.target.value })}
                placeholder="Handle e.g. @you (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
              <input
                id="inspector-paste-publication"
                type="text"
                value={pastePublication}
                onChange={(e) => onUpdatePasteMeta({ publication: e.target.value })}
                placeholder="Publication (hidden when blank)"
                className="w-full h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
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
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 h-8 px-2.5 rounded-md bg-white border border-[#d6cfc3] hover:border-[#1b1a18]/40 text-[12px] font-medium text-[#1b1a18] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#a34a32]" />
                <span>{customPhotoUrl ? 'Replace photo' : 'Upload photo'}</span>
              </button>
              {customPhotoUrl && (
                <button
                  type="button"
                  onClick={onResetPhoto}
                  title="Revert to essay cover image"
                  className="h-8 px-2 rounded-md border border-[#d6cfc3] text-[#5c574f] hover:bg-[#ece6dc] cursor-pointer"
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
                onClick={onClearHighlights}
                className="text-[11px] text-[#7a7367] hover:text-[#a34a32] inline-flex items-center gap-1 cursor-pointer transition-colors"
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
                  onClick={() => onSelectHighlightColor(swatch.id)}
                  title={swatch.name}
                  className={`h-8 rounded-md flex items-center justify-center border transition-all cursor-pointer ${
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
                { label: 'Show essay title', checked: showTitle, onToggle: onToggleShowTitle },
                { label: 'Show author attribution', checked: showAuthor, onToggle: onToggleShowAuthor },
                { label: 'Show publish date', checked: showDate, onToggle: onToggleShowDate },
                ...(hasSourceAccent && activePresetId !== 'photo-palette'
                  ? [
                      {
                        label: 'Use publication accent',
                        checked: useSourceAccent,
                        onToggle: onToggleSourceAccent,
                      },
                    ]
                  : []),
              ] as Array<{ label: string; checked: boolean; onToggle: () => void }>
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onToggle}
                className="w-full flex items-center justify-between py-1.5 px-1 rounded hover:bg-[#f0ece4] transition-colors cursor-pointer"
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
      </div>

      {/* Pinned Desktop Export Footer */}
      <div className="hidden lg:flex flex-col gap-2 p-4 border-t border-[#dfd9cf] bg-[#f5f2ec]">
        <div className="flex items-center gap-2">
          {canCopyImage && (
            <button
              id="copy-image-btn"
              type="button"
              onClick={onCopyImage}
              disabled={isCopying || isExporting}
              className="h-10 px-3 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#efebe3] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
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
                  <span>Copy image</span>
                </>
              )}
            </button>
          )}
          <button
            id="export-png-btn"
            type="button"
            onClick={onExportPng}
            disabled={isExporting || isCopying}
            className="flex-1 h-10 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium flex items-center justify-center gap-2 hover:bg-[#2f2c27] active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer shadow-xs"
          >
            {isExporting ? (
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
