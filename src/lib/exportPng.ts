import { toPng } from 'html-to-image';
import { RATIO_SPECS, type AspectRatio } from '../types/folio';

interface ExportOptions {
  element: HTMLElement;
  ratio: AspectRatio;
  filename: string;
}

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
 * Exports a canonical-sized card DOM node to a crisp 2x PNG (>= 2160px wide)
 * after awaiting `document.fonts.ready` and image decode.
 */
export async function exportCardAsPng({ element, ratio, filename }: ExportOptions): Promise<void> {
  const spec = RATIO_SPECS[ratio];

  // Wait for Fontshare / Google Fonts to finish loading
  if ('fonts' in document && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await waitForImages(element);

  // One extra frame so fonts & layout settle cleanly
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  const options = {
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
  };

  let dataUrl: string;
  try {
    dataUrl = await toPng(element, options);
  } catch {
    // Fallback: skip external stylesheet font embedding if a third-party stylesheet denies CORS read
    dataUrl = await toPng(element, { ...options, skipFonts: true });
  }

  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
