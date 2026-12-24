export const PADDLE_SCRIPT_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';
export const PADDLE_CLIENT_TOKEN = 'live_46cc3914b9a03c2f286377c9f8f';
export const PADDLE_PRICE_ID = 'pri_01mamvfhg4wpa9dvdtrk38ehyn';
export const CHECKOUT_LOAD_ERROR = "Checkout couldn't load. Please try again.";

interface PaddleCheckoutOpenOptions {
  items: Array<{ priceId: string; quantity: number }>;
}

interface PaddleInstance {
  Initialize: (options: { token: string }) => void;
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

/**
 * Lazily loads and initializes live Paddle.js on first purchase click, then opens
 * the overlay checkout for the one-time Studio license.
 */
export async function openStudioCheckout(): Promise<void> {
  const paddle = await loadPaddleScript();
  if (!initialized) {
    paddle.Initialize({ token: PADDLE_CLIENT_TOKEN });
    initialized = true;
  }
  paddle.Checkout.open({
    items: [{ priceId: PADDLE_PRICE_ID, quantity: 1 }],
  });
}
