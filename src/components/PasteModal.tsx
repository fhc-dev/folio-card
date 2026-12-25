import React, { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { parsePastedWriting } from '../lib/textParser';
import type { ImportedEssay } from '../types/folio';

interface PasteModalProps {
  onClose: () => void;
  onParsed: (essay: ImportedEssay) => void;
}

const EXAMPLE_PASTE = `Good writing is usually subtraction in disguise.

Three habits that improve almost any draft:
1. Cut the throat-clearing first paragraph and start where the tension begins.
2. Replace vague adverbs with one specific image readers can picture immediately.
3. Read the final sentence aloud; if it trails off, move the strongest noun to the end.

> Clarity is not the opposite of depth. It is what lets difficult ideas travel further.`;

export const PasteModal: React.FC<PasteModalProps> = ({ onClose, onParsed }) => {
  const [rawText, setRawText] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [authorHandle, setAuthorHandle] = useState('');
  const [publication, setPublication] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim()) return;
    const essay = parsePastedWriting({ rawText, title, author, authorHandle, publication });
    if (essay.blocks.length === 0) return;
    onParsed(essay);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1b1a18]/35 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-modal-title"
        className="w-full max-w-2xl bg-[#f8f6f2] border border-[#d6cfc3] rounded-lg shadow-[0_24px_60px_-16px_rgba(20,17,14,0.28)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e5dfd5]">
          <div>
            <h2
              id="paste-modal-title"
              className="text-[20px] leading-none text-[#1b1a18]"
              style={{ fontFamily: "'Newsreader', Georgia, serif" }}
            >
              Paste Writing
            </h2>
            <p className="text-[12px] text-[#6d665c] mt-1">
              Ideal for paid Substack posts, Notes, drafts, or book passages. Your words stay verbatim.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paste modal"
            className="p-1.5 rounded-md text-[#6d665c] hover:bg-[#ece6dc] hover:text-[#1b1a18] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] mb-1">
                Author (optional)
              </span>
              <input
                id="paste-author-input"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Author name"
                className="w-full h-9 px-3 rounded-md bg-white border border-[#d9d2c6] text-[13px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] mb-1">
                Handle (optional)
              </span>
              <input
                id="paste-handle-input"
                type="text"
                value={authorHandle}
                onChange={(e) => setAuthorHandle(e.target.value)}
                placeholder="@handle"
                className="w-full h-9 px-3 rounded-md bg-white border border-[#d9d2c6] text-[13px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] mb-1">
                Publication (optional)
              </span>
              <input
                id="paste-publication-input"
                type="text"
                value={publication}
                onChange={(e) => setPublication(e.target.value)}
                placeholder="Substack / newsletter"
                className="w-full h-9 px-3 rounded-md bg-white border border-[#d9d2c6] text-[13px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] mb-1">
                Title (optional)
              </span>
              <input
                id="paste-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Essay title"
                className="w-full h-9 px-3 rounded-md bg-white border border-[#d9d2c6] text-[13px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
              />
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367]">
                Passage or full post
              </span>
              <button
                type="button"
                onClick={() => {
                  setRawText(EXAMPLE_PASTE);
                  if (!title) setTitle('Editing by Subtraction');
                  if (!author) setAuthor('Clara Bennett');
                  if (!publication) setPublication('Margins & Drafts');
                }}
                className="text-[11.5px] font-medium text-[#a34a32] hover:underline cursor-pointer"
              >
                Insert example text
              </button>
            </div>
            <textarea
              id="paste-textarea"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={9}
              placeholder={
                'Paste paragraphs, numbered lists (1. / 2. / 3.), bullets (- item), or > blockquotes.\nSeparate blocks with a blank line.'
              }
              className="w-full p-3.5 rounded-md bg-white border border-[#d9d2c6] text-[13.5px] leading-relaxed text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11.5px] text-[#7a7367]">
              Blank lines split blocks automatically.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-md text-[12.5px] font-medium text-[#5c574f] hover:bg-[#ece6dc] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="paste-submit-btn"
                type="submit"
                disabled={!rawText.trim()}
                className="h-9 px-4 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:bg-[#33302b] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <span>Load into Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
