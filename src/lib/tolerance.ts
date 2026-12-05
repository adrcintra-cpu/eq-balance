/**
 * Tolerância automática por plano.
 *
 *  ω  = RPM × 2 × π / 60                 (π = 3,14 como na planilha, configurável)
 *  U  = G × M / ω            [g·mm]      desbalanceamento residual total admissível
 *  Tᵢ = (fᵢ × U) / Rᵢ        [g]         tolerância de massa no raio de correção do plano i
 *
 * Plano único (estático): f₁ = 100 %, T₁ = U / R₁.
 * Dois planos: f₁ / f₂ conforme a regra configurada (padrão 50 % / 50 %).
 * A distribuição em dois planos é HIPÓTESE DE TESTE até a homologação pela
 * Equilíbrio Preditiva (Configurações → Parâmetros técnicos).
 *
 * Os resultados não são ajustados para coincidir com relatórios anteriores.
 */
import type { CompanySettings, PiMode, PlaneMeasure, Report, ToleranceRule } from '../types';
import { angularVelocity, usesTwoPlanes } from './calc';

const pos = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

export interface ResidualInput {
  g: number | null | undefined;
  massKg: number | null | undefined;
  rpm: number | null | undefined;
  mode?: PiMode;
}

/** U = G·M/ω em g·mm. */
export function residualUnbalance(i: ResidualInput): { omega: number; massG: number; U: number } | { error: string } {
  if (!pos(i.g)) return { error: 'Informe o grau de qualidade (G).' };
  if (!pos(i.massKg)) return { error: 'Informe o peso do rotor.' };
  if (!pos(i.rpm)) return { error: 'Informe a rotação de trabalho.' };
  const omega = angularVelocity(i.rpm, i.mode)!;
  const massG = i.massKg * 1000;
  return { omega, massG, U: (i.g * massG) / omega };
}

export interface Distribution {
  twoPlanes: boolean;
  rule: ToleranceRule;
  /** fração de U para cada plano (0–1); null quando a regra é manual */
  f1: number | null;
  f2: number | null;
  omega: number | null;
  massG: number | null;
  U: number | null;
  t1: number | null;
  t2: number | null;
  /** distribuição em dois planos ainda não homologada */
  hypothesis: boolean;
  errors: string[];
}

export interface DistributionInput extends ResidualInput {
  r1: number | null | undefined;
  r2: number | null | undefined;
  tipo: string;
  rule: ToleranceRule;
  p1Pct: number;
  homologated: boolean;
}

export function distributeTolerance(i: DistributionInput): Distribution {
  const twoPlanes = usesTwoPlanes(i.tipo);
  const res = residualUnbalance(i);
  const errors: string[] = [];
  let f1: number | null = 1;
  let f2: number | null = null;
  if (twoPlanes) {
    if (i.rule === 'manual') { f1 = null; f2 = null; }
    else if (i.rule === 'percentual') {
      const p = Math.min(100, Math.max(0, Number.isFinite(i.p1Pct) ? i.p1Pct : 50));
      f1 = p / 100; f2 = 1 - f1;
    } else { f1 = 0.5; f2 = 0.5; }
  }
  if ('error' in res) errors.push(res.error);
  if (!pos(i.r1)) errors.push('Informe o raio de correção P1.');
  if (twoPlanes && !pos(i.r2)) errors.push('Informe o raio de correção P2.');
  const U = 'error' in res ? null : res.U;
  const t1 = U != null && f1 != null && pos(i.r1) ? (f1 * U) / i.r1 : null;
  const t2 = twoPlanes && U != null && f2 != null && pos(i.r2) ? (f2 * U) / i.r2 : null;
  return {
    twoPlanes,
    rule: i.rule,
    f1, f2,
    omega: 'error' in res ? null : res.omega,
    massG: 'error' in res ? null : res.massG,
    U, t1, t2,
    hypothesis: twoPlanes && i.rule !== 'manual' && !i.homologated,
    errors,
  };
}

export function distributionFor(r: Report, s: Pick<CompanySettings, 'pi_modo' | 'regra_tolerancia' | 'tol_p1_pct' | 'regra_homologada'>): Distribution {
  return distributeTolerance({
    g: r.grau_g, massKg: r.peso_kg, rpm: r.rpm_trabalho, mode: s.pi_modo,
    r1: r.raio_p1, r2: r.raio_p2, tipo: r.tipo_balanceamento,
    rule: s.regra_tolerancia, p1Pct: s.tol_p1_pct, homologated: s.regra_homologada,
  });
}

/**
 * Aplica as tolerâncias calculadas ao relatório. Planos com ajuste manual
 * mantêm o valor adotado, mas têm o valor calculado atualizado para referência.
 */
export function applyAutoTolerances(r: Report, s: Parameters<typeof distributionFor>[1]): Report {
  const d = distributionFor(r, s);
  const plane = (m: PlaneMeasure, t: number | null): PlaneMeasure =>
    m.tolerancia_manual ? { ...m, tolerancia_calc: t } : { ...m, tolerancia_calc: t, tolerancia: t };
  return {
    ...r,
    p1: plane(r.p1, d.t1),
    p2: d.twoPlanes ? plane(r.p2, d.t2) : { ...r.p2, tolerancia_calc: null, tolerancia: r.p2.tolerancia_manual ? r.p2.tolerancia : null },
    tol_regra: s.regra_tolerancia,
    tol_p1_pct: d.twoPlanes ? Math.round((d.f1 ?? 0.5) * 1000) / 10 : 100,
    tol_homologada: s.regra_homologada,
    u_residual: d.U,
  };
}

/** Texto curto que descreve a regra aplicada (tela e PDF). */
export function ruleDescription(r: Pick<Report, 'tipo_balanceamento' | 'tol_regra' | 'tol_p1_pct' | 'tol_homologada'>): string {
  if (!usesTwoPlanes(r.tipo_balanceamento)) return 'Plano único: tolerância total no raio de correção P1.';
  if (r.tol_regra === 'manual') return 'Dois planos: tolerâncias registradas manualmente.';
  const p1 = r.tol_regra === 'igual' ? 50 : r.tol_p1_pct;
  const txt = `Dois planos: ${fmtPct(p1)} de U em P1 e ${fmtPct(100 - p1)} em P2, cada um no seu raio de correção.`;
  return r.tol_homologada ? txt : `${txt} Hipótese de teste pendente de homologação.`;
}

const fmtPct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
