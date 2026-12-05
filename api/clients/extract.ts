/** Função serverless da Vercel — leitura de documentos para importação de clientes. */
import { handleClientExtract } from '../../server/clients/extract.js';

export const config = { maxDuration: 90 };

export default async function handler(req: any, res: any) {
  const out = await handleClientExtract({ method: req.method, headers: req.headers, body: req.body }, (k) => process.env[k]);
  res.setHeader('cache-control', 'no-store');
  res.status(out.status).json(out.body);
}
