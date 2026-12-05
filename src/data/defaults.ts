import type { CompanySettings, PlaneMeasure, Report } from '../types';
import { applyAutoTolerances } from '../lib/tolerance';
import { uid } from '../lib/format';

/** Graus de qualidade ISO 1940-1 / ISO 21940-11 */
export const ISO_GRADES = [0.4, 1, 2.5, 6.3, 16, 40, 100, 250, 630, 1600, 4000];

export const DEFAULT_SETTINGS: CompanySettings = {
  nome_fantasia: 'Equilíbrio Preditiva',
  razao_social: 'Equilíbrio Service Ltda.',
  cnpj: '',
  endereco: 'Rua Oswaldo João Hergert, 1041 – Jardim Santa Adélia – CEP 13.482-751 – Limeira/SP',
  telefone: '(19) 3495-0176',
  whatsapp: '',
  email: '',
  site: 'equilibrio-preditiva.vercel.app',
  logo: null,
  timbrado: null,
  numero_prefixo: 'EQ',
  numero_proximo: 1,
  numero_digitos: 4,
  graus_qualidade: ISO_GRADES,
  pi_modo: 'planilha',
  regra_tolerancia: 'igual',
  tol_p1_pct: 50,
  regra_homologada: false,
  norma_padrao: 'ISO 1940-1',
  observacoes_padrao:
    'O rotor foi balanceado conforme norma ISO 1940. O cubo do parafusado no rotor não pode ser solto. A desatenção a esta observação resultará na perda do balanceamento!',
  recomendacoes_padrao: '',
  texto_rodape: '',
};

export const emptyPlane = (): PlaneMeasure => ({
  inicial: null, ang_inicial: null, final: null, ang_final: null, tolerancia: null,
  tolerancia_calc: null, tolerancia_manual: false, justificativa: '', ajustado_por: null, ajustado_em: null,
});

export function newReport(s: CompanySettings, operador: string, userId: string | null): Report {
  const now = new Date().toISOString();
  return {
    id: uid(),
    numero: '',
    revisao: 0,
    parent_id: null,
    op: '',
    client_id: null,
    equipment_id: null,
    data: now,
    operador,
    equipamento_ident: '',
    grupo: '',
    tipo_rotor: '',
    descricao_servico: '',
    fabricante: '',
    modelo: '',
    numero_serie: '',
    descricao_componente: '',
    identificacao_ia: null,
    rpm_trabalho: null,
    rpm_ensaio: null,
    peso_kg: null,
    potencia_cv: null,
    grau_g: 6.3,
    raio_p1: null,
    raio_p2: null,
    tipo_balanceamento: 'dinamico',
    dist_a: null,
    dist_b: null,
    dist_c: null,
    geometria: 'entre_mancais',
    tol_regra: s.regra_tolerancia,
    tol_p1_pct: s.tol_p1_pct,
    tol_homologada: s.regra_homologada,
    u_residual: null,
    p1: emptyPlane(),
    p2: emptyPlane(),
    observacoes: s.observacoes_padrao,
    recomendacoes: s.recomendacoes_padrao,
    norma: s.norma_padrao,
    resp_execucao: operador,
    resp_conferencia: '',
    data_aprovacao: null,
    status: 'rascunho',
    arquivado: false,
    demonstrativo: false,
    photos: [],
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
}

/** Completa relatórios gravados antes da tolerância automática. */
export function normalizeReport(r: Report): Report {
  return {
    ...r,
    fabricante: r.fabricante ?? '',
    modelo: r.modelo ?? '',
    numero_serie: r.numero_serie ?? '',
    descricao_componente: r.descricao_componente ?? '',
    identificacao_ia: r.identificacao_ia ?? null,
    tol_regra: r.tol_regra ?? 'manual',
    tol_p1_pct: r.tol_p1_pct ?? 50,
    tol_homologada: r.tol_homologada ?? false,
    u_residual: r.u_residual ?? null,
    p1: { ...emptyPlane(), ...r.p1, tolerancia_manual: r.p1?.tolerancia_manual ?? false },
    p2: { ...emptyPlane(), ...r.p2, tolerancia_manual: r.p2?.tolerancia_manual ?? false },
  };
}

export { applyAutoTolerances };
