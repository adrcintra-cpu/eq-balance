/**
 * Cálculos de balanceamento — reprodução da planilha
 * "Calculo Tolerancia Balanceamento.xls" (Plan1).
 *
 * A planilha calcula  W = RPM × 2 × 3,14 / 60  (π truncado em 3,14)
 * e  Tolerância(g) = (G × M[g]) / (W × R[mm]).
 * Exemplo da planilha: G 6,3 · 150.000 g · 600 mm · 1.450 RPM
 *   → W = 151,7666…  → T = 10,37777… g
 *
 * Por padrão usamos π = 3,14 para bater com a planilha. O modo "exato"
 * (Math.PI) fica disponível em Configurações, a critério da Equilíbrio.
 * A aprovação definitiva das fórmulas é da Equilíbrio Preditiva.
 */
import type { PiMode, PlaneMeasure } from '../types';

export const PI_PLANILHA = 3.14;

export function piFor(mode: PiMode = 'planilha'): number {
  return mode === 'exato' ? Math.PI : PI_PLANILHA;
}

const isPos = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Velocidade angular ω (rad/s). Retorna null se RPM inválido. */
export function angularVelocity(rpm: number | null | undefined, mode: PiMode = 'planilha'): number | null {
  if (!isPos(rpm)) return null;
  return (rpm * 2 * piFor(mode)) / 60;
}

export interface ToleranceInput {
  g: number | null | undefined;
  massKg: number | null | undefined;
  radiusMm: number | null | undefined;
  rpm: number | null | undefined;
  mode?: PiMode;
}

export interface ToleranceResult {
  omega: number;
  massG: number;
  tolerance: number; // gramas, total do rotor no raio informado
}

export type ToleranceError = { error: string };

/** Tolerância de massa residual (g) — total, sem divisão entre planos. */
export function massTolerance(i: ToleranceInput): ToleranceResult | ToleranceError {
  if (!isPos(i.g)) return { error: 'Informe o grau de qualidade (G).' };
  if (!isPos(i.massKg)) return { error: 'Informe o peso do rotor (kg).' };
  if (!isPos(i.radiusMm)) return { error: 'Informe o raio de correção (mm).' };
  if (!isPos(i.rpm)) return { error: 'Informe a rotação de trabalho (RPM).' };
  const omega = angularVelocity(i.rpm, i.mode)!;
  const massG = i.massKg * 1000;
  return { omega, massG, tolerance: (i.g * massG) / (omega * i.radiusMm) };
}

export function isError(r: ToleranceResult | ToleranceError): r is ToleranceError {
  return 'error' in r;
}

/** Percentual de redução do desbalanceamento. */
export function reductionPct(initial: number | null, final: number | null): number | null {
  if (!isPos(initial) || final == null || !Number.isFinite(final) || final < 0) return null;
  return ((initial - final) / initial) * 100;
}

export type PlaneStatus = 'dentro' | 'acima' | 'indefinido';

export function planeStatus(m: PlaneMeasure): PlaneStatus {
  if (m.final == null || m.tolerancia == null || !(m.tolerancia > 0)) return 'indefinido';
  return m.final <= m.tolerancia ? 'dentro' : 'acima';
}

/** Desbalanceamento residual relativo à tolerância (%). */
export function residualPctOfTolerance(m: PlaneMeasure): number | null {
  if (m.final == null || !(m.tolerancia && m.tolerancia > 0)) return null;
  return (m.final / m.tolerancia) * 100;
}

export function overallStatus(p1: PlaneMeasure, p2: PlaneMeasure, usesP2: boolean): PlaneStatus {
  const s = usesP2 ? [planeStatus(p1), planeStatus(p2)] : [planeStatus(p1)];
  if (s.includes('indefinido')) return 'indefinido';
  return s.every((x) => x === 'dentro') ? 'dentro' : 'acima';
}

/** Balanceamento estático usa apenas um plano. */
export function usesTwoPlanes(tipo: string): boolean {
  return tipo !== 'estatico';
}
