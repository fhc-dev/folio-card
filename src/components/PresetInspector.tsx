import React, { useRef } from 'react';
import {
  Check,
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
    <aside className="w-full lg:w-[296px] shrink-0 bg-[#f8f6f2] border-l border-[#dfd9cf] flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto editorial-scroll px-4 py-3.5 space-y-4">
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
              return (
                <button
                  key={preset.id}
                  id={`preset-btn-${preset.id}`}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`w-full flex items-center gap-2.5 p-2 rounded-md border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-white border-[#1b1a18]/35 shadow-[0_1px_3px_rgba(27,26,24,0.08)]'
                      : 'bg-transparent border-transparent hover:bg-[#f0ece4]'
                  }`}
                >
                  {/* Tactile swatch miniature */}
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
                      {preset.shortName === 'Photo'
                        ? 'Cover image + extracted palette'
                        : preset.shortName === 'List'
                          ? 'Numbered & bulleted framework'
                          : preset.shortName === 'Dark'
                            ? 'Charcoal #121214 with crisp line'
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

        {/* Photo Upload (shown prominently when Photo preset is active) */}
        {activePresetId === 'photo-palette' && (
          <section className="pt-1 border-t border-[#e5dfd5]">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] mt-4 mb-2">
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
          <div className="flex items-center justify-between mt-4 mb-2">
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
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#7a7367] mt-4 mb-2">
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

      {/* Pinned Export Footer */}
      <div className="p-4 border-t border-[#dfd9cf] bg-[#f5f2ec]">
        <button
          id="export-png-btn"
          type="button"
          onClick={onExportPng}
          disabled={isExporting}
          className="w-full h-10 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium flex items-center justify-center gap-2 hover:bg-[#2f2c27] active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer shadow-xs"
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
    </aside>
  );
};
