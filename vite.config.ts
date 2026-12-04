import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin, type ViteDevServer, type PreviewServer } from 'vite';

/**
 * Serves /api/analyze from the same process in `vite dev` and `vite preview`,
 * so `npm run dev` / `npm start` is the only command needed locally.
 * In production the identical handler runs as a Vercel function (api/analyze.ts).
 */
function apiPlugin(): Plugin {
  const mount = (server: ViteDevServer | PreviewServer, load: () => Promise<typeof import('./server/analyze')>) => {
    server.middlewares.use('/api/analyze', async (req: IncomingMessage, res: ServerResponse) => {
      const mod = await load();
      const send = (r: { status: number; body: unknown }) => {
        res.statusCode = r.status;
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-store');
        res.end(JSON.stringify(r.body));
      };
      if (req.method === 'GET') return send(mod.health());
      if (req.method !== 'POST') return send({ status: 405, body: { error: 'Method not allowed' } });
      let raw = '';
      for await (const chunk of req) raw += chunk;
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return send({ status: 400, body: { error: 'Invalid JSON.' } });
      }
      send(await mod.handleAnalyze(body, undefined, 'local')); // no rate limit for local runs
    });
  };
  return {
    name: 'clauseradar-api',
    configureServer(server) {
      mount(server, () => server.ssrLoadModule('/server/analyze.ts') as Promise<typeof import('./server/analyze')>);
    },
    configurePreviewServer(server) {
      mount(server, () => import('./server/analyze'));
    },
  };
}

export default defineConfig({
  plugins: [react(), apiPlugin()],
  server: { port: 5173 },
  preview: { port: 5173 },
  build: { chunkSizeWarningLimit: 1500 },
  test: { include: ['test/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
