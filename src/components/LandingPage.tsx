import React, { useState } from 'react';
import { ArrowRight, Link2 } from 'lucide-react';
import { getCheckoutMode, saveStudioPreview, type CheckoutMode } from '../lib/checkoutMode';
import { CHECKOUT_LOAD_ERROR, openStudioCheckout } from '../lib/paddle';
import { isStudioPreset } from '../lib/entitlements';
import type { PresetId } from '../types/folio';
import { CheckoutConfirmationModal, SUPPORT_EMAIL } from './CheckoutConfirmation';

interface PresetSpecimen {
  id: PresetId;
  name: string;
  ratio: string;
  source: string;
  src: string;
  alt: string;
  width: number;
  height: number;
}

const HERO_DEMO = {
  publication: 'Commonplace Dispatch',
  essayTitle: 'Notes on Building Things That Hold Up',
  pickedParagraph:
    'The best software feels less like a cockpit and more like a well-lit room with a single good chair and a quiet table.',
  followingParagraph:
    'When you strip away the urgency of growth dashboards, most creative tools share one stubborn problem: they shout louder than the work sitting inside them. Writers do not need confetti. They need daylight, paper grain, and edges that know when to disappear.',
  card16x9: {
    src: '/landing/hero-photo-sample-16x9.webp',
    alt: 'Photo + Cover Palette 16:9 card showing the cover and exact picked pull quote with highlighted phrase from Notes on Building Things That Hold Up at Commonplace Dispatch by Hannah Lindqvist',
    width: 2400,
    height: 1350,
  },
  card1x1: {
    src: '/landing/hero-photo-sample-1x1.webp',
    alt: 'Photo + Cover Palette 1:1 card showing the cover and exact picked pull quote with highlighted phrase from Notes on Building Things That Hold Up at Commonplace Dispatch by Hannah Lindqvist',
    width: 2160,
    height: 2160,
  },
};

// Deterministic rough hand-drawn deeper-ochre (#CC9433) highlighter stroke rendered inline
const OCHRE_ROUGH_HIGHLIGHT = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 40" preserveAspectRatio="none"><path d="M1.8 4.8 Q 60 2.0, 120 4.2 T 238.2 3.6 L 239.1 35.8 Q 178 38.0, 118 35.9 T 1.1 36.6 Z" fill="#CC9433" fill-opacity="0.78"/><path d="M0.6 7.8 Q 82 5.2, 162 7.2 T 239.4 6.4 L 237.8 34.4 Q 160 36.2, 86 34.0 T 2.0 35.0 Z" fill="#CC9433" fill-opacity="0.4"/></svg>'
)}")`;

