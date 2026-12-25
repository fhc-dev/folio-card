import React, { useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import { getCheckoutMode, type CheckoutMode } from '../lib/checkoutMode';
import { CHECKOUT_LOAD_ERROR, openStudioCheckout } from '../lib/paddle';
import { CheckoutConfirmationBody, SUPPORT_EMAIL } from './CheckoutConfirmation';

interface UnlockDialogProps {
  isStudio: boolean;
  isPreviewMode?: boolean;
  checkoutMode?: CheckoutMode;
  onClose: () => void;
  onUnlock: (key: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  onRemoveLicense: () => void;
  onEnablePreview?: () => void;
  onExitPreview?: () => void;
}

export const UnlockDialog: React.FC<UnlockDialogProps> = ({
  isStudio,
  isPreviewMode = false,
  checkoutMode = getCheckoutMode(),
  onClose,
  onUnlock,
  onRemoveLicense,
  onEnablePreview,
  onExitPreview,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isOpeningCheckout, setIsOpeningCheckout] = useState(false);
  const [confirmedCheckout, setConfirmedCheckout] = useState<{ email?: string } | null>(null);

  const isDemoMode = checkoutMode !== 'paddle';

  const handleGetLicense = async () => {
    if (isDemoMode) return;
    setCheckoutError(null);
    setIsOpeningCheckout(true);
    try {
      await openStudioCheckout({
        onCheckoutCompleted: (details) => {
          setConfirmedCheckout(details);
        },
      });
    } catch {
      setCheckoutError(CHECKOUT_LOAD_ERROR);
    } finally {
      setIsOpeningCheckout(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    if (!keyInput.trim()) {
      setError('Paste your license key first.');
      return;
    }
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
              {confirmedCheckout ? (
                <>
                  <Check className="w-4 h-4 text-[#2c6e49] shrink-0" />
                  <span>Payment received</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-[#a34a32] shrink-0" />
                  <span>Studio license</span>
                </>
              )}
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

        {confirmedCheckout ? (
          <CheckoutConfirmationBody email={confirmedCheckout.email} onDismiss={onClose} />
        ) : (
          <div className="p-5 space-y-4">
            {!isStudio ? (
              <>
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <label
                      htmlFor="license-key-input"
                      className="block text-[11px] font-medium uppercase tracking-[0.08em] text-[#7a7367] mb-1"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      License key
                    </label>
                    <p className="text-[12.5px] leading-[1.5] text-[#5c574f] mb-2.5">
                      Paste the key from your purchase email to unlock Studio in this browser.
                    </p>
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

                  <button
                    id="unlock-submit-btn"
                    type="submit"
                    disabled={isChecking}
                    className="w-full h-10 px-4 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium hover:bg-[#2f2c27] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    Unlock
                  </button>
                </form>

                {isDemoMode ? (
                  <div className="pt-4 border-t border-[#e5dfd5] space-y-2.5">
                    <p
                      className="text-[11px] uppercase tracking-[0.08em] text-[#7a7367]"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      Portfolio preview
                    </p>
                    <p className="text-[12.5px] leading-[1.55] text-[#5c574f]">
                      Live checkout is currently paused for portfolio preview. Enable Studio
                      features for this browser session only—no payment or fake license key is
                      stored.
                    </p>
                    <button
                      id="unlock-enable-preview-btn"
                      type="button"
                      onClick={() => {
                        onEnablePreview?.();
                        onClose();
                      }}
                      className="w-full h-10 px-4 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[13px] font-medium inline-flex items-center justify-center hover:bg-[#efebe3] transition-colors cursor-pointer"
                    >
                      Enable Studio Preview (this session)
                    </button>
                  </div>
                ) : (
                  <div className="pt-4 border-t border-[#e5dfd5] space-y-2.5">
                    <p className="text-[12px] font-medium text-[#7a7367]">
                      Don&rsquo;t have a key yet?
                    </p>
                    <button
                      id="unlock-get-license-btn"
                      type="button"
                      onClick={handleGetLicense}
                      disabled={isOpeningCheckout}
                      className="w-full h-10 px-4 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[13px] font-medium inline-flex items-center justify-center hover:bg-[#efebe3] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      Get a license — $49
                    </button>
                    {checkoutError && (
                      <p
                        id="unlock-checkout-error"
                        role="alert"
                        className="text-[12.5px] text-[#8f3822] leading-snug"
                      >
                        {checkoutError}
                      </p>
                    )}
                    <p className="text-[11.5px] leading-[1.5] text-[#7a7367]">
                      One-time payment · Key emailed within 24 hours · Support:{' '}
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="underline underline-offset-2 hover:text-[#1b1a18] transition-colors"
                      >
                        {SUPPORT_EMAIL}
                      </a>
                    </p>
                  </div>
                )}
              </>
            ) : isPreviewMode ? (
              <div className="space-y-3 pt-1">
                <p className="text-[13.5px] leading-[1.58] text-[#4c473f]">
                  Studio Preview unlocks all 5 editorial presets, the brand kit, all-sizes export,
                  and card-set export for this browser session only.
                </p>
                <div className="px-3 py-2.5 rounded-md bg-[#f4efe6] border border-[#d8d0c2] text-[13px] text-[#2f2c27]">
                  Studio Preview is active in this tab. No license key is saved to localStorage.
                </div>
                <button
                  id="exit-preview-btn"
                  type="button"
                  onClick={() => {
                    onExitPreview?.();
                    onClose();
                  }}
                  className="w-full h-10 px-4 rounded-md bg-white border border-[#cfc7b9] text-[#1b1a18] text-[13px] font-medium hover:bg-[#efebe3] transition-colors cursor-pointer"
                >
                  Exit preview mode
                </button>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <p className="text-[13.5px] leading-[1.58] text-[#4c473f]">
                  One payment, no subscription. Unlocks all 5 editorial presets, the brand kit,
                  remembered defaults, all-sizes export, and card-set export.
                </p>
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
              {isPreviewMode
                ? 'Preview state lives in sessionStorage and clears when this tab closes.'
                : 'Your key is stored in this browser only. Folio Card has no accounts.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
