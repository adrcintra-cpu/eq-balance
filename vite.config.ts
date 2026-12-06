import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleVisionAnalyze } from './server/vision/handler';
import { handleClientExtract } from './server/clients/extract';
import { handlePortalInvite, handlePortalLogin, handlePortalNotify } from './server/portal/handlers';
import type { Env, HandlerInput, HandlerOptions, HandlerResult } from './server/ai/common';

type Handler = (i: HandlerInput, e: Env, o?: HandlerOptions) => Promise<HandlerResult>;
const ROUTES: Record<string, Handler> = {
  '/api/vision/analyze': handleVisionAnalyze,
  '/api/clients/extract': handleClientExtract,
  '/api/portal/login': handlePortalLogin,
  '/api/portal/invite': handlePortalInvite,
  '/api/portal/notify': handlePortalNotify,
};

/**
 * Em desenvolvimento, atende as rotas /api/* com o mesmo código das funções
 * da Vercel. As variáveis sem prefixo VITE_ ficam apenas no servidor.
 */
function visionDevApi(env: Record<string, string>): Plugin {
  return {
    name: 'eq-vision-dev-api',
    configureServer(server) {
      for (const [route, handle] of Object.entries(ROUTES)) server.middlewares.use(route, (req, res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (c: Buffer) => {
          size += c.length;
          if (size > 6 * 1024 * 1024) { res.statusCode = 413; res.end(); req.destroy(); return; }
          chunks.push(c);
        });
        req.on('end', async () => {
          let body: unknown = null;
          try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch { /* corpo inválido */ }
          const out = await handle(
            { method: req.method ?? 'GET', headers: req.headers as Record<string, string>, body },
            (k) => env[k] ?? process.env[k],
            { allowDemo: true },
          );
          res.statusCode = out.status;
          res.setHeader('content-type', 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(JSON.stringify(out.body));
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), visionDevApi(env)],
    build: { chunkSizeWarningLimit: 2000 },
    server: { watch: { ignored: ['**/_to_delete/**'] } },
    test: { environment: 'node' },
  } as any;
});
