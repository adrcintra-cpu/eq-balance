/**
 * EQ Vision — contrato de dados compartilhado entre o frontend e o backend.
 * (Sem dependências de navegador ou Node: importado pelos dois lados.)
 *
 * O modelo de IA é obrigado a responder no formato VisionModelOutput,
 * definido pela Equilíbrio Preditiva (Structured Outputs / ferramenta forçada).
 */

/** Sugestões de categoria para o seletor da conferência (a IA pode usar outro termo). */
export const VISION_CATEGORIES = [
  'Rotor centrífugo',
  'Rotor axial',
  'Ventilação industrial',
  'Ventilador industrial',
  'Exaustor',
  'Rotor de motor elétrico',
  'Eixo',
  'Polia',
  'Rotor de bomba',
  'Turbina',
  'Acoplamento',
  'Cilindro',
  'Rolo industrial',
  'Outro componente rotativo',
] as const;

export const CONFIDENCE = ['alta', 'media', 'baixa'] as const;
export type Confidence = (typeof CONFIDENCE)[number];

export const PHOTO_KINDS = ['frontal', 'lateral', 'placa', 'detalhe', 'outra'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const PHOTO_KIND_LABEL: Record<PhotoKind, string> = {
  frontal: 'Vista frontal',
  lateral: 'Vista lateral',
  placa: 'Placa de identificação',
  detalhe: 'Detalhe',
  outra: 'Complementar',
};

export type BalancingSuggestion = 'estatico' | 'dinamico' | 'estatico_momento' | 'estatico_dinamico';
export type GeometrySuggestion = 'entre_mancais' | 'balanco_duplo' | 'balanco_esquerda' | 'balanco_direita';

/** Formato de resposta do modelo, definido pela Equilíbrio Preditiva. */
export interface VisionModelOutput {
  identificado: boolean;
  nome_componente: string | null;
  categoria: string | null;
  grupo: string | null;
  tipo_rotor: string | null;
  descricao_tecnica: string | null;
  aplicacao_provavel: string | null;
  material_aparente: string | null;
  fabricante: string | null;
  modelo: string | null;
  numero_serie: string | null;
  potencia_cv: number | null;
  rotacao_rpm: number | null;
  peso_kg: number | null;
  raio_p1_mm: number | null;
  raio_p2_mm: number | null;
  tipo_balanceamento_sugerido: BalancingSuggestion | null;
  geometria_sugerida: GeometrySuggestion | null;
  confianca_qualitativa: Confidence;
  evidencias_visuais: string[];
  identificacoes_alternativas: string[];
  campos_pendentes: string[];
  recomendacao: string | null;
}

const BAL: readonly BalancingSuggestion[] = ['estatico', 'dinamico', 'estatico_momento', 'estatico_dinamico'];
const GEO: readonly GeometrySuggestion[] = ['entre_mancais', 'balanco_duplo', 'balanco_esquerda', 'balanco_direita'];
const str = { type: ['string', 'null'] } as const;
const num = { type: ['number', 'null'] } as const;

/** JSON Schema estrito do formato acima (todos os campos obrigatórios; null quando não houver evidência). */
export const VISION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    identificado: { type: 'boolean' },
    nome_componente: str,
    categoria: str,
    grupo: str,
    tipo_rotor: str,
    descricao_tecnica: str,
    aplicacao_provavel: str,
    material_aparente: str,
    fabricante: str,
    modelo: str,
    numero_serie: str,
    potencia_cv: num,
    rotacao_rpm: num,
    peso_kg: num,
    raio_p1_mm: num,
    raio_p2_mm: num,
    tipo_balanceamento_sugerido: { type: ['string', 'null'], enum: [...BAL, null] },
    geometria_sugerida: { type: ['string', 'null'], enum: [...GEO, null] },
    confianca_qualitativa: { type: 'string', enum: [...CONFIDENCE] },
    evidencias_visuais: { type: 'array', items: { type: 'string' } },
    identificacoes_alternativas: { type: 'array', items: { type: 'string' } },
    campos_pendentes: { type: 'array', items: { type: 'string' } },
    recomendacao: str,
  },
  required: [
    'identificado', 'nome_componente', 'categoria', 'grupo', 'tipo_rotor', 'descricao_tecnica', 'aplicacao_provavel',
    'material_aparente', 'fabricante', 'modelo', 'numero_serie', 'potencia_cv', 'rotacao_rpm', 'peso_kg', 'raio_p1_mm',
    'raio_p2_mm', 'tipo_balanceamento_sugerido', 'geometria_sugerida', 'confianca_qualitativa', 'evidencias_visuais',
    'identificacoes_alternativas', 'campos_pendentes', 'recomendacao',
  ],
} as const;

