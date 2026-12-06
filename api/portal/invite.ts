/** Função serverless da Vercel — área do cliente (invite). */
import { handlePortalInvite } from '../../server/portal/handlers.js';

export const config = { maxDuration: 30 };

export default async function handler(req: any, res: any) {
  const out = await handlePortalInvite({ method: req.method, headers: req.headers, body: req.body }, (k) => process.env[k]);
  res.setHeader('cache-control', 'no-store');
  res.status(out.status).json(out.body);
}
