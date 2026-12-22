import React, { useState } from 'react';
import { ArrowRight, BookOpen, ClipboardPaste, Link2, Loader2 } from 'lucide-react';

interface TopBarProps {
  activeMode: 'import' | 'paste';
  onModeChange: (mode: 'import' | 'paste') => void;
  onImportUrl: (url: string) => void;
  onTrySample: () => void;
  isImporting: boolean;
  isSampleLoaded: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeMode,
  onModeChange,
  onImportUrl,
  onTrySample,
  isImporting,
  isSampleLoaded,
}) => {
  const [urlValue, setUrlValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlValue.trim();
    if (!trimmed) return;
    onImportUrl(trimmed);
  };

  return (
    <header className="h-14 shrink-0 border-b border-[#dfd9cf] bg-[#f8f6f2] px-4 flex items-center justify-between gap-3 z-30">
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 shrink-0">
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
            style={{ fontFamily: "'Gambarino', Georgia, serif" }}
          >
            Folio Card
          </h1>
          <span
            className="hidden sm:inline text-[10px] tracking-[0.06em] uppercase text-[#8a8377]"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            v0.1
          </span>
        </div>
      </div>

      {/* Center URL input bar */}
      <form
        onSubmit={handleSubmit}
        className="flex-1 max-w-xl flex items-center gap-1.5 bg-[#f1ede6] border border-[#dad3c7] focus-within:border-[#1b1a18]/50 focus-within:bg-white rounded-md pl-2.5 pr-1 h-9 transition-colors"
      >
        <Link2 className="w-3.5 h-3.5 text-[#8a8377] shrink-0" />
        <input
          id="url-import-input"
          type="text"
          value={urlValue}
          onChange={(e) => setUrlValue(e.target.value)}
          placeholder="Paste Substack post, Note, Ghost, or blog URL…"
          aria-label="Article URL to import"
          className="flex-1 bg-transparent text-[13px] text-[#1b1a18] placeholder:text-[#8a8377] outline-none min-w-0"
        />
        <button
          id="url-import-submit"
          type="submit"
          disabled={isImporting || !urlValue.trim()}
          className="h-7 px-2.5 rounded-[4px] bg-[#1b1a18] text-[#f8f6f2] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[#33302b] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
        >
          {isImporting ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span className="hidden sm:inline">Importing</span>
            </>
          ) : (
            <>
              <span className="hidden sm:inline">Import</span>
              <ArrowRight className="w-3 h-3" />
            </>
          )}
        </button>
      </form>

      {/* Right actions: Try Sample Essay + Paste Text tab */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          id="try-sample-essay-btn"
          type="button"
          onClick={onTrySample}
          className={`h-8 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
            isSampleLoaded && activeMode === 'import'
              ? 'bg-[#ebe5da] border-[#cfc7b9] text-[#1b1a18]'
              : 'bg-transparent border-[#dad3c7] text-[#3d3933] hover:bg-[#efebe3]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 text-[#a34a32]" />
          <span className="hidden md:inline">Try Sample Essay</span>
          <span className="md:hidden">Sample</span>
        </button>

        <button
          id="paste-text-tab-btn"
          type="button"
          onClick={() => onModeChange(activeMode === 'paste' ? 'import' : 'paste')}
          className={`h-8 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
            activeMode === 'paste'
              ? 'bg-[#1b1a18] border-[#1b1a18] text-[#f8f6f2]'
              : 'bg-transparent border-[#dad3c7] text-[#3d3933] hover:bg-[#efebe3]'
          }`}
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Paste Text</span>
        </button>
      </div>
    </header>
  );
};
