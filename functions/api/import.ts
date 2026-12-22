import { handleImportRequest } from '../../src/lib/importer.ts';

/**
 * Single Cloudflare Pages Function for Folio Card v0.1.
 * Handles:
 *   GET /api/import?url=<encoded-article-or-note-url>
 *   GET /api/import?image=<encoded-cover-image-url>  (CORS-safe export proxy)
 */
export const onRequest: PagesFunction = async (context) => {
  return handleImportRequest(context.request);
};
