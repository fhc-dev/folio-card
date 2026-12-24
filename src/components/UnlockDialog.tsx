import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { CHECKOUT_LOAD_ERROR, openStudioCheckout } from '../lib/paddle';

interface UnlockDialogProps {
  isStudio: boolean;
  onClose: () => void;
  onUnlock: (key: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  onRemoveLicense: () => void;
}

export const UnlockDialog: React.FC<UnlockDialogProps> = ({
  isStudio,
  onClose,
  onUnlock,
  onRemoveLicense,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isOpeningCheckout, setIsOpeningCheckout] = useState(false);

  const handleGetLicense = async () => {
    setError(null);
    setIsOpeningCheckout(true);
    try {
      await openStudioCheckout();
    } catch {
      setError(CHECKOUT_LOAD_ERROR);
    } finally {
      setIsOpeningCheckout(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsChecking(true);
    try {
      const result = await onUnlock(keyInput);
      if (result.ok) {
        setKeyInput('');
        onClose();
      } else {
        setError(result.message);
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1b1a18]/35 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-dialog-title"
        className="w-full max-w-md bg-[#f8f6f2] border border-[#d6cfc3] rounded-lg shadow-[0_24px_60px_-16px_rgba(20,17,14,0.28)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#e5dfd5]">
          <div className="min-w-0">
            <h2
              id="unlock-dialog-title"
              className="text-[22px] leading-tight text-[#1b1a18] flex items-center gap-2"
              style={{ fontFamily: "'Newsreader', Georgia, serif" }}
            >
              <Lock className="w-4 h-4 text-[#a34a32] shrink-0" />
              <span>Studio license</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio license dialog"
            className="p-1.5 rounded-md text-[#6d665c] hover:bg-[#ece6dc] hover:text-[#1b1a18] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[13.5px] leading-[1.58] text-[#4c473f]">
            One payment, no subscription. Unlocks the Book Excerpt and Photo presets, the brand kit,
            remembered defaults, all-sizes export, and card-set export.
          </p>

          {!isStudio ? (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="license-key-input"
                  className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] mb-1.5"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  License key
                </label>
                <input
                  id="license-key-input"
                  type="text"
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="FOLIO-1...."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full h-10 px-3 rounded-md bg-white border border-[#d6cfc3] text-[12.5px] text-[#1b1a18] placeholder:text-[#9c9487] focus:border-[#1b1a18]/50 outline-none"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                />
              </div>

              {error && (
                <p
                  id="unlock-dialog-error"
                  role="alert"
                  className="text-[12.5px] text-[#8f3822] leading-snug"
                >
                  {error}
                </p>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                <button
                  id="unlock-submit-btn"
                  type="submit"
                  disabled={isChecking}
                  className="sm:flex-1 h-10 px-4 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium hover:bg-[#2f2c27] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                >
                  Unlock
                </button>
                <button
                  id="unlock-get-license-btn"
                  type="button"
                  onClick={handleGetLicense}
                  disabled={isOpeningCheckout}
                  className="h-10 px-4 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[13px] font-medium inline-flex items-center justify-center hover:bg-[#efebe3] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                >
                  Get a license
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="px-3 py-2.5 rounded-md bg-[#f4efe6] border border-[#d8d0c2] text-[13px] text-[#2f2c27]">
                Studio is active in this browser.
              </div>
              <button
                id="remove-license-btn"
                type="button"
                onClick={() => {
                  onRemoveLicense();
                  onClose();
                }}
                className="w-full h-10 px-4 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[13px] font-medium hover:bg-[#efebe3] transition-colors cursor-pointer"
              >
                Remove license from this browser
              </button>
            </div>
          )}

          <p className="pt-3 border-t border-[#e5dfd5] text-[11.5px] leading-snug text-[#7a7367]">
            Your key is stored in this browser only. Folio Card has no accounts.
          </p>
        </div>
      </div>
    </div>
  );
};