/** Valida a resposta campo a campo (tipos, faixas plausíveis e listas fechadas). Campos extras são descartados. */
export function sanitizeModelOutput(x: any): VisionModelOutput {
  const s = (v: any): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 1200) : null);
  const n = (v: any, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : null);
  const arr = (v: any, k = 12) =>
    Array.isArray(v)
      ? v.map((z) => s(typeof z === 'string' ? z : z?.nome ? `${z.nome}${z.motivo ? ` — ${z.motivo}` : ''}` : null)).filter((z): z is string => !!z).slice(0, k)
      : [];
  const pick = <T extends string>(v: any, allowed: readonly T[]): T | null => (allowed.includes(v) ? v : null);
  return {
    identificado: x?.identificado === true,
    nome_componente: s(x?.nome_componente),
    categoria: s(x?.categoria),
    grupo: s(x?.grupo),
    tipo_rotor: s(x?.tipo_rotor),
    descricao_tecnica: s(x?.descricao_tecnica),
    aplicacao_provavel: s(x?.aplicacao_provavel),
    material_aparente: s(x?.material_aparente),
    fabricante: s(x?.fabricante),
    modelo: s(x?.modelo),
    numero_serie: s(x?.numero_serie),
    potencia_cv: n(x?.potencia_cv, 200000),
    rotacao_rpm: n(x?.rotacao_rpm, 200000),
    peso_kg: n(x?.peso_kg, 500000),
    raio_p1_mm: n(x?.raio_p1_mm, 20000),
    raio_p2_mm: n(x?.raio_p2_mm, 20000),
    tipo_balanceamento_sugerido: pick(x?.tipo_balanceamento_sugerido, BAL),
    geometria_sugerida: pick(x?.geometria_sugerida, GEO),
    confianca_qualitativa: pick(x?.confianca_qualitativa, CONFIDENCE) ?? 'baixa',
    evidencias_visuais: arr(x?.evidencias_visuais),
    identificacoes_alternativas: arr(x?.identificacoes_alternativas, 5),
    campos_pendentes: arr(x?.campos_pendentes),
    recomendacao: s(x?.recomendacao),
  };
}

// ---------------- base de conhecimento ----------------
export interface VisionKnowledgeItem {
  id: string;
  nome: string;
  aliases: string[];
  categoria: string;
  descricao: string;
  caracteristicas: string;
  balanceamento_usual: string;
}

export interface VisionValidatedExample {
  nome_confirmado: string;
  categoria: string;
  tipo_rotor: string;
  observacao: string;
}

// ---------------- endpoint ----------------
export interface VisionImageInput {
  /** base64 sem prefixo data: */
  data: string;
  media_type: 'image/jpeg' | 'image/png' | 'image/webp';
  kind: PhotoKind;
}

export interface VisionRequest {
  images: VisionImageInput[];
  /** somente no modo demonstrativo local (sem Supabase); ignorado em produção */
  demo_knowledge?: VisionKnowledgeItem[];
  demo_examples?: VisionValidatedExample[];
}

export interface VisionUsage {
  provider: string;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number;
  images: number;
}

export interface VisionResponse {
  /** resposta do modelo no formato definido, já validada */
  result: VisionModelOutput;
  usage: VisionUsage;
}

// ---------------- leitura de placa (conversão de unidade, sem estimativa) ----------------
/** Procura potência em kW/hp/cv num texto (ex.: evidência "Placa indica 22 kW") e converte para CV. */
export function plateToCV(text: string | null): number | null {
  if (!text) return null;
  const m = text.replace(/\s/g, '').toLowerCase().match(/([\d.,]+)(cv|hp|kw)/);
  if (!m) return null;
  const n = Number(m[1].includes(',') ? m[1].replace(/\./g, '').replace(',', '.') : m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (m[2] === 'kw') return Math.round(n * 1.35962 * 100) / 100;
  if (m[2] === 'hp') return Math.round(n * 1.01387 * 100) / 100;
  return n;
}

/** Extrai RPM de um texto (ex.: "1.765 rpm", "1750 min-1"). */
export function plateToRPM(text: string | null): number | null {
  if (!text) return null;
  const m = text.replace(/\s/g, '').toLowerCase().match(/([\d.,]+)(rpm|min-1|min⁻¹|1\/min)/);
  if (!m) return null;
  const n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}
