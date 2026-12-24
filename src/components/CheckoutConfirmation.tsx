import React from 'react';
import { Check, X } from 'lucide-react';

export const SUPPORT_EMAIL = 'swlee.dev.9511@gmail.com';

interface CheckoutConfirmationBodyProps {
  email?: string;
  onDismiss: () => void;
}

export const CheckoutConfirmationBody: React.FC<CheckoutConfirmationBodyProps> = ({
  email,
  onDismiss,
}) => (
  <div className="p-5 space-y-4">
    <div className="space-y-2.5 text-[13.5px] leading-[1.6] text-[#3d3830]">
      <p>
        Your Studio license key will be emailed to{' '}
        <span className="font-medium text-[#1b1a18] break-all">
          {email || 'your checkout email'}
        </span>{' '}
        within 24 hours.
      </p>
      <p>
        Once it arrives, open Folio Card and click &ldquo;Enter key&rdquo; in the top bar (or
        &ldquo;Enter license key&rdquo; on the homepage) to unlock Studio in this browser.
      </p>
      <p>
        Need help or didn&rsquo;t receive it? Email{' '}
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="text-[#a34a32] underline underline-offset-2 hover:text-[#7f3623] transition-colors"
        >
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </div>

    <div className="pt-1">
      <button
        type="button"
        onClick={onDismiss}
        className="w-full h-10 px-4 rounded-md bg-[#1b1a18] text-[#f8f6f2] text-[13px] font-medium hover:bg-[#2f2c27] transition-colors cursor-pointer"
      >
        Done
      </button>
    </div>
  </div>
);

interface CheckoutConfirmationModalProps {
  email?: string;
  onClose: () => void;
}

export const CheckoutConfirmationModal: React.FC<CheckoutConfirmationModalProps> = ({
  email,
  onClose,
}) => (
  <div
    className="fixed inset-0 z-50 bg-[#1b1a18]/35 backdrop-blur-[2px] flex items-center justify-center p-4"
    onClick={onClose}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-confirmation-title"
      className="w-full max-w-md bg-[#f8f6f2] border border-[#d6cfc3] rounded-lg shadow-[0_24px_60px_-16px_rgba(20,17,14,0.28)] overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#e5dfd5]">
        <h2
          id="checkout-confirmation-title"
          className="text-[22px] leading-tight text-[#1b1a18] flex items-center gap-2"
          style={{ fontFamily: "'Newsreader', Georgia, serif" }}
        >
          <Check className="w-4 h-4 text-[#2c6e49] shrink-0" />
          <span>Payment received</span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payment confirmation"
          className="p-1.5 rounded-md text-[#6d665c] hover:bg-[#ece6dc] hover:text-[#1b1a18] transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <CheckoutConfirmationBody email={email} onDismiss={onClose} />
    </div>
  </div>
);
