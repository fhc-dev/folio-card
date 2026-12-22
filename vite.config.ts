import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleImportRequest } from './src/lib/importer.ts';

/** Mounts the exact same /api/import handler used by Cloudflare Pages inside Vite dev server. */
function localImportApiPlugin(): Plugin {
  return {
    name: 'folio-card-local-import-api',
    configureServer(server) {
      server.middlewares.use('/api/import', async (req, res) => {
        try {
          const origin = `http://${req.headers.host ?? 'localhost:5173'}`;
          const fullUrl = new URL(req.originalUrl ?? req.url ?? '/api/import', origin);
          const webRequest = new Request(fullUrl.toString(), {
            method: req.method ?? 'GET',
            headers: new Headers(
              Object.entries(req.headers).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string'
              )
            ),
          });
          const webResponse = await handleImportRequest(webRequest);
          res.statusCode = webResponse.status;
          webResponse.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const buffer = Buffer.from(await webResponse.arrayBuffer());
          res.end(buffer);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local API middleware error',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localImportApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
