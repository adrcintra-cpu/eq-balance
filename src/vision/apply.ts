/**
 * Conferência das sugestões do EQ Vision e aplicação no relatório.
 * Regras:
 *  - nada é gravado sem ação do operador;
 *  - valores já preenchidos só são substituídos com "Substituir";
 *  - rotação, peso e raios de correção (entradas do cálculo) nunca vêm marcados
 *    para uso: exigem confirmação explícita do operador.
 */
import type { BalancingType, Report, RotorConfig, VisionAudit } from '../types';
import { BALANCING_LABEL, ROTOR_LABEL } from '../types';
import { fmtNum, parseNum } from '../lib/format';
import { plateToCV, type VisionModelOutput } from './schema';

export type FieldKey =
  | 'equipamento_ident' | 'grupo' | 'tipo_rotor' | 'descricao_componente' | 'fabricante' | 'modelo' | 'numero_serie'
  | 'potencia_cv' | 'rpm_trabalho' | 'peso_kg' | 'raio_p1' | 'raio_p2' | 'tipo_balanceamento' | 'geometria';

export type Action = 'aplicar' | 'descartar' | 'manter';

export interface ReviewField {
  key: FieldKey;
  label: string;
  kind: 'text' | 'textarea' | 'number' | 'select';
  unit?: string;
  options?: { value: string; label: string }[];
  /** sugestão original da IA (texto exibido) */
  suggested: string | null;
  /** valor editável que será aplicado */
  value: string;
  /** valor inicial proposto (para saber se o operador editou) */
  initial: string;
  /** valor atual no relatório (texto) */
  current: string;
  action: Action;
  /** entrada de cálculo: só aplicada com confirmação explícita */
  critical?: boolean;
  note?: string;
}

const NUM_KEYS: FieldKey[] = ['potencia_cv', 'rpm_trabalho', 'peso_kg', 'raio_p1', 'raio_p2'];
const txt = (v: unknown) => (v == null ? '' : String(v));
const numTxt = (n: number | null, d = 2) => (n == null ? '' : fmtNum(n, d).replace(/\./g, ''));

function currentText(r: Report, k: FieldKey): string {
  if (NUM_KEYS.includes(k)) {
    const v = r[k as 'potencia_cv'] as number | null;
    return v != null ? numTxt(v, k === 'rpm_trabalho' ? 0 : 2) : '';
  }
  if (k === 'tipo_balanceamento') return r.tipo_balanceamento;
  if (k === 'geometria') return r.geometria;
  return txt(r[k]);
}

/** Tipo e geometria têm valor padrão: só contam como "do operador" se ele já avançou nos dados técnicos. */
function hasOperatorValue(r: Report, k: FieldKey): boolean {
  if (k === 'tipo_balanceamento' || k === 'geometria') return r.dist_a != null || r.rpm_trabalho != null || r.p1.inicial != null;
  return currentText(r, k).trim() !== '';
}

