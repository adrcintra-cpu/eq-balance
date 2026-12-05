/**
 * Extração de dados cadastrais de clientes a partir de documentos (PDF ou imagem).
 * Compartilhado entre frontend e backend.
 */
import type { Confidence } from '../vision/schema.js';

export interface ExtractedClient {
  razao_social: string | null;
  nome_fantasia: string | null;
  cnpj: string | null;
  responsavel: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  endereco: string | null;
  observacoes: string | null;
}

export interface ClientExtractOutput {
  documento_legivel: boolean;
  tipo_documento: string | null;
  clientes: ExtractedClient[];
  confianca_qualitativa: Confidence;
  campos_pendentes: string[];
  observacao: string | null;
}

export interface ClientExtractRequest {
  file: { data: string; media_type: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'; filename: string };
}

export interface ClientExtractResponse {
  result: ClientExtractOutput;
  usage: { provider: string; model: string; input_tokens: number | null; output_tokens: number | null; latency_ms: number };
}

const str = { type: ['string', 'null'] } as const;
const CLIENT_KEYS = ['razao_social', 'nome_fantasia', 'cnpj', 'responsavel', 'telefone', 'whatsapp', 'email', 'endereco', 'observacoes'] as const;

export const CLIENT_EXTRACT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    documento_legivel: { type: 'boolean' },
    tipo_documento: str,
    clientes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(CLIENT_KEYS.map((k) => [k, str])),
        required: [...CLIENT_KEYS],
      },
    },
    confianca_qualitativa: { type: 'string', enum: ['alta', 'media', 'baixa'] },
    campos_pendentes: { type: 'array', items: { type: 'string' } },
    observacao: str,
  },
  required: ['documento_legivel', 'tipo_documento', 'clientes', 'confianca_qualitativa', 'campos_pendentes', 'observacao'],
} as const;

export function sanitizeClientExtract(x: any): ClientExtractOutput {
  const s = (v: any, max = 400): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const clientes: ExtractedClient[] = Array.isArray(x?.clientes)
    ? x.clientes.slice(0, 200).map((c: any) => Object.fromEntries(CLIENT_KEYS.map((k) => [k, s(c?.[k], k === 'observacoes' || k === 'endereco' ? 1000 : 300)])) as unknown as ExtractedClient)
      .filter((c: ExtractedClient) => CLIENT_KEYS.some((k) => c[k]))
    : [];
  return {
    documento_legivel: x?.documento_legivel === true,
    tipo_documento: s(x?.tipo_documento),
    clientes,
    confianca_qualitativa: ['alta', 'media', 'baixa'].includes(x?.confianca_qualitativa) ? x.confianca_qualitativa : 'baixa',
    campos_pendentes: Array.isArray(x?.campos_pendentes) ? x.campos_pendentes.map((v: any) => s(v)).filter(Boolean).slice(0, 12) : [],
    observacao: s(x?.observacao, 1000),
  };
}
