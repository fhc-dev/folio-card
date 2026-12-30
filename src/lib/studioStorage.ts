import type { AspectRatio, HighlightColorId, ImportedEssay, PresetId } from '../types/folio';

export const BRAND_STORAGE_KEY = 'folio-card:brand-kit:v1';
export const PREFS_STORAGE_KEY = 'folio-card:preferences:v1';

export interface BrandKit {
  enabled: boolean;
  name: string;
  handle: string;
  publication: string;
  accentColor: string;
}

export interface StudioPreferences {
  presetId?: PresetId;
  ratio?: AspectRatio;
  showTitle?: boolean;
  showAuthor?: boolean;
  showDate?: boolean;
  useSourceAccent?: boolean;
  activeHighlightColor?: HighlightColorId;
}

export const DEFAULT_BRAND_KIT: BrandKit = {
  enabled: false,
  name: '',
  handle: '',
  publication: '',
  accentColor: '',
};

export const VALID_PRESET_IDS: readonly PresetId[] = [
  'editorial-paper',
  'book-excerpt',
  'dark-tech-minimal',
  'photo-palette',
  'list-framework',
];

export const VALID_RATIOS: readonly AspectRatio[] = ['1:1', '4:5', '16:9', '1.91:1', '9:16'];

export const VALID_HIGHLIGHT_IDS: readonly HighlightColorId[] = [
  'ochre',
  'terracotta',
  'sage',
  'slate',
];

/**
 * Validates and normalizes a strict 6-digit hex color string (with or without leading `#`).
 * Returns `#RRGGBB` uppercase, or `null` if invalid or empty.
 */
export function normalizeHexColor(input?: string | null): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^#?([0-9a-fA-F]{6})$/);
  if (!match) return null;
  return `#${match[1].toUpperCase()}`;
}

export interface ApplyBrandKitOptions {
  /** Set false for presets (such as Photo + Cover Palette) that must ignore the brand accent. */
  applyAccent?: boolean;
}

/**
 * Applies an enabled brand kit to a shallow copy of the essay for rendering.
 * Never mutates the input essay. Empty brand fields leave source values untouched;
 * invalid accent hex strings are ignored.
 */
export function applyBrandKit(
  essay: ImportedEssay,
  brand: BrandKit,
  options?: ApplyBrandKitOptions
): ImportedEssay {
  if (!brand.enabled) {
    return essay;
  }

  const applyAccent = options?.applyAccent ?? true;
  const next: ImportedEssay = { ...essay };
  const name = brand.name.trim();
  const handle = brand.handle.trim();
  const publication = brand.publication.trim();
  const accent = applyAccent ? normalizeHexColor(brand.accentColor) : null;

  if (name) {
    next.author = name;
  }
  if (handle) {
    next.authorHandle = handle;
  }
  if (publication) {
    next.publication = publication;
  }
  if (accent) {
    next.accentColor = accent;
  }

  return next;
}

export function validateBrandKit(raw: unknown): BrandKit {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BRAND_KIT };
  }
  const obj = raw as Record<string, unknown>;
  const accentRaw = typeof obj.accentColor === 'string' ? obj.accentColor : '';
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : false,
    name: typeof obj.name === 'string' ? obj.name : '',
    handle: typeof obj.handle === 'string' ? obj.handle : '',
    publication: typeof obj.publication === 'string' ? obj.publication : '',
    accentColor: normalizeHexColor(accentRaw) ?? '',
  };
}

export function validatePreferences(raw: unknown): StudioPreferences {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const prefs: StudioPreferences = {};

  if (typeof obj.presetId === 'string' && (VALID_PRESET_IDS as readonly string[]).includes(obj.presetId)) {
    prefs.presetId = obj.presetId as PresetId;
  }
  if (typeof obj.ratio === 'string' && (VALID_RATIOS as readonly string[]).includes(obj.ratio)) {
    prefs.ratio = obj.ratio as AspectRatio;
  }
  if (typeof obj.showTitle === 'boolean') {
    prefs.showTitle = obj.showTitle;
  }
  if (typeof obj.showAuthor === 'boolean') {
    prefs.showAuthor = obj.showAuthor;
  }
  if (typeof obj.showDate === 'boolean') {
    prefs.showDate = obj.showDate;
  }
  if (typeof obj.useSourceAccent === 'boolean') {
    prefs.useSourceAccent = obj.useSourceAccent;
  }
  if (
    typeof obj.activeHighlightColor === 'string' &&
    (VALID_HIGHLIGHT_IDS as readonly string[]).includes(obj.activeHighlightColor)
  ) {
    prefs.activeHighlightColor = obj.activeHighlightColor as HighlightColorId;
  }

  return prefs;
}

/**
 * Resolves which preset should render for the currently selected block without
 * overwriting the user's saved preset preference. An optional transient display
 * override (e.g. auto-showing List / Framework for pasted lists) takes precedence
 * for display only. When `list-framework` is active and the selected block is not
 * a list, Editorial Paper is displayed temporarily.
 */
export function resolveEffectivePresetId(
  preferredPresetId: PresetId,
  isListSelected: boolean,
  displayPresetOverride: PresetId | null = null
): PresetId {
  const candidate = displayPresetOverride ?? preferredPresetId;
  if (candidate === 'list-framework' && !isListSelected) {
    return 'editorial-paper';
  }
  return candidate;
}

function getSafeStorage(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadBrandKit(storage?: Storage): BrandKit {
  const store = getSafeStorage(storage);
  if (!store) return { ...DEFAULT_BRAND_KIT };
  try {
    const raw = store.getItem(BRAND_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BRAND_KIT };
    return validateBrandKit(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BRAND_KIT };
  }
}

export function saveBrandKit(brand: BrandKit, storage?: Storage): boolean {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    const safe: BrandKit = {
      enabled: Boolean(brand.enabled),
      name: brand.name,
      handle: brand.handle,
      publication: brand.publication,
      accentColor: normalizeHexColor(brand.accentColor) ?? '',
    };
    store.setItem(BRAND_STORAGE_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function loadPreferences(storage?: Storage): StudioPreferences {
  const store = getSafeStorage(storage);
  if (!store) return {};
  try {
    const raw = store.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    return validatePreferences(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function savePreferences(prefs: StudioPreferences, storage?: Storage): boolean {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.setItem(PREFS_STORAGE_KEY, JSON.stringify(validatePreferences(prefs)));
    return true;
  } catch {
    return false;
  }
}
