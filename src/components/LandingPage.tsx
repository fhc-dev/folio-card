import React, { useState } from 'react';
import { ArrowRight, Link2 } from 'lucide-react';

interface PresetSpecimen {
  id: string;
  name: string;
  ratio: string;
  source: string;
  src: string;
  alt: string;
  width: number;
  height: number;
}

const HERO_SPECIMENS: Record<'dark' | 'paper' | 'photo', PresetSpecimen> = {
  dark: {
    id: 'hero-dark',
    name: 'Dark Tech Minimal',
    ratio: '1:1',
    source: 'Astral Codex Ten',
    src: '/landing/hero-dark-metaphors-1x1.webp',
    alt: 'Dark Tech Minimal 1:1 card showing a full-frame passage from Questionable Metaphors by Scott Alexander',
    width: 1080,
    height: 1080,
  },
  paper: {
    id: 'hero-paper',
    name: 'Editorial Paper',
    ratio: '4:5',
    source: "Simon Willison's Newsletter",
    src: '/landing/hero-paper-simon-4x5.webp',
    alt: "Editorial Paper 4:5 card showing a passage about re2-pyodide from Simon Willison's Newsletter",
    width: 1000,
    height: 1250,
  },
  photo: {
    id: 'hero-photo',
    name: 'Photo + Cover Palette',
    ratio: '16:9',
    source: 'Commonplace Dispatch',
    src: '/landing/hero-photo-sample-16x9.webp',
    alt: 'Photo + Cover Palette 16:9 card with a sunlit book cover and highlighted passage from Commonplace Dispatch',
    width: 1200,
    height: 675,
  },
};

