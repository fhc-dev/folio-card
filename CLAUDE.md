# CLAUDE.md — Folio Card Design & Architecture Rules

## Product Identity
**Folio Card** is a zero-backend-cost editorial studio that turns Substack essays, Substack Notes, Ghost/Beehiiv articles, and pasted writing into print-quality visual quote and list cards for Substack Notes (`1:1`), X (`16:9`), and LinkedIn/Threads (`4:5`).

- **Never rewrite the author's words.** Zero AI paraphrasing, summarization, or embellishment. Every card preserves the source text verbatim (with optional manual user edits or word-level highlights).
- **Zero-backend-cost architecture.** Static React SPA built to `dist/` plus **one** Cloudflare Pages Function at `functions/api/import.ts`. No database, no auth, no queues, no paid APIs.

---

## Visual & Design Bar (Anti-AI-Slop)
Think **print-magazine editorial craft** paired with a **calm Linear/Notion-grade studio sidebar**.

### Forbidden Patterns
- No purple, indigo, or violet SaaS gradients or glowing dark-mode borders.
- No flat `#FFFFFF` stock cards lacking paper warmth, texture, or typographic tension.
- No bento-grid dashboards, pulsing pill badges above headlines, or decorative clutter.
- No over-nested bordered boxes (`> 2` levels of borders). Use surface tonal shifts and crisp `1px` hairlines.
- No placeholder lorem ipsum or broken stock image URLs.

### Standing Anti-Slop Frontend Standard
Every landing page, marketing surface, and UI update must satisfy these rules before merging:

1. **Typography scale (max 6 tokens)**: Use at most 6 intentional typographic scale tokens per page (`--text-meta` 12px, `--text-ui` 14px, `--text-body` 16px, `--text-subhead` 20px, `--text-title` 36px, `--text-display` `clamp(38px, 4.4vw, 62px)`). Never scatter arbitrary one-off sizes (`13.5px`, `14.5px`, `18.5px`, etc.) or drop below `12px` for UI/meta text.
2. **WCAG AA contrast (`>= 4.5:1`)**: Every piece of body copy, label, caption, metadata line, placeholder, and accent text must pass `>= 4.5:1` against every background surface it sits on (`#f8f6f2`, `#f4efe6`, `#ece8e1`, `#ebe7df`). Do not use low-contrast warm grays like `#8a8377`, `#7a746a`, or `#706a60` on light paper surfaces; use `#5c574f` (`--color-ink-secondary`, 5.8–6.6:1) or `#635d53` (`--color-ink-muted`, 5.3–6.0:1).
3. **No redundant eyebrows, repeated chips, or duplicate captions**: Remove uppercase eyebrow labels above headings that already say the same thing. Do not stamp identical `STUDIO` pill chips or repeated source names on every gallery card—state shared tier or source information once at the section level.
4. **Consistent `:focus-visible` rings & reduced motion**: Never strip focus outlines (`outline: none` / `focus:outline-none`) without a visible `:focus-visible` replacement. Every link, button, and input shares one consistent `:focus-visible` ring (`2px solid var(--color-accent)` with `2px` offset). Always honor `@media (prefers-reduced-motion: reduce)`.
5. **Editorial restraint**: Preserve the Newsreader + Geist palette, warm paper grain, and hairline layout discipline. Zero SaaS chrome, gradients, or decorative clutter.

### Studio Chrome Palette
- Desk / Canvas Stage: warm archival stone (`#ECE8E1`) with ultra-subtle radial vignette so both cream paper cards and `#121214` dark cards sit like physical prints on a drafting table.
- Sidebar & Topbar: crisp alabaster (`#F8F6F2`) with subtle warm hairlines (`#DFDAD0`).
- UI Ink: deep carbon (`#1B1A18`), secondary (`#5C574F`), muted (`#635D53`).
- UI Accent: understated ink terracotta/umber (`#A34A32`) or deep editorial graphite (`#1B1A18`) for active controls.

### Typography
- **Editorial Display / Quote Serif (SIL OFL 1.1, self-hosted)**:
  - `Newsreader` — variable optical-size serif (normal & italic) for Editorial Paper, Book Excerpt, Photo + Cover Palette, List headlines, and studio headings.
- **Editorial Sans (SIL OFL 1.1, self-hosted)**:
  - `Geist` — studio UI, attributions, metadata, Dark Tech Minimal, and List / Framework body.
- **Monospace (SIL OFL 1.1, self-hosted)**: `JetBrains Mono` (or system mono fallback) solely for aspect ratios, pixel export dimensions, and numeric counters.
- **Font Loading**: Always `await document.fonts.ready` before rasterizing any PNG export.

### Editorial Craft Details
- **Subtle Paper Grain**: Procedural SVG `feTurbulence` noise overlay rendered inline inside each card canvas at `3%–5%` opacity (ensuring it survives PNG export and never looks flat or digital).
- **Hanging Punctuation**: Opening quotation marks (`“`, `"`, `‘`) hang cleanly into the left margin on pull quotes using negative `text-indent` / absolute glyph positioning so Chromium PNG exports match live preview pixel-for-pixel.
- **Orphan-Line Prevention**: Apply `text-wrap: pretty` and a lightweight non-breaking space (`\u00A0`) between the final two words when appropriate so single short words are never stranded alone.
- **Word-Level Hand-Drawn Highlights**: Custom deterministic SVG brush-stroke paths (`rough-notation` aesthetic) embedded inline behind clicked word spans (merged across consecutive highlighted words per line visually). Never rely on detached DOM overlay portals that drift under CSS scaling or PNG export.
  - 4 curated editorial highlighter tones:
    - Ochre Ink (`#E9C44A`)
    - Terracotta Blush (`#DF8A73`)
    - Sage Mist (`#8FB59B`)
    - Slate Sky (`#84A7C2`)