export function buildReview(res: VisionModelOutput, r: Report): ReviewField[] {
  const desc = [res.descricao_tecnica, res.material_aparente && `Material aparente: ${res.material_aparente}.`, res.aplicacao_provavel && `Aplicação provável: ${res.aplicacao_provavel}.`]
    .filter(Boolean).join(' ');

  // potência: valor em cv da IA; se a placa estiver em kW/hp, o sistema converte a partir da evidência registrada
  const plateEvidence = res.potencia_cv == null ? res.evidencias_visuais.find((e) => plateToCV(e) != null && /kw|hp/i.test(e)) ?? null : null;
  const cv = res.potencia_cv ?? (plateEvidence ? plateToCV(plateEvidence) : null);

  const raw: Omit<ReviewField, 'action' | 'current' | 'initial'>[] = [
    { key: 'equipamento_ident', label: 'Identificação do equipamento', kind: 'text', suggested: res.nome_componente, value: txt(res.nome_componente) },
    { key: 'grupo', label: 'Grupo do equipamento', kind: 'text', suggested: res.grupo, value: txt(res.grupo) },
    { key: 'tipo_rotor', label: 'Tipo de rotor', kind: 'text', suggested: res.tipo_rotor, value: txt(res.tipo_rotor) },
    { key: 'descricao_componente', label: 'Descrição técnica do componente', kind: 'textarea', suggested: desc || null, value: desc },
    { key: 'fabricante', label: 'Fabricante', kind: 'text', suggested: res.fabricante, value: txt(res.fabricante) },
    { key: 'modelo', label: 'Modelo', kind: 'text', suggested: res.modelo, value: txt(res.modelo) },
    { key: 'numero_serie', label: 'Número de série', kind: 'text', suggested: res.numero_serie, value: txt(res.numero_serie) },
    {
      key: 'potencia_cv', label: 'Potência', kind: 'number', unit: 'CV', suggested: cv != null ? `${numTxt(cv)} CV` : null, value: numTxt(cv),
      note: plateEvidence ? `Convertido pelo sistema a partir de “${plateEvidence}”.` : undefined,
    },
    {
      key: 'rpm_trabalho', label: 'Rotação de trabalho', kind: 'number', unit: 'RPM', critical: true,
      suggested: res.rotacao_rpm != null ? `${numTxt(res.rotacao_rpm, 0)} RPM` : null, value: numTxt(res.rotacao_rpm, 0),
      note: res.rotacao_rpm != null ? 'Rotação lida na placa (geralmente do motor). Em acionamento por correias o rotor gira em outra rotação — confirme antes de usar.' : undefined,
    },
    {
      key: 'peso_kg', label: 'Peso do rotor', kind: 'number', unit: 'kg', critical: true,
      suggested: res.peso_kg != null ? `${numTxt(res.peso_kg)} kg` : null, value: numTxt(res.peso_kg),
      note: res.peso_kg != null ? 'Use somente se o valor constar em placa ou documento do próprio rotor. Entra no cálculo da tolerância.' : undefined,
    },
    {
      key: 'raio_p1', label: 'Raio de correção P1', kind: 'number', unit: 'mm', critical: true,
      suggested: res.raio_p1_mm != null ? `${numTxt(res.raio_p1_mm)} mm` : null, value: numTxt(res.raio_p1_mm),
      note: res.raio_p1_mm != null ? 'Confirme com medição. Entra no cálculo da tolerância.' : undefined,
    },
    {
      key: 'raio_p2', label: 'Raio de correção P2', kind: 'number', unit: 'mm', critical: true,
      suggested: res.raio_p2_mm != null ? `${numTxt(res.raio_p2_mm)} mm` : null, value: numTxt(res.raio_p2_mm),
      note: res.raio_p2_mm != null ? 'Confirme com medição. Entra no cálculo da tolerância.' : undefined,
    },
    {
      key: 'tipo_balanceamento', label: 'Tipo de balanceamento', kind: 'select',
      options: (Object.keys(BALANCING_LABEL) as BalancingType[]).map((k) => ({ value: k, label: BALANCING_LABEL[k] })),
      suggested: res.tipo_balanceamento_sugerido ? BALANCING_LABEL[res.tipo_balanceamento_sugerido] : null,
      value: res.tipo_balanceamento_sugerido ?? '',
    },
    {
      key: 'geometria', label: 'Configuração geométrica', kind: 'select',
      options: (Object.keys(ROTOR_LABEL) as RotorConfig[]).map((k) => ({ value: k, label: ROTOR_LABEL[k] })),
      suggested: res.geometria_sugerida ? ROTOR_LABEL[res.geometria_sugerida] : null,
      value: res.geometria_sugerida ?? '',
    },
  ];

  return raw
    // entradas de cálculo sem sugestão não aparecem na conferência (são preenchidas no formulário)
    .filter((f) => !(f.critical && !f.value))
    .map((f) => {
      const operator = hasOperatorValue(r, f.key);
      const hasSuggestion = f.value.trim() !== '';
      const action: Action = operator ? 'manter' : !hasSuggestion || f.critical ? 'descartar' : 'aplicar';
      return { ...f, initial: f.value, current: operator ? currentText(r, f.key) : '', action };
    });
}

export function applyReview(
  r: Report,
  fields: ReviewField[],
  res: VisionModelOutput,
  meta: { modelo: string; categoria: string | null; confirmadoPor: string | null },
): Report {
  const next: Report = { ...r };
  const campos: VisionAudit['campos'] = {};
  for (const f of fields) {
    const acao: VisionAudit['campos'][string]['acao'] =
      f.action === 'aplicar' ? (f.value.trim() === f.initial.trim() ? 'confirmado' : 'editado') : f.action === 'manter' ? 'mantido' : 'descartado';
    campos[f.key] = { sugerido: f.suggested, aplicado: f.action === 'aplicar' ? f.value : null, acao };
    if (f.action !== 'aplicar' || !f.value.trim()) continue;
    if (NUM_KEYS.includes(f.key)) {
      const v = parseNum(f.value);
      if (v != null && v > 0) (next as unknown as Record<string, number>)[f.key] = v;
    } else if (f.key === 'tipo_balanceamento') next.tipo_balanceamento = f.value as BalancingType;
    else if (f.key === 'geometria') next.geometria = f.value as RotorConfig;
    else (next as unknown as Record<string, string>)[f.key] = f.value.trim();
  }
  next.identificacao_ia = {
    analisado_em: new Date().toISOString(),
    modelo: meta.modelo,
    confianca: res.confianca_qualitativa,
    categoria: meta.categoria,
    referencia_base_id: null,
    campos,
    evidencias: res.evidencias_visuais,
    confirmar: res.campos_pendentes,
    confirmado_por: meta.confirmadoPor,
  };
  return next;
}