const PRESET_SPECIMENS: Record<string, PresetSpecimen> = {
  photo: {
    id: 'photo-palette',
    name: 'Photo + Cover Palette',
    ratio: '16:9',
    source: 'Experimental History',
    src: '/landing/photo-strange-16x9.webp',
    alt: 'Photo + Cover Palette 16:9 card showing a quote and cover from The Strangest Idea in the World by Adam Mastroianni',
    width: 1200,
    height: 675,
  },
  paper: {
    id: 'editorial-paper',
    name: 'Editorial Paper',
    ratio: '1:1',
    source: 'Noahpinion',
    src: '/landing/editorial-paper-rabbits-floor-1x1.webp',
    alt: 'Editorial Paper 1:1 card showing a full-frame passage about spending floor time with rabbits from How to Take Care of Rabbits by Noah Smith',
    width: 1080,
    height: 1080,
  },
  excerpt: {
    id: 'book-excerpt',
    name: 'Highlighted Book Excerpt',
    ratio: '4:5',
    source: 'Experimental History',
    src: '/landing/book-excerpt-strange-4x5.webp',
    alt: 'Highlighted Book Excerpt 4:5 card with highlighted phrase from The Strangest Idea in the World',
    width: 1000,
    height: 1250,
  },
  dark: {
    id: 'dark-tech-minimal',
    name: 'Dark Tech Minimal',
    ratio: '1:1',
    source: 'Experimental History',
    src: '/landing/dark-goat-1x1.webp',
    alt: 'Dark Tech Minimal 1:1 card with highlighted word from We Need More Goat Sacrifices',
    width: 1080,
    height: 1080,
  },
  list: {
    id: 'list-framework',
    name: 'List / Framework Card',
    ratio: '4:5',
    source: 'Astral Codex Ten',
    src: '/landing/list-metaphors-4x5.webp',
    alt: 'List / Framework 4:5 card showing three numbered points from Questionable Metaphors by Scott Alexander',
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
      alt: 'Folio Card studio URL field with a Substack article link and Import, Sample, and Paste controls',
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
        style={{ fontFamily: "'Gambarino', Georgia, serif" }}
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
        <span className="text-[14px] font-medium text-[#1b1a18] tracking-[-0.01em] whitespace-nowrap">
          {specimen.name}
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

export function LandingPage() {
  const [urlValue, setUrlValue] = useState('');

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
          <a
            href="/app"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#1b1a18] hover:text-[#a34a32] transition-colors shrink-0"
          >
            <span>Open studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero section on the archival drafting table */}
        <section className="studio-stage border-b border-[#dfd9cf]">
          <div className="max-w-[1220px] mx-auto px-5 sm:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              {/* Editorial copy & actions */}
              <div className="lg:col-span-5 max-w-[500px]">
                <h1
                  className="text-[42px] sm:text-[54px] lg:text-[58px] font-normal leading-[1.03] tracking-[-0.025em] text-[#1b1a18]"
                  style={{ fontFamily: "'Gambarino', 'Boska', Georgia, serif" }}
                >
                  Turn your essay into cards worth sharing.
                </h1>
                <p className="mt-5 text-[16px] sm:text-[17px] leading-[1.58] text-[#555048] max-w-[460px]">
                  Paste a Substack link, pick the lines you want, and export quote and list cards
                  for Notes, X, and LinkedIn. Your words stay exactly as you wrote them.
                </p>

                {/* URL import form */}
                <form
                  onSubmit={handleImportSubmit}
                  className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                >
                  <label htmlFor="hero-url-input" className="sr-only">
                    Substack or blog article URL
                  </label>
                  <div className="flex-1 flex items-center gap-2 bg-[#f8f6f2] border border-[#d6cfc3] focus-within:border-[#1b1a18]/60 rounded-[6px] pl-3 pr-2.5 h-11 transition-colors min-w-0">
                    <Link2 className="w-4 h-4 text-[#8a8377] shrink-0" />
                    <input
                      id="hero-url-input"
                      type="text"
                      inputMode="url"
                      value={urlValue}
                      onChange={(e) => setUrlValue(e.target.value)}
                      placeholder="https://yourname.substack.com/p/..."
                      className="w-full bg-transparent text-[14px] text-[#1b1a18] placeholder:text-[#8a8377] outline-none min-w-0"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 px-5 rounded-[6px] bg-[#1b1a18] text-[#f8f6f2] text-[14px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#322f2a] transition-colors cursor-pointer shrink-0"
                  >
                    <span>Import</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </form>

                <div className="mt-4 flex flex-wrap items-center gap-4">
                  <a
                    href="/app"
                    className="h-10 px-4 rounded-[6px] bg-[#f8f6f2] border border-[#c9c1b3] text-[13.5px] font-medium text-[#1b1a18] hover:bg-[#efebe3] hover:border-[#b3aa9a] transition-colors inline-flex items-center justify-center gap-1.5 shadow-[0_1px_2px_rgba(27,26,24,0.05)]"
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

              {/* Three real exported cards laid like tactile prints on a drafting table */}
              <div className="lg:col-span-7">
                {/* Desktop / tablet asymmetric desk spread */}
                <div className="hidden sm:block relative mx-auto max-w-[680px] aspect-[16/13]">
                  <div className="absolute top-[1%] right-[1%] w-[44%] rotate-[2.6deg] z-10">
                    <div className="card-print-shadow rounded-[3px] overflow-hidden bg-[#f4efe6]">
                      <img
                        src={HERO_SPECIMENS.paper.src}
                        alt={HERO_SPECIMENS.paper.alt}
                        width={HERO_SPECIMENS.paper.width}
                        height={HERO_SPECIMENS.paper.height}
                        decoding="async"
                        className="block w-full h-auto"
                      />
                    </div>
                  </div>
                  <div className="absolute top-[7%] left-[2%] w-[43%] -rotate-[3.2deg] z-20">
                    <div className="card-print-shadow rounded-[3px] overflow-hidden bg-[#121214]">
                      <img
                        src={HERO_SPECIMENS.dark.src}
                        alt={HERO_SPECIMENS.dark.alt}
                        width={HERO_SPECIMENS.dark.width}
                        height={HERO_SPECIMENS.dark.height}
                        decoding="async"
                        className="block w-full h-auto"
                      />
                    </div>
                  </div>
                  <div className="absolute bottom-[1%] left-[19%] w-[58%] -rotate-[1.2deg] z-30">
                    <div className="card-print-shadow rounded-[3px] overflow-hidden bg-[#2a2621]">
                      <img
                        src={HERO_SPECIMENS.photo.src}
                        alt={HERO_SPECIMENS.photo.alt}
                        width={HERO_SPECIMENS.photo.width}
                        height={HERO_SPECIMENS.photo.height}
                        decoding="async"
                        className="block w-full h-auto"
                      />
                    </div>
                  </div>
                </div>

                {/* Mobile clean offset stack */}
                <div className="sm:hidden flex flex-col gap-5 pt-2">
                  <div className="w-[82%] -rotate-[1.5deg] card-print-shadow rounded-[3px] overflow-hidden bg-[#121214]">
                    <img
                      src={HERO_SPECIMENS.dark.src}
                      alt={HERO_SPECIMENS.dark.alt}
                      width={HERO_SPECIMENS.dark.width}
                      height={HERO_SPECIMENS.dark.height}
                      decoding="async"
                      className="block w-full h-auto"
                    />
                  </div>
                  <div className="w-[92%] self-end rotate-[1deg] card-print-shadow rounded-[3px] overflow-hidden bg-[#2a2621]">
                    <img
                      src={HERO_SPECIMENS.photo.src}
                      alt={HERO_SPECIMENS.photo.alt}
                      width={HERO_SPECIMENS.photo.width}
                      height={HERO_SPECIMENS.photo.height}
                      decoding="async"
                      className="block w-full h-auto"
                    />
                  </div>
                  <div className="w-[74%] self-start ml-3 -rotate-[1deg] card-print-shadow rounded-[3px] overflow-hidden bg-[#f4efe6]">
                    <img
                      src={HERO_SPECIMENS.paper.src}
                      alt={HERO_SPECIMENS.paper.alt}
                      width={HERO_SPECIMENS.paper.width}
                      height={HERO_SPECIMENS.paper.height}
                      decoding="async"
                      className="block w-full h-auto"
                    />
                  </div>
                </div>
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
                  style={{ fontFamily: "'Gambarino', 'Boska', Georgia, serif" }}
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
                  style={{ fontFamily: "'Gambarino', 'Boska', Georgia, serif" }}
                >
                  Built for essays, excerpts, and lists.
                </h2>
              </div>
              <p className="text-[14px] leading-[1.55] text-[#5c574f] max-w-[38ch]">
                Real exports from published newsletters, rendered across 1:1, 16:9, and 4:5.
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
                    style={{ fontFamily: "'Gambarino', 'Boska', Georgia, serif" }}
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
                style={{ fontFamily: "'Gambarino', 'Boska', Georgia, serif" }}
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
        <div className="max-w-[1220px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <span
            className="text-[16px] text-[#1b1a18] tracking-[-0.015em]"
            style={{ fontFamily: "'Gambarino', Georgia, serif" }}
          >
            Folio Card
          </span>
          <a
            href="/app"
            className="text-[13px] font-medium text-[#5c574f] hover:text-[#1b1a18] transition-colors"
          >
            Open studio
          </a>
        </div>
      </footer>
    </div>
  );
}
