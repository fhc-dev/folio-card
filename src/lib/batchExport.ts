import { zipSync } from 'fflate';
import type { AspectRatio, PresetId } from '../types/folio';

export const CARD_SET_MAX = 8;
export const ALL_EXPORT_RATIOS: readonly AspectRatio[] = ['1:1', '4:5', '16:9', '1.91:1', '9:16'];

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

export function slugifyEssayTitle(title?: string): string {
  const slug = (title || 'folio-card')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return slug || 'folio-card';
}

export function buildSingleFilename(title: string | undefined, presetId: PresetId, ratio: AspectRatio): string {
  return `${slugifyEssayTitle(title)}-${presetId}-${ratio.replace(':', 'x')}-2x.png`;
}

export function buildSetEntryFilename(
  indexZeroBased: number,
  title: string | undefined,
  presetId: PresetId,
  ratio: AspectRatio
): string {
  const seq = String(indexZeroBased + 1).padStart(2, '0');
  return `${seq}-${slugifyEssayTitle(title)}-${presetId}-${ratio.replace(':', 'x')}-2x.png`;
}

export function createZipBlob(entries: ZipEntryInput[]): Blob {
  const files: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    files[entry.name] = entry.data;
  }
  // Store mode (level 0): PNG buffers are already compressed, so zipping is instant
  const zipped = zipSync(files, { level: 0 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = objectUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}
