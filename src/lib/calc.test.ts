import { describe, expect, it } from 'vitest';
import { angularVelocity, isError, massTolerance, planeStatus, reductionPct } from './calc';

/**
 * Valores exatos lidos da planilha original "Calculo Tolerancia Balanceamento.xls" (Plan1):
 *   Qualidade 6,3 · Peso 150000 g · Raio 600 mm · RPM 1450
 *   W = 151.76666666666668
 *   Tolerância = 10.377772896990994 g
 */
const PLANILHA = { g: 6.3, massG: 150000, radius: 600, rpm: 1450, W: 151.76666666666668, T: 10.377772896990994 };

describe('reprodução da planilha original', () => {
  it('velocidade angular igual à célula W', () => {
    expect(angularVelocity(PLANILHA.rpm)).toBeCloseTo(PLANILHA.W, 12);
  });

  it('tolerância igual à célula Tolerância (gramas)', () => {
    const r = massTolerance({ g: PLANILHA.g, massKg: PLANILHA.massG / 1000, radiusMm: PLANILHA.radius, rpm: PLANILHA.rpm });
    if (isError(r)) throw new Error(r.error);
    expect(r.massG).toBe(150000);
    expect(r.tolerance).toBeCloseTo(PLANILHA.T, 10);
  });

  it('modo π exato difere da planilha (não é o padrão)', () => {
    expect(angularVelocity(1450, 'exato')).toBeCloseTo(151.8436, 3);
  });
});

describe('validações', () => {
  it('impede divisão por zero', () => {
    expect(isError(massTolerance({ g: 6.3, massKg: 30, radiusMm: 0, rpm: 3600 }))).toBe(true);
    expect(isError(massTolerance({ g: 6.3, massKg: 30, radiusMm: 200, rpm: 0 }))).toBe(true);
    expect(isError(massTolerance({ g: null, massKg: 30, radiusMm: 200, rpm: 3600 }))).toBe(true);
    expect(angularVelocity(-10)).toBeNull();
  });
});

describe('dados demonstrativos (Sillman / Fancoil 28)', () => {
  it('redução P1 45 g → 0,9 g = 98%', () => {
    expect(reductionPct(45, 0.9)).toBeCloseTo(98, 10);
  });
  it('situação por plano usa a tolerância registrada', () => {
    expect(planeStatus({ inicial: 45, ang_inicial: 32, final: 0.9, ang_final: 16, tolerancia: 1.4 } as any)).toBe('dentro');
    expect(planeStatus({ inicial: 45, ang_inicial: 32, final: 1.5, ang_final: 16, tolerancia: 1.4 } as any)).toBe('acima');
  });
  it('fórmula para G 6,3 / 30 kg / 200 mm / 3600 RPM', () => {
    const r = massTolerance({ g: 6.3, massKg: 30, radiusMm: 200, rpm: 3600 });
    if (isError(r)) throw new Error(r.error);
    // 6,3 × 30000 / (376,8 × 200) — não confirma a tolerância registrada de 1,4 g por plano
    expect(r.tolerance).toBeCloseTo(2.5079617834, 8);
  });
});

import { distributeTolerance, residualUnbalance } from './tolerance';

describe('tolerância automática por plano', () => {
  const base = { g: 6.3, massKg: 30, rpm: 3600, r1: 200, r2: 200, p1Pct: 50, homologated: false } as const;

  it('U residual da planilha (G 6,3 · 150 kg · 1450 RPM) = T × R', () => {
    const r = residualUnbalance({ g: 6.3, massKg: 150, rpm: 1450 });
    if ('error' in r) throw new Error(r.error);
    expect(r.U / 600).toBeCloseTo(10.377772896990994, 10);
  });

  it('plano único (estático) usa a tolerância total no raio P1', () => {
    const d = distributeTolerance({ ...base, tipo: 'estatico', rule: 'igual' });
    expect(d.twoPlanes).toBe(false);
    expect(d.t1).toBeCloseTo(2.5079617834, 8);
    expect(d.t2).toBeNull();
    expect(d.hypothesis).toBe(false);
  });

  it('dois planos 50/50 — hipótese de teste', () => {
    const d = distributeTolerance({ ...base, tipo: 'dinamico', rule: 'igual' });
    expect(d.U).toBeCloseTo(501.5923566879, 8);
    expect(d.t1).toBeCloseTo(1.2539808917, 8);
    expect(d.t2).toBeCloseTo(1.2539808917, 8);
    expect(d.hypothesis).toBe(true);
  });

  it('raios individuais P1 e P2', () => {
    const d = distributeTolerance({ ...base, r2: 250, tipo: 'dinamico', rule: 'igual' });
    expect(d.t1).toBeCloseTo(501.5923566879 / 2 / 200, 8);
    expect(d.t2).toBeCloseTo(501.5923566879 / 2 / 250, 8);
  });

  it('percentual configurado (60/40) e homologação', () => {
    const d = distributeTolerance({ ...base, tipo: 'dinamico', rule: 'percentual', p1Pct: 60, homologated: true });
    expect(d.t1).toBeCloseTo(0.6 * 501.5923566879 / 200, 8);
    expect(d.t2).toBeCloseTo(0.4 * 501.5923566879 / 200, 8);
    expect(d.hypothesis).toBe(false);
  });

  it('regra manual não calcula por plano; dados faltantes não geram valor', () => {
    expect(distributeTolerance({ ...base, tipo: 'dinamico', rule: 'manual' }).t1).toBeNull();
    const d = distributeTolerance({ ...base, r1: null, tipo: 'dinamico', rule: 'igual' });
    expect(d.t1).toBeNull();
    expect(d.errors.length).toBe(1);
  });
});
