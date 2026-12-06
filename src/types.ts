export type Role = 'admin' | 'operator' | 'cliente';
export type ReportStatus = 'rascunho' | 'aguardando' | 'aprovado' | 'reprovado';
export type BalancingType = 'estatico' | 'dinamico' | 'estatico_momento' | 'estatico_dinamico';
export type RotorConfig = 'entre_mancais' | 'balanco_duplo' | 'balanco_esquerda' | 'balanco_direita';
export type PiMode = 'planilha' | 'exato';
export type ToleranceRule = 'igual' | 'percentual' | 'manual';

export interface Profile {
  id: string;
  nome: string;
  email: string;
  role: Role;
  ativo: boolean;
}

export interface Client {
  id: string;
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  responsavel: string;
  telefone: string;
  whatsapp: string;
  email: string;
  endereco: string;
  observacoes: string;
  created_at: string;
  updated_at: string;
}

export interface Equipment {
  id: string;
  client_id: string;
  identificacao: string;
  grupo: string;
  tipo_rotor: string;
  descricao: string;
  created_at: string;
}

export interface Photo {
  id: string;
  /** caminho no Storage (Supabase) ou chave no IndexedDB (demo) */
  path: string;
  legenda: string;
  ordem: number;
  principal: boolean;
  width: number;
  height: number;
}

export interface PlaneMeasure {
  inicial: number | null;
  ang_inicial: number | null;
  final: number | null;
  ang_final: number | null;
  /** tolerância adotada (g) — automática, salvo ajuste manual */
  tolerancia: number | null;
  /** tolerância calculada automaticamente (g) */
  tolerancia_calc: number | null;
  tolerancia_manual: boolean;
  justificativa: string;
  ajustado_por: string | null;
  ajustado_em: string | null;
}

export interface Report {
  id: string;
  numero: string;
  revisao: number;
  parent_id: string | null;
  op: string;
  client_id: string | null;
  equipment_id: string | null;
  data: string; // ISO datetime
  operador: string;
  equipamento_ident: string;
  grupo: string;
  tipo_rotor: string;
  descricao_servico: string;
  // identificação do componente (manual ou confirmada no EQ Vision)
  fabricante: string;
  modelo: string;
  numero_serie: string;
  descricao_componente: string;
  /** registro da sugestão da IA e do que o operador confirmou (auditoria) */
  identificacao_ia: VisionAudit | null;
  // técnicos
  rpm_trabalho: number | null;
  rpm_ensaio: number | null;
  peso_kg: number | null;
  potencia_cv: number | null;
  grau_g: number | null;
  raio_p1: number | null;
  raio_p2: number | null;
  tipo_balanceamento: BalancingType;
  dist_a: number | null;
  dist_b: number | null;
  dist_c: number | null;
  // geometria
  geometria: RotorConfig;
  // tolerância (registro da regra aplicada)
  tol_regra: ToleranceRule;
  tol_p1_pct: number;
  tol_homologada: boolean;
  /** desbalanceamento residual total admissível U = G·M/ω (g·mm) */
  u_residual: number | null;
  // resultados
  p1: PlaneMeasure;
  p2: PlaneMeasure;
  // conclusão
  observacoes: string;
  recomendacoes: string;
  norma: string;
  resp_execucao: string;
  resp_conferencia: string;
  data_aprovacao: string | null;
  status: ReportStatus;
  arquivado: boolean;
  demonstrativo: boolean;
  photos: Photo[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanySettings {
  nome_fantasia: string;
  razao_social: string;
  cnpj: string;
  endereco: string;
  telefone: string;
  whatsapp: string;
  email: string;
  site: string;
  /** data URL (demo) ou caminho no bucket branding */
  logo: string | null;
  timbrado: string | null;
  numero_prefixo: string;
  numero_proximo: number;
  numero_digitos: number;
  graus_qualidade: number[];
  pi_modo: PiMode;
  regra_tolerancia: ToleranceRule;
  /** percentual de U atribuído ao P1 na regra "percentual" (P2 = 100 − P1) */
  tol_p1_pct: number;
  /** marcado pelo administrador após homologação da Equilíbrio Preditiva */
  regra_homologada: boolean;
  norma_padrao: string;
  observacoes_padrao: string;
  recomendacoes_padrao: string;
  texto_rodape: string;
}

export const BALANCING_LABEL: Record<BalancingType, string> = {
  estatico: 'Estático',
  dinamico: 'Dinâmico',
  estatico_momento: 'Estático/Momento',
  estatico_dinamico: 'Estático/Dinâmico',
};

export const STATUS_LABEL: Record<ReportStatus, string> = {
  rascunho: 'Rascunho',
  aguardando: 'Aguardando conferência',
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
};

export const ROTOR_LABEL: Record<RotorConfig, string> = {
  entre_mancais: 'Planos entre mancais',
  balanco_duplo: 'Planos em balanço (externos)',
  balanco_esquerda: 'Balanço à esquerda',
  balanco_direita: 'Balanço à direita',
};

export const TOL_RULE_LABEL: Record<ToleranceRule, string> = {
  igual: '50% / 50% entre P1 e P2',
  percentual: 'Percentual configurado',
  manual: 'Sem distribuição automática',
};

// ---------------- EQ Vision ----------------
export interface VisionAudit {
  analisado_em: string;
  modelo: string;
  confianca: string;
  categoria: string | null;
  referencia_base_id: string | null;
  /** campo → { sugerido, aplicado, acao } */
  campos: Record<string, { sugerido: string | null; aplicado: string | null; acao: 'confirmado' | 'editado' | 'descartado' | 'mantido' }>;
  evidencias: string[];
  confirmar: string[];
  confirmado_por: string | null;
}

export interface VisionComponent {
  id: string;
  nome: string;
  aliases: string[];
  categoria: string;
  descricao: string;
  caracteristicas: string;
  balanceamento_usual: string;
  /** caminhos das fotografias de referência */
  fotos: string[];
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface VisionFeedback {
  id: string;
  report_id: string | null;
  sugerido_nome: string | null;
  sugerido_categoria: string | null;
  confianca: string;
  nome_confirmado: string;
  categoria: string;
  tipo_rotor: string;
  observacao: string;
  corrigido: boolean;
  validado: boolean;
  component_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AiUsage {
  id: string;
  user_id: string | null;
  /** eq_vision (identificação de componentes) ou clientes (leitura de documentos) */
  recurso?: string;
  provider: string;
  model: string;
  images: number;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number;
  status: 'ok' | 'erro';
  error: string | null;
  created_at: string;
}