const PRESET_SPECIMENS: Record<string, PresetSpecimen> = {
  photo: {
    id: 'photo-palette',
    name: 'Photo + Cover Palette',
    ratio: '16:9',
    source: 'Commonplace Dispatch',
    src: '/landing/gallery-photo-sample-16x9.webp',
    alt: 'Photo + Cover Palette 16:9 card showing the cover and pull quote from Notes on Building Things That Hold Up by Hannah Lindqvist at Commonplace Dispatch',
    width: 1200,
    height: 675,
  },
  paper: {
    id: 'editorial-paper',
    name: 'Editorial Paper',
    ratio: '1:1',
    source: 'Commonplace Dispatch',
    src: '/landing/gallery-editorial-paper-sample-1x1.webp',
    alt: 'Editorial Paper 1:1 card showing a paragraph about craft and restraint from Notes on Building Things That Hold Up by Hannah Lindqvist at Commonplace Dispatch',
    width: 1080,
    height: 1080,
  },
  excerpt: {
    id: 'book-excerpt',
    name: 'Highlighted Book Excerpt',
    ratio: '4:5',
    source: 'Commonplace Dispatch',
    src: '/landing/gallery-book-excerpt-sample-4x5.webp',
    alt: 'Highlighted Book Excerpt 4:5 card showing the pull quote with highlighted phrase from Notes on Building Things That Hold Up by Hannah Lindqvist at Commonplace Dispatch',
    width: 1000,
    height: 1250,
  },
  dark: {
    id: 'dark-tech-minimal',
    name: 'Dark Tech Minimal',
    ratio: '1:1',
    source: 'Commonplace Dispatch',
    src: '/landing/gallery-dark-sample-1x1.webp',
    alt: 'Dark Tech Minimal 1:1 card showing the opening paragraph from Notes on Building Things That Hold Up by Hannah Lindqvist at Commonplace Dispatch',
    width: 1080,
    height: 1080,
  },
  list: {
    id: 'list-framework',
    name: 'List / Framework Card',
    ratio: '4:5',
    source: 'Commonplace Dispatch',
    src: '/landing/gallery-list-sample-4x5.webp',
    alt: 'List / Framework 4:5 card showing four numbered points from Notes on Building Things That Hold Up by Hannah Lindqvist at Commonplace Dispatch',
    width: 1000,
    height: 1250,
  },
};

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Paste a link (or paste text)',
    detail:
      'Drop in a Substack essay, Note, Ghost post, or blog URL. For drafts or paid posts, switch to Paste Text.',
    visual: {
      src: '/landing/step-01-import.webp',
      alt: 'Folio Card studio URL field with an example essay link and Import, Sample, and Paste controls',
      width: 640,
      height: 141,
    },
  },
  {
    number: '02',
    title: 'Pick a passage or list',
    detail:
      'Choose a paragraph, pull quote, or numbered list from the essay. Click any word to mark it with a hand-drawn highlight.',
    visual: {
      src: '/landing/step-02-picker.webp',
      alt: 'Folio Card block picker showing filter tabs and a selected pull quote card',
      width: 580,
      height: 341,
    },
  },
  {
    number: '03',
    title: 'Export PNG in 1:1, 16:9, 4:5',
    detail:
      'Download a crisp 2x PNG sized for Substack Notes, X, or LinkedIn — or copy the image directly to your clipboard.',
    visual: {
      src: '/landing/step-03-format.webp',
      alt: 'Folio Card format selector showing 1:1 Notes, 16:9 X, and 4:5 LinkedIn options at 2160 by 2160 pixels',
      width: 574,
      height: 180,
    },
  },
];

const PRINCIPLES = [
  {
    label: 'Verbatim',
    statement: 'No rewriting. Folio Card never summarizes or rephrases your text.',
  },
  {
    label: 'Direct',
    statement: 'No account needed.',
  },
  {
    label: 'Output',
    statement: 'Crisp 2x PNG, and copy image to clipboard.',
  },
];

const FREE_TIER_ITEMS = [
  'Substack URL import and paste mode',
  'Editorial Paper preset (full 2160px PNG, no watermark)',
  '1:1, 16:9, and 4:5 ratios',
  'Word-level hand-drawn highlights',
  'Combine passages and toggle card details',
  '2x PNG export and copy image',
];

const STUDIO_TIER_ITEMS = [
  'Everything in Free',
  'All 5 presets (Photo + Cover Palette, Book Excerpt, Dark Tech Minimal, List / Framework)',
  'Brand kit for name, handle, publication, and accent',
  'Remembers your preferred size and style defaults',
  'Export all 3 sizes and card sets as a zip',
];

function BrandMark() {
  return (
    <span className="flex items-center gap-2.5 shrink-0">
      <span className="w-7 h-7 rounded-[5px] bg-[#1b1a18] flex items-center justify-center shadow-xs">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="1.5" stroke="#F4EFE6" strokeWidth="1.6" />
          <path
            d="M8 9.5h8M8 13h5.5M8 16.5h3.5"
            stroke="#E9C44A"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span
        className="text-[19px] leading-none text-[#1b1a18] tracking-[-0.02em]"
        style={{ fontFamily: "'Newsreader', Georgia, serif" }}
      >
        Folio Card
      </span>
    </span>
  );
}

