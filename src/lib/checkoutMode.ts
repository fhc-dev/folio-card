export type CheckoutMode = 'demo' | 'paddle';

export const STUDIO_PREVIEW_STORAGE_KEY = 'folio-card:studio-preview';

/**
 * Resolves checkout mode from `VITE_CHECKOUT_MODE`.
 * Defaults to `'demo'` so portfolio builds never invoke paused live Paddle checkout.
 */
export function getCheckoutMode(
  raw: string | undefined = import.meta.env?.VITE_CHECKOUT_MODE
): CheckoutMode {
  return raw?.trim().toLowerCase() === 'paddle' ? 'paddle' : 'demo';
}

function getSafeSessionStorage(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Reads whether session-only Studio Preview is active.
 * Intentionally uses `sessionStorage` so preview never persists or forges a `FOLIO-1` key in `localStorage`.
 */
export function loadStudioPreview(storage?: Storage): boolean {
  const store = getSafeSessionStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(STUDIO_PREVIEW_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveStudioPreview(active: boolean, storage?: Storage): boolean {
  const store = getSafeSessionStorage(storage);
  if (!store) return false;
  try {
    if (active) {
      store.setItem(STUDIO_PREVIEW_STORAGE_KEY, '1');
    } else {
      store.removeItem(STUDIO_PREVIEW_STORAGE_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export function clearStudioPreview(storage?: Storage): boolean {
  return saveStudioPreview(false, storage);
}
