import type { PresetId } from '../types/folio';

interface FontDescriptor {
  family: string;
  weight: string;
  style: 'normal' | 'italic';
}

const PRESET_FONTS: Record<PresetId, FontDescriptor[]> = {
  'editorial-paper': [
    { family: 'Gambarino', weight: '400', style: 'normal' },
    { family: 'General Sans', weight: '400', style: 'normal' },
    { family: 'General Sans', weight: '500', style: 'normal' },
    { family: 'General Sans', weight: '600', style: 'normal' },
  ],
  'book-excerpt': [
    { family: 'Boska', weight: '400', style: 'normal' },
    { family: 'Boska', weight: '400', style: 'italic' },
    { family: 'Boska', weight: '500', style: 'italic' },
    { family: 'Switzer', weight: '400', style: 'normal' },
    { family: 'Switzer', weight: '500', style: 'normal' },
  ],
  'dark-tech-minimal': [
    { family: 'Switzer', weight: '400', style: 'normal' },
    { family: 'Switzer', weight: '500', style: 'normal' },
    { family: 'Switzer', weight: '600', style: 'normal' },
    { family: 'JetBrains Mono', weight: '400', style: 'normal' },
    { family: 'JetBrains Mono', weight: '500', style: 'normal' },
  ],
  'photo-palette': [
    { family: 'Gambarino', weight: '400', style: 'normal' },
    { family: 'Switzer', weight: '400', style: 'normal' },
    { family: 'Switzer', weight: '500', style: 'normal' },
  ],
  'list-framework': [
    { family: 'Gambarino', weight: '400', style: 'normal' },
    { family: 'Switzer', weight: '400', style: 'normal' },
    { family: 'Switzer', weight: '500', style: 'normal' },
    { family: 'Switzer', weight: '600', style: 'normal' },
  ],
};

/**
 * Ensures every self-hosted font family, weight, and style used by the active preset
 * is explicitly loaded before PNG rasterization. Throws loudly if any font fails.
 */
export async function ensurePresetFontsLoaded(presetId: PresetId): Promise<void> {
  if (!('fonts' in document) || !document.fonts?.load) {
    throw new Error('This browser does not support document.fonts loading checks.');
  }

  const required = PRESET_FONTS[presetId];
  const missing: string[] = [];

  await Promise.all(
    required.map(async (desc) => {
      const query = `${desc.style} ${desc.weight} 32px "${desc.family}"`;
      try {
        const loaded = await document.fonts.load(query);
        const ok =
          loaded.length > 0 ||
          Array.from(document.fonts).some(
            (face) =>
              face.family.replace(/['"]/g, '') === desc.family &&
              face.status === 'loaded' &&
              face.style === desc.style
          );
        if (!ok) {
          missing.push(`${desc.family} ${desc.weight} ${desc.style}`);
        }
      } catch {
        missing.push(`${desc.family} ${desc.weight} ${desc.style}`);
      }
    })
  );

  await document.fonts.ready;

  if (missing.length > 0) {
    throw new Error(
      `Editorial font${missing.length > 1 ? 's' : ''} failed to load (${missing.join(', ')}). Export cancelled to prevent a fallback font.`
    );
  }
}
