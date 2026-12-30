import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import {
  PLATFORM_LIMITS,
  buildAltText,
  buildPostText,
  buildShareIntentUrl,
  countPostChars,
  type PostPlatform,
  type PostSelectionInput,
} from '../lib/postText';
import type { ImportedEssay } from '../types/folio';

interface CaptionPanelProps {
  essay: ImportedEssay;
  selection: PostSelectionInput;
  layoutLabel?: string;
  disabled?: boolean;
}

const PLATFORM_OPTIONS: Array<{ id: PostPlatform; label: string }> = [
  { id: 'x', label: 'X' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'threads', label: 'Threads' },
  { id: 'generic', label: 'Generic' },
];

export const CaptionPanel: React.FC<CaptionPanelProps> = ({
  essay,
  selection,
  layoutLabel,
  disabled = false,
}) => {
  const [platform, setPlatform] = useState<PostPlatform>('x');
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [copiedAlt, setCopiedAlt] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const caption = useMemo(
    () => buildPostText(essay, selection, platform),
    [essay, platform, selection]
  );
  const altText = useMemo(
    () => buildAltText(essay, selection, layoutLabel),
    [essay, layoutLabel, selection]
  );
  const charCount = useMemo(
    () => countPostChars(caption, platform),
    [caption, platform]
  );
  const limit = PLATFORM_LIMITS[platform];
  const showHardLimit = platform === 'x' || platform === 'threads';

  const copyText = async (value: string, kind: 'caption' | 'alt') => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(value);
      if (kind === 'caption') {
        setCopiedCaption(true);
        setTimeout(() => setCopiedCaption(false), 2000);
      } else {
        setCopiedAlt(true);
        setTimeout(() => setCopiedAlt(false), 2000);
      }
    } catch {
      setCopyError('Could not copy text to clipboard.');
    }
  };

  const xUrl = buildShareIntentUrl('x', buildPostText(essay, selection, 'x'), essay.sourceUrl);
  const linkedInUrl = buildShareIntentUrl(
    'linkedin',
    buildPostText(essay, selection, 'linkedin'),
    essay.sourceUrl
  );
  const threadsUrl = buildShareIntentUrl(
    'threads',
    buildPostText(essay, selection, 'threads'),
    essay.sourceUrl
  );
  const hasPublicUrl = /^https?:\/\//i.test(essay.sourceUrl.trim());

  return (
    <section
      id="caption-panel"
      aria-labelledby="caption-panel-heading"
      className="pt-1 border-t border-[#e5dfd5] space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2 mt-3.5">
        <h3
          id="caption-panel-heading"
          className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5c574f]"
        >
          Caption
        </h3>
        <span
          className={`text-[12px] tabular-nums ${
            showHardLimit && charCount > limit ? 'text-[#8f3822] font-medium' : 'text-[#635d53]'
          }`}
          style={{ fontFamily: "'JetBrains Mono', monospace" }}
        >
          {showHardLimit ? `${charCount}/${limit}` : `${charCount} chars`}
        </span>
      </div>

      {/* Platform selector */}
      <div
        role="group"
        aria-label="Caption platform"
        className="grid grid-cols-4 gap-1 bg-[#efebe3] p-1 rounded-md border border-[#e0d9cc]"
      >
        {PLATFORM_OPTIONS.map((opt) => {
          const active = opt.id === platform;
          return (
            <button
              key={opt.id}
              id={`caption-platform-${opt.id}`}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => setPlatform(opt.id)}
              className={`h-7 px-1 rounded-[4px] text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 ${
                disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
              } ${
                active
                  ? 'bg-white text-[#1b1a18] shadow-[0_1px_2px_rgba(27,26,24,0.1)]'
                  : 'text-[#5c574f] hover:text-[#1b1a18]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Read-only preview */}
      <textarea
        id="caption-preview-text"
        readOnly
        aria-label="Post caption preview"
        value={caption}
        rows={7}
        className="w-full p-2.5 rounded-md bg-white border border-[#d6cfc3] text-[12px] leading-[1.5] text-[#1b1a18] resize-none focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1"
      />

      {/* Copy buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          id="copy-caption-btn"
          type="button"
          disabled={disabled}
          onClick={() => void copyText(caption, 'caption')}
          className="h-8 px-2.5 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#efebe3] disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1"
        >
          {copiedCaption ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#2c6e49] shrink-0" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copy caption</span>
            </>
          )}
        </button>

        <button
          id="copy-alt-text-btn"
          type="button"
          disabled={disabled}
          title={altText}
          onClick={() => void copyText(altText, 'alt')}
          className="h-8 px-2.5 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#efebe3] disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1"
        >
          {copiedAlt ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#2c6e49] shrink-0" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copy alt text</span>
            </>
          )}
        </button>
      </div>

      {/* Public web share-intent links */}
      <div className="flex flex-wrap items-center gap-1.5">
        <a
          id="open-in-x-link"
          href={xUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-w-[82px] h-8 px-2 rounded-md bg-[#f1ede5] border border-[#d6cfc3] text-[12px] font-medium text-[#1b1a18] inline-flex items-center justify-center gap-1 hover:bg-[#e7e0d4] transition-colors focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 whitespace-nowrap"
        >
          <span>Open in X</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
        {hasPublicUrl && (
          <a
            id="open-in-linkedin-link"
            href={linkedInUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[104px] h-8 px-2 rounded-md bg-[#f1ede5] border border-[#d6cfc3] text-[12px] font-medium text-[#1b1a18] inline-flex items-center justify-center gap-1 hover:bg-[#e7e0d4] transition-colors focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 whitespace-nowrap"
          >
            <span>Open in LinkedIn</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        )}
        <a
          id="open-in-threads-link"
          href={threadsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-w-[104px] h-8 px-2 rounded-md bg-[#f1ede5] border border-[#d6cfc3] text-[12px] font-medium text-[#1b1a18] inline-flex items-center justify-center gap-1 hover:bg-[#e7e0d4] transition-colors focus-visible:outline-2 focus-visible:outline-[#a34a32] focus-visible:outline-offset-1 whitespace-nowrap"
        >
          <span>Open in Threads</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      </div>

      <p className="text-[12px] leading-snug text-[#5c574f]">
        Paste the exported image into your post after copying the caption.
      </p>

      {copyError && (
        <p role="alert" className="text-[12px] leading-snug text-[#8f3822]">
          {copyError}
        </p>
      )}
    </section>
  );
};
