import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardPaste,
  KeyRound,
  Link2,
  Loader2,
  X,
} from 'lucide-react';

interface TopBarProps {
  activeMode: 'import' | 'paste';
  onModeChange: (mode: 'import' | 'paste') => void;
  onImportUrl: (url: string) => void;
  onTrySample: () => void;
  onOpenUnlock: () => void;
  isImporting: boolean;
  isSampleLoaded: boolean;
  isStudio: boolean;
  isPreviewMode?: boolean;
  importError?: string | null;
  onDismissImportError?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeMode,
  onModeChange,
  onImportUrl,
  onTrySample,
  onOpenUnlock,
  isImporting,
  isSampleLoaded,
  isStudio,
  isPreviewMode = false,
  importError,
  onDismissImportError,
}) => {
  const [urlValue, setUrlValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlValue.trim();
    if (!trimmed) return;
    onImportUrl(trimmed);
  };

  return (
    <header className="shrink-0 border-b border-[#dfd9cf] bg-[#f8f6f2] px-3 sm:px-4 py-2.5 lg:py-0 lg:h-14 z-30">
      <form
        onSubmit={handleSubmit}
        className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:gap-3 w-full min-w-0 lg:h-full"
      >
        {/* Brand mark */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          <div className="w-7 h-7 rounded-[5px] bg-[#1b1a18] flex items-center justify-center shadow-xs">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="4"
                y="4"
                width="16"
                height="16"
                rx="1.5"
                stroke="#F4EFE6"
                strokeWidth="1.6"
              />
              <path
                d="M8 9.5h8M8 13h5.5M8 16.5h3.5"
                stroke="#E9C44A"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="flex items-baseline gap-2">
            <h1
              className="text-[19px] leading-none text-[#1b1a18] tracking-[-0.02em]"
              style={{ fontFamily: "'Newsreader', Georgia, serif" }}
            >
              Folio Card
            </h1>
            {isStudio ? (
              <button
                id="topbar-studio-label"
                type="button"
                onClick={onOpenUnlock}
                title={
                  isPreviewMode
                    ? 'Studio Preview active — click to exit or enter a license key'
                    : 'View or remove Studio license'
                }
                className="text-[10px] tracking-[0.06em] uppercase text-[#a34a32] hover:underline underline-offset-2 cursor-pointer"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                {isPreviewMode ? 'Preview' : 'Studio'}
              </button>
            ) : (
              <span
                className="text-[10px] tracking-[0.06em] uppercase text-[#8a8377]"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                v0.1
              </span>
            )}
          </div>
        </div>

        {/* Full-width URL input on mobile row 1, centered on desktop */}
        <div className="w-full lg:flex-1 lg:max-w-xl flex items-center gap-1.5 bg-[#f1ede6] border border-[#dad3c7] focus-within:border-[#1b1a18]/50 focus-within:bg-white rounded-md pl-2.5 pr-1 h-9 transition-colors min-w-0">
          <Link2 className="w-3.5 h-3.5 text-[#8a8377] shrink-0" />
          <input
            id="url-import-input"
            type="text"
            value={urlValue}
            onChange={(e) => setUrlValue(e.target.value)}
            placeholder="Paste Substack, Note, Ghost, or blog URL…"
            aria-label="Article URL to import"
            className="flex-1 bg-transparent text-[13px] text-[#1b1a18] placeholder:text-[#8a8377] outline-none min-w-0"
          />
          <button
            id="url-import-submit-desktop"
            type="submit"
            disabled={isImporting || !urlValue.trim()}
            className="hidden lg:inline-flex h-7 px-2.5 rounded-[4px] bg-[#1b1a18] text-[#f8f6f2] text-[12px] font-medium items-center gap-1 hover:bg-[#33302b] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            {isImporting ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Importing</span>
              </>
            ) : (
              <>
                <span>Import</span>
                <ArrowRight className="w-3 h-3" />
              </>
            )}
          </button>
        </div>

        {/* Row 2 on mobile: Import / Sample / Paste / Enter key (or Studio) neatly fit within 390px */}
        <div className="w-full lg:w-auto lg:ml-auto flex items-center gap-1.5 shrink-0 min-w-0">
          <button
            id="url-import-submit"
            type="submit"
            disabled={isImporting || !urlValue.trim()}
            className="lg:hidden flex-1 h-8 px-2 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[11.5px] sm:text-[12px] font-medium inline-flex items-center justify-center gap-1 hover:bg-[#33302b] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer min-w-0"
          >
            {isImporting ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                <span className="truncate">Loading</span>
              </>
            ) : (
              <>
                <span className="truncate">Import</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </>
            )}
          </button>

          <button
            id="try-sample-essay-btn"
            type="button"
            onClick={onTrySample}
            className={`flex-1 lg:flex-none h-8 px-2 lg:px-2.5 rounded-md text-[11.5px] sm:text-[12px] font-medium inline-flex items-center justify-center gap-1 lg:gap-1.5 border transition-colors cursor-pointer min-w-0 ${
              isSampleLoaded && activeMode === 'import'
                ? 'bg-[#ebe5da] border-[#cfc7b9] text-[#1b1a18]'
                : 'bg-transparent border-[#dad3c7] text-[#3d3933] hover:bg-[#efebe3]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#a34a32] shrink-0" />
            <span className="hidden lg:inline">Try Sample Essay</span>
            <span className="lg:hidden truncate">Sample</span>
          </button>

          <button
            id="paste-text-tab-btn"
            type="button"
            onClick={() => onModeChange(activeMode === 'paste' ? 'import' : 'paste')}
            className={`flex-1 lg:flex-none h-8 px-2 lg:px-2.5 rounded-md text-[11.5px] sm:text-[12px] font-medium inline-flex items-center justify-center gap-1 lg:gap-1.5 border transition-colors cursor-pointer min-w-0 ${
              activeMode === 'paste'
                ? 'bg-[#1b1a18] border-[#1b1a18] text-[#f8f6f2]'
                : 'bg-transparent border-[#dad3c7] text-[#3d3933] hover:bg-[#efebe3]'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Paste Text</span>
            <span className="lg:hidden truncate">Paste</span>
          </button>

          {!isStudio ? (
            <button
              id="topbar-enter-key-btn"
              type="button"
              onClick={onOpenUnlock}
              className="h-8 px-2 lg:px-2.5 rounded-md text-[11.5px] sm:text-[12px] font-medium inline-flex items-center justify-center gap-1 border border-[#dad3c7] text-[#3d3933] hover:bg-[#efebe3] hover:text-[#1b1a18] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#a34a32] shrink-0" />
              <span>Enter key</span>
            </button>
          ) : (
              <button
                id="topbar-studio-label-mobile"
                type="button"
                onClick={onOpenUnlock}
                title={
                  isPreviewMode
                    ? 'Studio Preview active — click to exit or enter a license key'
                    : 'View or remove Studio license'
                }
                className="lg:hidden h-8 px-2 rounded-md border border-[#d8cbb6] bg-[#f4efe6] text-[10px] tracking-[0.06em] uppercase text-[#a34a32] inline-flex items-center justify-center cursor-pointer shrink-0 whitespace-nowrap"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                {isPreviewMode ? 'Preview' : 'Studio'}
              </button>
          )}
        </div>
      </form>

      {/* Mobile-only import error directly underneath the top URL bar */}
      {importError && (
        <div
          id="mobile-import-error"
          role="alert"
          className="lg:hidden mt-2.5 px-3 py-2 rounded-md bg-[#fbf0ec] border border-[#e7c6bc] text-[#8f3822] text-[12px] leading-snug flex items-start justify-between gap-2.5"
        >
          <span className="min-w-0 break-words">{importError}</span>
          {onDismissImportError && (
            <button
              type="button"
              onClick={onDismissImportError}
              aria-label="Dismiss import error"
              className="p-0.5 text-[#8f3822]/80 hover:text-[#8f3822] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </header>
  );
};