function SpecimenPlate({
  specimen,
  className = '',
}: {
  specimen: PresetSpecimen;
  className?: string;
}) {
  return (
    <figure className={className}>
      <div className="card-print-shadow rounded-[3px] overflow-hidden bg-[#f8f6f2]">
        <img
          src={specimen.src}
          alt={specimen.alt}
          width={specimen.width}
          height={specimen.height}
          loading="lazy"
          decoding="async"
          className="block w-full h-auto"
        />
      </div>
      <figcaption className="mt-3.5 pt-2.5 border-t border-[#d8d1c5] flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span className="text-[14px] font-medium text-[#1b1a18] tracking-[-0.01em]">
            {specimen.name}
          </span>
          {isStudioPreset(specimen.id) && (
            <span
              className="px-1.5 py-[3px] rounded-[3px] border border-[#d8cbb6] bg-[#f4efe6] text-[9.5px] leading-none uppercase tracking-[0.07em] text-[#a34a32]"
              style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
            >
              Studio
            </span>
          )}
        </span>
        <span
          className="text-[10.5px] text-[#706a60] tracking-[0.03em] uppercase tabular-nums whitespace-nowrap"
          style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
        >
          {specimen.ratio} · {specimen.source}
        </span>
      </figcaption>
    </figure>
  );
}

export interface LandingPageProps {
  checkoutMode?: CheckoutMode;
}

export function LandingPage({ checkoutMode = getCheckoutMode() }: LandingPageProps) {
  const [urlValue, setUrlValue] = useState('');
  const [isOpeningCheckout, setIsOpeningCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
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

  const handleEnablePreview = () => {
    saveStudioPreview(true);
    window.location.assign('/app');
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlValue.trim();
    if (!trimmed) {
      window.location.assign('/app');
      return;
    }
    window.location.assign(`/app?url=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="min-h-screen w-full bg-[#ece8e1] text-[#1b1a18] relative overflow-x-hidden">
      {/* Subtle archival paper grain texture over the entire page */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.032] z-0"
      >
        <filter id="landing-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.78"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#landing-grain)" />
      </svg>

      {/* Top header */}
      <header className="relative z-20 border-b border-[#dfd9cf] bg-[#f8f6f2]/95">
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 h-14 flex items-center justify-between gap-4">
          <a href="/" className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a34a32] rounded-sm">
            <BrandMark />
          </a>
          <div className="flex items-center gap-5 shrink-0">
            <a
              href="/#pricing"
              className="text-[13px] font-medium text-[#5c574f] hover:text-[#1b1a18] transition-colors shrink-0"
            >
              Pricing
            </a>
            <a
              href="/app"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#1b1a18] hover:text-[#a34a32] transition-colors shrink-0"
            >
              <span>Open studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero section on the archival drafting table */}
        <section className="studio-stage border-b border-[#dfd9cf]">
          <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-10 xl:px-[72px] pt-2.5 sm:pt-3.5 pb-0 lg:pb-11">
            {/* Folio line */}
            <div
              className="pb-2.5 sm:pb-3 border-b border-[#d8d1c5] flex items-center justify-between gap-3 text-[10px] sm:text-[11px] uppercase tracking-[0.09em] text-[#706a60]"
              style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
            >
              <span className="truncate">Quote and list cards</span>
              <span className="hidden sm:inline text-[#a34a32] shrink-0">For Substack writers</span>
              <span className="shrink-0 tabular-nums">Notes · X · LinkedIn</span>
            </div>

            {/* Headline & import form row */}
            <div className="pt-4 pb-4 sm:pt-9 sm:pb-8 lg:pt-9 lg:pb-8 border-b border-[#d8d1c5] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 sm:gap-6 lg:gap-10">
              <div className="min-w-0">
                <h1
                  className="text-[37px] sm:text-[52px] lg:text-[54px] xl:text-[62px] font-normal leading-[1.03] tracking-[-0.025em] text-[#1b1a18]"
                  style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                >
                  The sentences you pick
                  <br />
                  become the card.
                </h1>
                <p className="mt-2 sm:mt-3 text-[14.5px] sm:text-[16px] leading-[1.45] text-[#555048]">
                  Your words stay exactly as you wrote them.
                </p>
              </div>

              <div className="w-full lg:w-[390px] xl:w-[468px] shrink-0">
                <form
                  onSubmit={handleImportSubmit}
                  className="flex flex-row items-center gap-2 sm:gap-2.5"
                >
                  <label htmlFor="hero-url-input" className="sr-only">
                    Substack or blog article URL
                  </label>
                  <div className="flex-1 flex items-center gap-2 bg-[#f8f6f2] border border-[#d6cfc3] focus-within:border-[#1b1a18]/60 rounded-[6px] pl-3 pr-2.5 h-10 sm:h-11 transition-colors min-w-0">
                    <Link2 className="w-4 h-4 text-[#8a8377] shrink-0" />
                    <input
                      id="hero-url-input"
                      type="text"
                      inputMode="url"
                      value={urlValue}
                      onChange={(e) => setUrlValue(e.target.value)}
                      placeholder="yourname.substack.com/p/..."
                      className="w-full bg-transparent text-[13.5px] sm:text-[14px] text-[#1b1a18] placeholder:text-[#8a8377] outline-none min-w-0"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-10 sm:h-11 px-4 sm:px-5 rounded-[6px] bg-[#1b1a18] text-[#f8f6f2] text-[13.5px] sm:text-[14px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#322f2a] transition-colors cursor-pointer shrink-0"
                  >
                    <span>Import</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </form>

                {/* Shown on desktop/tablet; hidden on narrow mobile so the full square card quote sits on the first 390x844 screen */}
                <div className="hidden sm:flex mt-3.5 flex-wrap items-center gap-4">
                  <a
                    href="/app"
                    className="h-9 px-4 rounded-[6px] bg-[#f8f6f2] border border-[#c9c1b3] text-[13px] font-medium text-[#1b1a18] hover:bg-[#efebe3] hover:border-[#b3aa9a] transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <span>Try sample essay</span>
                  </a>
                  <span
                    className="text-[11px] uppercase tracking-[0.06em] text-[#7a746a] tabular-nums"
                    style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                  >
                    1:1 · 16:9 · 4:5
                  </span>
                </div>
              </div>
            </div>

            {/* Desktop manuscript-to-card demonstration (1024px and up) */}
            <div className="hidden lg:grid lg:grid-cols-[minmax(340px,35.11%)_1px_minmax(0,1fr)] lg:gap-x-[18px] pt-8 xl:pt-9 items-stretch">
              {/* Left column: manuscript */}
              <div className="flex flex-col justify-between min-w-0">
                <div>
                  <div className="h-px w-full bg-[#1b1a18] mb-3" aria-hidden="true" />
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span
                      className="text-[10.5px] uppercase tracking-[0.09em] text-[#a34a32] shrink-0"
                      style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                    >
                      {HERO_DEMO.publication}
                    </span>
                    <span
                      className="italic text-[17px] xl:text-[18.5px] leading-[1.2] text-[#1b1a18]"
                      style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                    >
                      {HERO_DEMO.essayTitle}
                    </span>
                  </div>

                  <p
                    className="mt-3.5 xl:mt-4 text-[18.5px] xl:text-[21px] leading-[1.42] text-[#1b1a18]"
                    style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                  >
                    <span
                      className="px-[0.14em] py-[0.08em] -mx-[0.14em] rounded-[2px]"
                      style={{
                        backgroundImage: OCHRE_ROUGH_HIGHLIGHT,
                        backgroundSize: '100% 100%',
                        backgroundRepeat: 'no-repeat',
                        boxDecorationBreak: 'clone',
                        WebkitBoxDecorationBreak: 'clone',
                      }}
                    >
                      {HERO_DEMO.pickedParagraph}
                    </span>
                  </p>

                  <p
                    className="mt-3.5 xl:mt-4 text-[18.5px] xl:text-[21px] leading-[1.62] text-[#6f695f]"
                    style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                  >
                    {HERO_DEMO.followingParagraph}
                  </p>
                </div>

                <div className="mt-4 pt-2 flex items-baseline justify-between gap-3">
                  <span className="text-[12.5px] font-medium text-[#1b1a18] whitespace-nowrap">
                    The essay
                  </span>
                  <span
                    className="text-[10px] uppercase tracking-[0.06em] text-[#706a60] shrink-0 whitespace-nowrap"
                    style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                  >
                    One paragraph picked
                  </span>
                </div>
              </div>

              {/* Vertical hairline divider */}
              <div className="bg-[#d8d1c5] w-px self-stretch" aria-hidden="true" />

              {/* Right column: real 16:9 warm Photo + Cover Palette export */}
              <div className="flex flex-col justify-between min-w-0">
                <div className="card-print-shadow rounded-[3px] overflow-hidden bg-[#26231f]">
                  <img
                    src={HERO_DEMO.card16x9.src}
                    alt={HERO_DEMO.card16x9.alt}
                    width={HERO_DEMO.card16x9.width}
                    height={HERO_DEMO.card16x9.height}
                    decoding="async"
                    className="block w-full h-auto"
                  />
                </div>

                <div className="mt-4 pt-2 flex items-baseline justify-between gap-3">
                  <span className="text-[12.5px] font-medium text-[#1b1a18] whitespace-nowrap">
                    The card · Photo card
                  </span>
                  <span
                    className="text-[10px] uppercase tracking-[0.06em] text-[#706a60] tabular-nums shrink-0 whitespace-nowrap"
                    style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                  >
                    16:9 · {HERO_DEMO.publication}
                  </span>
                </div>
              </div>
            </div>

            {/* Stacked mobile and tablet layout (below 1024px) */}
            <div className="lg:hidden pt-3 sm:pt-6">
              <div className="h-px w-full bg-[#1b1a18] mb-2.5" aria-hidden="true" />
              <p
                className="text-[10px] sm:text-[10.5px] uppercase tracking-[0.09em] text-[#a34a32]"
                style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
              >
                {HERO_DEMO.publication}
              </p>
              <p
                className="mt-1 italic text-[17px] sm:text-[19px] leading-[1.2] text-[#1b1a18]"
                style={{ fontFamily: "'Newsreader', Georgia, serif" }}
              >
                {HERO_DEMO.essayTitle}
              </p>
              <p
                className="mt-2.5 sm:mt-3 text-[15.5px] sm:text-[18.5px] leading-[1.46] text-[#1b1a18] max-w-[60ch]"
                style={{ fontFamily: "'Newsreader', Georgia, serif", textWrap: 'pretty' }}
              >
                <span
                  className="px-[0.12em] py-[0.08em] -mx-[0.12em] rounded-[2px]"
                  style={{
                    backgroundImage: OCHRE_ROUGH_HIGHLIGHT,
                    backgroundSize: '100% 100%',
                    backgroundRepeat: 'no-repeat',
                    boxDecorationBreak: 'clone',
                    WebkitBoxDecorationBreak: 'clone',
                  }}
                >
                  {HERO_DEMO.pickedParagraph}
                </span>
              </p>

              <div className="mt-4 sm:mt-6 -mx-5 sm:mx-0 overflow-hidden bg-[#26231f]">
                <img
                  src={HERO_DEMO.card1x1.src}
                  alt={HERO_DEMO.card1x1.alt}
                  width={HERO_DEMO.card1x1.width}
                  height={HERO_DEMO.card1x1.height}
                  decoding="async"
                  className="block w-full h-auto"
                />
              </div>
            </div>
          </div>
        </section>

        {/* How it works — simple numbered list with hairlines */}
        <section className="bg-[#f8f6f2] border-b border-[#dfd9cf]">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-16 sm:py-22">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
              <div className="lg:col-span-4">
                <p
                  className="text-[11px] uppercase tracking-[0.1em] text-[#7a746a]"
                  style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                >
                  How it works
                </p>
                <h2
                  className="mt-3 text-[34px] sm:text-[40px] font-normal leading-[1.08] tracking-[-0.02em] text-[#1b1a18]"
                  style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                >
                  From essay to card in three steps.
                </h2>
              </div>

              <ol className="lg:col-span-8 border-t border-[#dfd9cf]">
                {HOW_IT_WORKS_STEPS.map((step) => (
                  <li
                    key={step.number}
                    className="grid grid-cols-1 md:grid-cols-[1fr_268px] gap-4 md:gap-8 py-7 border-b border-[#dfd9cf] items-center"
                  >
                    <div className="grid grid-cols-[44px_1fr] sm:grid-cols-[52px_1fr] gap-4 items-baseline min-w-0">
                      <span
                        className="text-[13px] text-[#a34a32] tabular-nums tracking-[0.04em]"
                        style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                      >
                        {step.number}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[19px] sm:text-[21px] font-medium text-[#1b1a18] tracking-[-0.015em]">
                          {step.title}
                        </h3>
                        <p className="mt-1.5 text-[15px] leading-[1.6] text-[#5c574f] max-w-[46ch]">
                          {step.detail}
                        </p>
                      </div>
                    </div>
                    <div className="pl-[60px] sm:pl-[68px] md:pl-0 w-full max-w-[340px] md:max-w-none">
                      <div className="rounded-[5px] overflow-hidden border border-[#dfd9cf] bg-[#f8f6f2]">
                        <img
                          src={step.visual.src}
                          alt={step.visual.alt}
                          width={step.visual.width}
                          height={step.visual.height}
                          loading="lazy"
                          decoding="async"
                          className="block w-full h-auto"
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Presets — 5 real exported specimens in a varied editorial spread */}
        <section className="studio-stage border-b border-[#dfd9cf]">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-16 sm:py-24">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-10 border-b border-[#d8d1c5]">
              <div>
                <p
                  className="text-[11px] uppercase tracking-[0.1em] text-[#7a746a]"
                  style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                >
                  Five presets
                </p>
                <h2
                  className="mt-3 text-[34px] sm:text-[42px] font-normal leading-[1.06] tracking-[-0.02em] text-[#1b1a18]"
                  style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                >
                  Built for essays, excerpts, and lists.
                </h2>
              </div>
              <p className="text-[14px] leading-[1.55] text-[#5c574f] max-w-[38ch]">
                Real exports from the Folio Card studio, rendered across 1:1, 16:9, and 4:5.
              </p>
            </div>

            {/* First row: wide 16:9 Photo plate paired with 1:1 Editorial Paper */}
            <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-end">
              <SpecimenPlate specimen={PRESET_SPECIMENS.photo} className="lg:col-span-7" />
              <SpecimenPlate
                specimen={PRESET_SPECIMENS.paper}
                className="lg:col-span-4 lg:col-start-9"
              />
            </div>

            {/* Second row: staggered trio of Book Excerpt, Dark Tech Minimal, and List / Framework */}
            <div className="mt-14 lg:mt-20 grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12 items-start">
              <SpecimenPlate specimen={PRESET_SPECIMENS.excerpt} className="md:col-span-4" />
              <SpecimenPlate
                specimen={PRESET_SPECIMENS.dark}
                className="md:col-span-4 md:mt-16"
              />
              <SpecimenPlate
                specimen={PRESET_SPECIMENS.list}
                className="md:col-span-4 md:mt-4"
              />
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="bg-[#f8f6f2] border-b border-[#dfd9cf]">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-16 sm:py-22">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-10 border-b border-[#dfd9cf]">
              <div>
                <p
                  className="text-[11px] uppercase tracking-[0.1em] text-[#7a746a]"
                  style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                >
                  Pricing
                </p>
                <h2
                  className="mt-3 text-[34px] sm:text-[42px] font-normal leading-[1.06] tracking-[-0.02em] text-[#1b1a18]"
                  style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                >
                  Pay once. Keep the studio.
                </h2>
              </div>
              <p className="text-[14.5px] leading-[1.58] text-[#5c574f] max-w-[40ch]">
                No subscription and no watermark. Every card you export is yours to post under your
                own name.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 border-b border-[#dfd9cf]">
              {/* Free column */}
              <div className="py-10 md:pr-12 border-b md:border-b-0 md:border-r border-[#dfd9cf] flex flex-col">
                <div className="flex items-baseline justify-between gap-4">
                  <h3
                    className="text-[24px] font-normal tracking-[-0.015em] text-[#1b1a18]"
                    style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                  >
                    Free
                  </h3>
                  <span
                    className="text-[36px] leading-none tracking-[-0.025em] text-[#1b1a18] tabular-nums"
                    style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                  >
                    $0
                  </span>
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[#5c574f]">
                  Everything you need to make one good card.
                </p>
                <ul className="mt-6 pt-5 border-t border-[#e5dfd5] space-y-2.5 flex-1">
                  {FREE_TIER_ITEMS.map((item) => (
                    <li
                      key={item}
                      className="flex items-baseline gap-3 text-[14.5px] leading-[1.5] text-[#2f2c27]"
                    >
                      <span
                        aria-hidden="true"
                        className="text-[#8a8275] text-[12px] shrink-0"
                        style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                      >
                        —
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-8">
                  <a
                    href="/app"
                    className="h-11 px-5 rounded-[6px] border border-[#cfc7b9] text-[#1b1a18] text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#efebe3] transition-colors"
                  >
                    <span>Open the studio</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              </div>

              {/* Studio license column */}
              <div className="py-10 md:pl-12 flex flex-col">
                <div className="flex items-baseline justify-between gap-4">
                  <h3
                    className="text-[24px] font-normal tracking-[-0.015em] text-[#1b1a18]"
                    style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                  >
                    Studio license
                  </h3>
                  <div className="flex items-baseline gap-2 shrink-0">
                    <span
                      className="text-[36px] leading-none tracking-[-0.025em] text-[#1b1a18] tabular-nums"
                      style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                    >
                      $49
                    </span>
                    <span
                      className="text-[11px] uppercase tracking-[0.06em] text-[#a34a32]"
                      style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                    >
                      launch price
                    </span>
                  </div>
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[#5c574f]">
                  One payment. No renewal.
                </p>
                <ul className="mt-6 pt-5 border-t border-[#e5dfd5] space-y-2.5 flex-1">
                  {STUDIO_TIER_ITEMS.map((item) => (
                    <li
                      key={item}
                      className="flex items-baseline gap-3 text-[14.5px] leading-[1.5] text-[#2f2c27]"
                    >
                      <span
                        aria-hidden="true"
                        className="text-[#a34a32] text-[12px] shrink-0"
                        style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                      >
                        —
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-8 space-y-3">
                  {isDemoMode ? (
                    <div className="space-y-3">
                      <p className="text-[12.5px] leading-[1.55] text-[#5c574f]">
                        Live checkout is currently paused for portfolio preview. Try every Studio
                        feature for this browser session—no payment or fake license key is stored.
                      </p>
                      <button
                        id="pricing-enable-preview-btn"
                        type="button"
                        onClick={handleEnablePreview}
                        className="h-11 px-5 rounded-[6px] bg-[#1b1a18] text-[#f8f6f2] text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#322f2a] transition-colors cursor-pointer"
                      >
                        <span>Enable Studio Preview (this session)</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <button
                          id="pricing-get-license-btn"
                          type="button"
                          onClick={handleGetLicense}
                          disabled={isOpeningCheckout}
                          className="h-11 px-5 rounded-[6px] bg-[#1b1a18] text-[#f8f6f2] text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#322f2a] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <span>Get a license</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        {checkoutError && (
                          <p
                            id="pricing-checkout-error"
                            role="alert"
                            className="mt-2.5 text-[12.5px] text-[#8f3822] leading-snug"
                          >
                            {checkoutError}
                          </p>
                        )}
                      </div>
                      <p className="text-[12.5px] leading-[1.55] text-[#6d675d]">
                        License key is emailed within 24 hours of purchase. Questions?{' '}
                        <a
                          href={`mailto:${SUPPORT_EMAIL}`}
                          className="underline underline-offset-2 hover:text-[#1b1a18] transition-colors"
                        >
                          {SUPPORT_EMAIL}
                        </a>
                        .
                      </p>
                    </>
                  )}
                  <p className="text-[12.5px] leading-[1.4] text-[#5c574f]">
                    Already have a key?{' '}
                    <a
                      id="pricing-enter-key-link"
                      href="/app?unlock=1"
                      className="font-medium text-[#1b1a18] underline underline-offset-2 hover:text-[#a34a32] transition-colors"
                    >
                      Enter license key
                    </a>
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-6 text-[13px] leading-[1.55] text-[#6d675d]">
              Your license key lives in your browser. Folio Card has no accounts and keeps nothing
              on a server.
            </p>
          </div>
        </section>

        {/* Principles */}
        <section className="bg-[#f8f6f2] border-b border-[#dfd9cf]">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
            <p
              className="text-[11px] uppercase tracking-[0.1em] text-[#7a746a]"
              style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
            >
              Principles
            </p>
            <div className="mt-6 border-t border-[#dfd9cf]">
              {PRINCIPLES.map((item) => (
                <div
                  key={item.label}
                  className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2 sm:gap-8 py-6 border-b border-[#dfd9cf] items-baseline"
                >
                  <span
                    className="text-[11px] uppercase tracking-[0.08em] text-[#7a746a]"
                    style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                  >
                    {item.label}
                  </span>
                  <p
                    className="text-[22px] sm:text-[26px] leading-[1.28] tracking-[-0.015em] text-[#1b1a18]"
                    style={{ fontFamily: "'Newsreader', Georgia, serif" }}
                  >
                    {item.statement}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="studio-stage">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-20 sm:py-24 flex flex-col sm:flex-row sm:items-end justify-between gap-8">
            <div>
              <h2
                className="text-[36px] sm:text-[46px] font-normal leading-[1.06] tracking-[-0.022em] text-[#1b1a18] max-w-[18ch]"
                style={{ fontFamily: "'Newsreader', Georgia, serif" }}
              >
                Paste your essay link and pick the lines.
              </h2>
            </div>
            <a
              href="/app"
              className="h-12 px-7 rounded-[6px] bg-[#1b1a18] text-[#f8f6f2] text-[15px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#322f2a] transition-colors shrink-0 self-start sm:self-auto"
            >
              <span>Open the studio</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-[#dfd9cf] bg-[#f8f6f2]">
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 py-5 min-h-16 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <span
            className="text-[16px] text-[#1b1a18] tracking-[-0.015em] shrink-0"
            style={{ fontFamily: "'Newsreader', Georgia, serif" }}
          >
            Folio Card
          </span>
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium text-[#5c574f]"
          >
            <a href="/refund.html" className="hover:text-[#1b1a18] transition-colors">
              Refund policy
            </a>
            <a href="/terms.html" className="hover:text-[#1b1a18] transition-colors">
              Terms
            </a>
            <a href="/privacy.html" className="hover:text-[#1b1a18] transition-colors">
              Privacy
            </a>
            <a href="/app" className="text-[#1b1a18] hover:text-[#a34a32] transition-colors">
              Open studio
            </a>
          </nav>
        </div>
      </footer>

      {confirmedCheckout && (
        <CheckoutConfirmationModal
          email={confirmedCheckout.email}
          onClose={() => setConfirmedCheckout(null)}
        />
      )}
    </div>
  );
}
