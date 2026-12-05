import { api, isDemo } from '../data';
import { blobToDataUrl } from '../lib/image';
import type { PhotoKind, VisionRequest, VisionResponse } from './schema';

export class VisionUnavailable extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

/** Envia as fotografias ao endpoint do servidor. A chave da IA nunca passa pelo navegador. */
export async function analyzeImages(shots: { blob: Blob; kind: PhotoKind }[]): Promise<VisionResponse> {
  const images = await Promise.all(
    shots.map(async (s) => {
      const url = await blobToDataUrl(s.blob);
      const [meta, data] = url.split(',');
      const media_type = (meta.match(/data:(.*?);/)?.[1] ?? 'image/jpeg') as 'image/jpeg';
      return { data, media_type, kind: s.kind };
    }),
  );
  const body: VisionRequest = { images };
  if (isDemo) {
    // modo demonstrativo local: a base de conhecimento está no navegador
    const [kb, fb] = await Promise.all([api.listVisionComponents(), api.listVisionFeedback()]);
    body.demo_knowledge = kb.map(({ id, nome, aliases, categoria, descricao, caracteristicas, balanceamento_usual }) => ({ id, nome, aliases, categoria, descricao, caracteristicas, balanceamento_usual }));
    body.demo_examples = fb.filter((f) => f.validado).slice(0, 25).map((f) => ({ nome_confirmado: f.nome_confirmado, categoria: f.categoria, tipo_rotor: f.tipo_rotor, observacao: f.observacao }));
  }
  const token = await api.getAccessToken();
  let res: Response;
  try {
    res = await fetch('/api/vision/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new VisionUnavailable('Sem conexão com o servidor do EQ Vision.', 'REDE');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.result) {
    const msg = json?.error?.message ?? (res.status === 404 ? 'Endpoint do EQ Vision não encontrado neste ambiente.' : `Falha na análise (HTTP ${res.status}).`);
    throw new VisionUnavailable(msg, json?.error?.code ?? `HTTP_${res.status}`);
  }
  return json as VisionResponse;
}
