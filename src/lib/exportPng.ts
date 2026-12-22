import { toCanvas } from 'html-to-image';
import UPNG from 'upng-js';
import { ensurePresetFontsLoaded } from './fonts';
import { RATIO_SPECS, type AspectRatio, type PresetId } from '../types/folio';

interface RenderPngOptions {
  element: HTMLElement;
  ratio: AspectRatio;
  presetId: PresetId;
}

interface ExportOptions extends RenderPngOptions {
  filename: string;
}

export interface RenderedPng {
  blob: Blob;
  bytes: number;
  width: number;
  height: number;
  colors: number;
}

// 4×4 Bayer ordered dither matrix normalized to [-0.5, 0.5)
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => v / 16 - 0.5);

/**
 * Ensures any remote cross-origin image URL is routed through our same-origin
 * /api/import?image= proxy so HTML5 canvas export never taints.
 */
export function toCorsSafeImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.origin === window.location.origin) {
      return trimmed;
    }
    return `/api/import?image=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return trimmed;
  }
}

export function supportsClipboardImageCopy(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    Boolean(navigator.clipboard?.write)
  );
}

function waitForImages(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();
  return Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 5000);
      });
    })
  ).then(() => undefined);
}

/**
 * Applies subtle ordered Bayer dithering to photographic RGBA buffers before
 * palette quantization to eliminate visible gradient banding at 100% zoom.
 */
function applyOrderedDither(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(source);
  for (let y = 0; y < height; y++) {
    const rowOff = (y & 3) * 4;
    const yOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = yOff + x * 4;
      const d = BAYER_4X4[rowOff + (x & 3)] * strength;
      out[i] = Math.max(0, Math.min(255, Math.round(out[i] + d)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(out[i + 1] + d)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(out[i + 2] + d)));
    }
  }
  return out;
}

/**
 * Encodes a rendered 2x canvas as a compact palette-quantized PNG using UPNG.js
 * while preserving full export pixel dimensions (2160×2160, 2400×1350, 2160×2700).
 */
function encodeQuantizedPng(canvas: HTMLCanvasElement, presetId: PresetId): RenderedPng {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for PNG export.');
  }

  const isPhoto = presetId === 'photo-palette';
  const isDark = presetId === 'dark-tech-minimal';

  const imgData = ctx.getImageData(0, 0, width, height);
  // Skip periodic Bayer 4x4 dithering on flat dark surfaces — natural SVG grain prevents banding with zero grid
  const pixels = isDark
    ? imgData.data
    : applyOrderedDither(imgData.data, width, height, isPhoto ? 4.5 : 2.5);
  const buffer = new ArrayBuffer(pixels.byteLength);
  new Uint8Array(buffer).set(pixels);

  // Dark keeps >= 64 colors under 2 MB; Photo stays under 3 MB; Paper/Excerpt/List stay under 1.5 MB
  const paletteSteps = isPhoto
    ? [256, 192, 128]
    : isDark
      ? [128, 96, 64]
      : [64, 48, 32];
  const targetMaxBytes = isPhoto
    ? 2.9 * 1024 * 1024
    : isDark
      ? 1.9 * 1024 * 1024
      : 1.45 * 1024 * 1024;

  let encoded = UPNG.encode([buffer], width, height, paletteSteps[0]);
  let usedColors = paletteSteps[0];

  for (let i = 1; i < paletteSteps.length && encoded.byteLength > targetMaxBytes; i++) {
    encoded = UPNG.encode([buffer], width, height, paletteSteps[i]);
    usedColors = paletteSteps[i];
  }

  const blob = new Blob([encoded], { type: 'image/png' });
  return {
    blob,
    bytes: blob.size,
    width,
    height,
    colors: usedColors,
  };
}

/**
 * Renders the canonical card node to a crisp, font-verified, palette-quantized
 * 2x PNG Blob. Never silently falls back to system fonts (`skipFonts` removed).
 */
export async function renderCardPngBlob({
  element,
  ratio,
  presetId,
}: RenderPngOptions): Promise<RenderedPng> {
  const spec = RATIO_SPECS[ratio];

  // Explicitly verify every self-hosted font family/weight used by this preset
  await ensurePresetFontsLoaded(presetId);
  await waitForImages(element);

  // Allow two animation frames so fonts and auto-fit layout settle cleanly
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

  const canvas = await toCanvas(element, {
    width: spec.width,
    height: spec.height,
    pixelRatio: 2,
    cacheBust: false,
    skipAutoScale: true,
    style: {
      transform: 'none',
      transformOrigin: 'top left',
      margin: '0',
    },
  });

  return encodeQuantizedPng(canvas, presetId);
}

export async function exportCardAsPng({
  element,
  ratio,
  presetId,
  filename,
}: ExportOptions): Promise<RenderedPng> {
  const rendered = await renderCardPngBlob({ element, ratio, presetId });
  const objectUrl = URL.createObjectURL(rendered.blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = objectUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
  return rendered;
}

export async function copyCardPngToClipboard(rendered: RenderedPng): Promise<void> {
  if (!supportsClipboardImageCopy()) {
    throw new Error('Clipboard image copy is not supported in this browser.');
  }
  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': rendered.blob }),
  ]);
}
