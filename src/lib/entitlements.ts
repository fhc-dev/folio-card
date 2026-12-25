import type { PresetId } from '../types/folio';

export const STUDIO_PRESET_IDS: readonly PresetId[] = [
  'book-excerpt',
  'photo-palette',
  'dark-tech-minimal',
  'list-framework',
];

export function isStudioPreset(id: PresetId): boolean {
  return (STUDIO_PRESET_IDS as readonly string[]).includes(id);
}

export function canExportPreset(id: PresetId, isStudio: boolean): boolean {
  if (isStudio) return true;
  return !isStudioPreset(id);
}
