export type AspectRatio = '1:1' | '4:5' | '16:9' | '1.91:1' | '9:16';

export type PresetId =
  | 'editorial-paper'
  | 'book-excerpt'
  | 'dark-tech-minimal'
  | 'photo-palette'
  | 'list-framework';

export type BlockType = 'quote' | 'paragraph' | 'list' | 'code';

export type HighlightColorId = 'ochre' | 'terracotta' | 'sage' | 'slate';

export interface EssayBlock {
  id: string;
  type: BlockType;
  /** Verbatim text content (for paragraphs/quotes, joined list summary, or code snippet). */
  text: string;
  /** Structured list items verbatim from the source (for list blocks). */
  items?: string[];
  /** Whether the source list was ordered (<ol> or numbered markdown). */
  ordered?: boolean;
  /** Verbatim code body with preserved indentation and line breaks (for code blocks). */
  code?: string;
  /** Optional verbatim lead-in paragraph paired with a following code block. */
  leadIn?: string;
  /** True when the block is flagged as sponsor/promo/caption/furniture/lead-in junk. */
  junk?: boolean;
  /** Short human-readable reason why a block was flagged as junk. */
  junkReason?: string;
  /** True when a blockquote wraps a literal <code> prompt block. */
  isCodeQuote?: boolean;
  /** Optional short label like "Pull Quote", "Paragraph 3", "List · 4 items". */
  label?: string;
}

export interface CoverImagePalette {
  vibrant?: string;
  darkVibrant?: string;
  lightVibrant?: string;
  muted?: string;
  darkMuted?: string;
  lightMuted?: string;
  primary?: string;
}

export interface ImportedEssay {
  sourceUrl: string;
  sourceType: 'substack-post' | 'substack-note' | 'article' | 'rss' | 'paste' | 'sample';
  title: string;
  subtitle?: string;
  publication?: string;
  author: string;
  authorHandle?: string;
  publishedAt?: string;
  audience?: 'everyone' | 'only_paid' | 'founding' | string;
  accentColor?: string;
  coverImage?: string;
  coverImagePalette?: CoverImagePalette;
  blocks: EssayBlock[];
  warnings?: string[];
}

export interface HighlightColor {
  id: HighlightColorId;
  name: string;
  hex: string;
  lightOpacity: number;
  darkOpacity: number;
  swatchBorder: string;
}

export interface CardPreset {
  id: PresetId;
  name: string;
  shortName: string;
  description: string;
  surface: 'light' | 'dark' | 'photo';
  background: string;
  textColor: string;
  secondaryTextColor: string;
  ruleColor: string;
  accentColor: string;
  grainOpacity: number;
  headlineFont: string;
  bodyFont: string;
  metaFont: string;
  headlineWeight: number;
  bodyWeight: number;
  quoteStyle: 'hanging-serif' | 'book-margin' | 'minimal-bar' | 'photo-band' | 'framework-index';
  defaultHighlightColor: HighlightColorId;
  /** Optional border/frame styling on the print itself. */
  innerFrame?: boolean;
}

export interface WordHighlightMap {
  /** Key: `<blockId>::<itemIndexOrMain>::<wordIndex>`, Value: HighlightColorId */
  [key: string]: HighlightColorId;
}

export interface RatioSpec {
  id: AspectRatio;
  label: string;
  friendlyLabel: string;
  platform: string;
  width: number;
  height: number;
  exportWidth: number;
  exportHeight: number;
}

export const RATIO_ORDER: readonly AspectRatio[] = ['1:1', '4:5', '16:9', '1.91:1', '9:16'];

export const RATIO_SPECS: Record<AspectRatio, RatioSpec> = {
  '1:1': {
    id: '1:1',
    label: '1:1',
    friendlyLabel: 'Square',
    platform: '',
    width: 1080,
    height: 1080,
    exportWidth: 2160,
    exportHeight: 2160,
  },
  '4:5': {
    id: '4:5',
    label: '4:5',
    friendlyLabel: 'Portrait',
    platform: 'Instagram, LinkedIn',
    width: 1080,
    height: 1350,
    exportWidth: 2160,
    exportHeight: 2700,
  },
  '16:9': {
    id: '16:9',
    label: '16:9',
    friendlyLabel: 'Wide',
    platform: 'X',
    width: 1200,
    height: 675,
    exportWidth: 2400,
    exportHeight: 1350,
  },
  '1.91:1': {
    id: '1.91:1',
    label: '1.91:1',
    friendlyLabel: 'Link preview',
    platform: 'Substack/blog cover',
    width: 1200,
    height: 630,
    exportWidth: 2400,
    exportHeight: 1260,
  },
  '9:16': {
    id: '9:16',
    label: '9:16',
    friendlyLabel: 'Story',
    platform: '',
    width: 1080,
    height: 1920,
    exportWidth: 2160,
    exportHeight: 3840,
  },
};
