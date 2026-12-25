import {
  handlePaddleWebhookRequest,
  type PaddleWebhookEnv,
} from '../../../src/lib/paddleWebhook.ts';

/**
 * Cloudflare Pages Function for Paddle webhook verification and idempotent fulfillment.
 * Handles:
 *   POST /api/webhooks/paddle
 *
 * Fails closed with HTTP 503 until PADDLE_WEBHOOK_SECRET and the D1 DB binding
 * are configured in Cloudflare Pages.
 */
export const onRequest: PagesFunction<PaddleWebhookEnv> = async (context) => {
  return handlePaddleWebhookRequest(context.request, context.env);
};