---

## Architecture

```
folio-card/
├── CLAUDE.md                   # Design & architecture rules (this file)
├── index.html                  # Meta tags & favicon
├── package.json
├── tsconfig.json
├── vite.config.ts              # Vite + Tailwind v4 + local /api/import dev middleware
├── wrangler.toml               # Zero-config Cloudflare Pages configuration
├── functions/
│   └── api/
│       └── import.ts           # Single Cloudflare Pages Function (import + safe image proxy)
└── src/
    ├── main.tsx
    ├── index.css               # Design tokens, self-hosted SIL OFL fonts, grain helpers
    ├── App.tsx                 # Studio layout, state orchestration, URL/demo/paste flow
    ├── assets/
    │   └── sample-cover.jpg    # Bundled high-craft editorial photograph for sample essay
    ├── types/
    │   └── folio.ts            # Shared TypeScript interfaces for essays, blocks, presets, highlights
    ├── data/
    │   ├── presets.json        # 5 high-craft editorial presets (clean JSON data)
    │   ├── highlights.json     # 4 editorial highlighter colors (clean JSON data)
    │   └── sampleEssay.ts      # Curated built-in essay for 1-click "Try Sample Essay"
    ├── lib/
    │   ├── importer.ts         # Shared URL parsing, Substack/Note/Ghost/RSS/HTML block parser
    │   ├── textParser.ts       # Plain-text / pasted writing -> structured blocks parser
    │   ├── typography.ts       # Orphan prevention, hanging quote detection, smart typography
    │   ├── roughStroke.ts      # Deterministic seeded SVG brush-stroke generator
    │   └── exportPng.ts        # Font-ready 2x PNG export (>= 2160px) using html-to-image
    └── components/
        ├── TopBar.tsx          # Brand, URL input, "Try Sample Essay", "Paste Text" trigger
        ├── BlockPicker.tsx     # Left studio panel: tappable paragraphs, quotes, and lists
        ├── PasteModal.tsx      # Clean paste tab / drawer for paid posts & arbitrary writing
        ├── PresetInspector.tsx # Right studio panel: 5 presets, highlighter swatches, photo upload, toggles
        ├── CardCanvas.tsx      # Canonical-resolution scaled card renderer (all 5 presets)
        └── HighlightedText.tsx # Interactive word-level click-to-highlight renderer with inline SVG strokes
```

### Shared Import Architecture
- `src/lib/importer.ts` holds pure Web-API TypeScript logic (uses standard `fetch`, `URL`, `Headers`, regex/lightweight HTML parsing with zero Node-only dependencies) so it runs identically in:
  1. **Cloudflare Pages Functions** (`functions/api/import.ts`)
  2. **Vite local dev server** (`vite.config.ts` middleware mounted at `/api/import`)
- **Import Priority Order**:
  1. **Substack Notes** (`/note/c-<id>` or `/reader/comment/<id>`): fetch `/api/v1/reader/comment/<id>`.
  2. **Substack Posts** (`*.substack.com/p/<slug>` or custom domain `/p/<slug>`): fetch `https://<host>/api/v1/posts/<slug>` for `title`, `subtitle`, `body_html`, `cover_image`, `coverImagePalette`, `bylines`, `audience`.
  3. **Metadata Enrichment / Fallback**: fetch HTML for JSON-LD, Open Graph tags, publication name, and accent color. If body is still missing, try RSS `/feed`.
  4. **Ghost / Beehiiv / Generic Blogs**: parse JSON-LD `articleBody`, Open Graph meta tags, and semantic `<article>` / `<main>` HTML content.
- **CORS-Safe Image Proxy**: `/api/import?image=<encoded-url>` fetches remote cover images safely (SSRF-guarded to public `http`/`https`, `image/*` content type, max size limit) and returns them with `Access-Control-Allow-Origin: *` so `html-to-image` can rasterize external photos into 2x PNG exports without tainted canvas errors.

### Aspect Ratios & Export Dimensions
| Platform Preset | Ratio | Canonical Canvas | 2x Export Output |
|---|---|---|---|
| Substack Notes / IG | `1:1` | `1080 × 1080` | `2160 × 2160 px` |
| X (Twitter) | `16:9` | `1200 × 675` | `2400 × 1350 px` |
| LinkedIn / Threads | `4:5` | `1080 × 1350` | `2160 × 2700 px` |

The visible preview scales the canonical canvas cleanly via CSS `transform: scale(...)` to fit the viewport. Export clones/renders the canonical card at `pixelRatio: 2` after `document.fonts.ready`, temporarily clearing interactive hover chrome so exported PNGs are gallery-ready.

---

## Engineering Discipline
- Strict TypeScript (`tsc --noEmit` must pass with zero errors).
- `npm run build` must succeed cleanly and output `dist/`.
- Test `/api/import` against a real public Substack URL before finalizing.
- Visually verify all 5 presets across `1:1`, `16:9`, and `4:5` in the browser and inspect screenshots for clipping, contrast, alignment, orphan words, and paper texture quality.
