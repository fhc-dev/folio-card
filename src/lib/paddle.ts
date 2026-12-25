export const PADDLE_SCRIPT_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';
export const PADDLE_CLIENT_TOKEN = 'live_46cc3914b9a03c2f286377c9f8f';
export const PADDLE_PRICE_ID = 'pri_01mamvfhg4wpa9dvdtrk38ehyn';
export const CHECKOUT_LOAD_ERROR = "Checkout couldn't load. Please try again.";

export interface CheckoutCompletedDetails {
  email?: string;
}

export type CheckoutCompletedCallback = (details: CheckoutCompletedDetails) => void;

export interface PaddleEvent {
  name?: string;
  data?: {
    customer?: {
      email?: string | null;
    } | null;
  } | null;
}

interface PaddleCheckoutOpenOptions {
  items: Array<{ priceId: string; quantity: number }>;
}

interface PaddleInstance {
  Initialize: (options: {
    token: string;
    eventCallback?: (event: PaddleEvent) => void;
  }) => void;
  Checkout: {
    open: (options: PaddleCheckoutOpenOptions) => void;
  };
}

declare global {
  interface Window {
    Paddle?: PaddleInstance;
  }
}

let loadPromise: Promise<PaddleInstance> | null = null;
let initialized = false;
let activeCheckoutCompletedHandler: CheckoutCompletedCallback | null = null;

export function setCheckoutCompletedHandler(handler: CheckoutCompletedCallback | null): void {
  activeCheckoutCompletedHandler = handler;
}

export function handlePaddleEvent(event: PaddleEvent): void {
  if (event?.name !== 'checkout.completed') return;
  const rawEmail = event.data?.customer?.email;
  const email = typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail.trim() : undefined;
  activeCheckoutCompletedHandler?.({ email });
}

function loadPaddleScript(): Promise<PaddleInstance> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error(CHECKOUT_LOAD_ERROR));
  }

  if (window.Paddle) {
    return Promise.resolve(window.Paddle);
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<PaddleInstance>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PADDLE_SCRIPT_URL}"]`
    );
    const script = existing ?? document.createElement('script');

    const fail = () => {
      loadPromise = null;
      script.remove();
      reject(new Error(CHECKOUT_LOAD_ERROR));
    };

    const onLoad = () => {
      if (window.Paddle) {
        resolve(window.Paddle);
      } else {
        fail();
      }
    };

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', fail, { once: true });

    if (!existing) {
      script.src = PADDLE_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return loadPromise;
}

export interface OpenStudioCheckoutOptions {
  onCheckoutCompleted?: CheckoutCompletedCallback;
}

/**
 * Lazily loads and initializes live Paddle.js on first purchase click, then opens
 * the overlay checkout for the one-time Studio license.
 */
export async function openStudioCheckout(
  options?: OpenStudioCheckoutOptions
): Promise<void> {
  setCheckoutCompletedHandler(options?.onCheckoutCompleted ?? null);
  const paddle = await loadPaddleScript();
  if (!initialized) {
    paddle.Initialize({
      token: PADDLE_CLIENT_TOKEN,
      eventCallback: handlePaddleEvent,
    });
    initialized = true;
  }
  paddle.Checkout.open({
    items: [{ priceId: PADDLE_PRICE_ID, quantity: 1 }],
  });
}
