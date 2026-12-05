/**
 * Função serverless da Vercel — EQ Vision.
 * Variáveis (Vercel → Settings → Environment Variables, SEM prefixo VITE_):
 *   VISION_PROVIDER, VISION_API_KEY, VISION_MODEL, VISION_RATE_LIMIT_PER_HOUR,
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import { handleVisionAnalyze } from '../../server/vision/handler.js';

export const config = { maxDuration: 60 };

export default async function handler(req: any, res: any) {
  const out = await handleVisionAnalyze(
    { method: req.method, headers: req.headers, body: req.body },
    (k) => process.env[k],
  );
  res.setHeader('cache-control', 'no-store');
  res.status(out.status).json(out.body);
}
