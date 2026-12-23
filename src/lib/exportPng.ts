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

function loadCorsImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = async () => {
      try {
        if (img.decode) await img.decode();
      } catch {
        // Already loaded via onload
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function waitForImages(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();
  return Promise.all(
    imgs.map(async (img) => {
      if (!(img.complete && img.naturalWidth > 0)) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 5000);
        });
      }
      if (img.naturalWidth > 0 && img.decode) {
        try {
          await img.decode();
        } catch {
          // Ignore decode failures on broken/fallback images
        }
      }
    })
  ).then(() => undefined);
}

/**
 * Draws the Photo preset's blurred backdrop + contained sharp cover directly onto the
 * final 2x export canvas. This bypasses Chromium's SVG foreignObject race where
 * CSS filter: blur() + object-fit: contain intermittently clips the cover into a strip.
 */
async function compositePhotoCoverPanel(
  targetCanvas: HTMLCanvasElement,
  rootElement: HTMLElement,
  pixelRatio: number
): Promise<void> {
  const panel = rootElement.querySelector<HTMLElement>('[data-photo-cover-panel="true"]');
  if (!panel) return;
  const src = panel.dataset.photoSrc;
  if (!src) return;

  const rootRect = rootElement.getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();
  const x = Math.round((panelRect.left - rootRect.left) * pixelRatio);
  const y = Math.round((panelRect.top - rootRect.top) * pixelRatio);
  const w = Math.round(panelRect.width * pixelRatio);
  const h = Math.round(panelRect.height * pixelRatio);
  if (w <= 0 || h <= 0) return;

  const surfaceColor = panel.dataset.photoSurface || '#26221E';
  const pad = Math.round(Number(panel.dataset.photoPad || 18) * pixelRatio);

  const img = await loadCorsImage(src);
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (natW <= 0 || natH <= 0) return;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 1. Solid palette surface fallback behind blurred image
  ctx.fillStyle = surfaceColor;
  ctx.fillRect(x, y, w, h);

  // 2. Enlarged blurred backdrop using object-cover math (no CSS edge bleed)
  const bleed = Math.round(48 * pixelRatio);
  const bgW = w + bleed * 2;
  const bgH = h + bleed * 2;
  const coverScale = Math.max(bgW / natW, bgH / natH) * 1.06;
  const drawBgW = natW * coverScale;
  const drawBgH = natH * coverScale;
  const drawBgX = x - bleed + (bgW - drawBgW) / 2;
  const drawBgY = y - bleed + (bgH - drawBgH) / 2;

  ctx.save();
  ctx.filter = `blur(${Math.round(22 * pixelRatio)}px) brightness(0.66) saturate(1.08)`;
  ctx.drawImage(img, drawBgX, drawBgY, drawBgW, drawBgH);
  ctx.restore();

  // 3. Sharp full cover using exact object-contain math with generous padding
  const innerW = Math.max(1, w - pad * 2);
  const innerH = Math.max(1, h - pad * 2);
  const containScale = Math.min(innerW / natW, innerH / natH);
  const drawW = Math.round(natW * containScale);
  const drawH = Math.round(natH * containScale);
  const drawX = Math.round(x + (w - drawW) / 2);
  const drawY = Math.round(y + (h - drawH) / 2);

  // Subtle physical print drop shadow separating the cover from its blurred backdrop
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
  ctx.shadowBlur = Math.round(20 * pixelRatio);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.round(6 * pixelRatio);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();

  // Re-draw crisp cover on top without shadow bleed
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  ctx.restore();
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
  const pixelRatio = 2;

  // Explicitly verify every self-hosted font family/weight used by this preset
  await ensurePresetFontsLoaded(presetId);
  await waitForImages(element);

  // Allow two animation frames so fonts and auto-fit layout settle cleanly
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

  // Temporarily hide Photo panel inner DOM images during html-to-image serialization
  // so we never trigger Chromium's foreignObject blur/contain strip glitch, then
  // deterministically composite the cover directly onto the 2x output canvas.
  const photoPanel = element.querySelector<HTMLElement>('[data-photo-cover-panel="true"]');
  const hasPhotoSrc = Boolean(photoPanel?.dataset.photoSrc);
  const hiddenChildren: Array<{ el: HTMLElement; prev: string }> = [];
  if (photoPanel && hasPhotoSrc) {
    Array.from(photoPanel.children).forEach((child) => {
      if (child instanceof HTMLElement) {
        hiddenChildren.push({ el: child, prev: child.style.visibility });
        child.style.visibility = 'hidden';
      }
    });
  }

  let canvas: HTMLCanvasElement;
  try {
    canvas = await toCanvas(element, {
      width: spec.width,
      height: spec.height,
      pixelRatio,
      cacheBust: false,
      skipAutoScale: true,
      style: {
        transform: 'none',
        transformOrigin: 'top left',
        margin: '0',
      },
    });
    if (photoPanel && hasPhotoSrc) {
      await compositePhotoCoverPanel(canvas, element, pixelRatio);
    }
  } finally {
    hiddenChildren.forEach(({ el, prev }) => {
      el.style.visibility = prev;
    });
  }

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
