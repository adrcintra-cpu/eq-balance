import { api } from '../data';
import { blobToDataUrl, compressImage } from '../lib/image';
import type { ClientExtractRequest, ClientExtractResponse } from './extractSchema';

export const MAX_PDF_BYTES = 3 * 1024 * 1024;

/** Envia um documento ao servidor para leitura pela IA. A chave nunca passa pelo navegador. */
export async function extractFromDocument(file: File): Promise<ClientExtractResponse> {
  let blob: Blob = file;
  let media_type: ClientExtractRequest['file']['media_type'];
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF_BYTES) throw new Error('PDF acima de 3 MB. Divida o arquivo ou exporte em menor resolução.');
    media_type = 'application/pdf';
  } else if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    blob = (await compressImage(file, 2000, 0.85)).blob; // texto legível; JPEG
    media_type = 'image/jpeg';
  } else {
    throw new Error('Formato não suportado. Use PDF ou imagem.');
  }
  const data = (await blobToDataUrl(blob)).split(',')[1];
  const token = await api.getAccessToken();
  let res: Response;
  try {
    res = await fetch('/api/clients/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ file: { data, media_type, filename: file.name } } satisfies ClientExtractRequest),
    });
  } catch {
    throw new Error('Sem conexão com o servidor.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.result) throw new Error(json?.error?.message ?? `Falha na leitura (HTTP ${res.status}).`);
  return json as ClientExtractResponse;
}
