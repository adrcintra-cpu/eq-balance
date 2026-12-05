/**
 * Modelo geométrico do rotor (referência: telas "Rotor set" da SCHENCK).
 * Gera primitivas neutras que são desenhadas tanto em SVG na tela
 * quanto no PDF (@react-pdf/renderer), garantindo o mesmo desenho.
 *
 * Cotas A, B e C são as distâncias entre elementos consecutivos, da
 * esquerda para a direita, conforme a configuração escolhida.
 */
import type { RotorConfig } from '../types';
import { fmtNum } from './format';

type Kind = 'P1' | 'P2' | 'M1' | 'M2';

export const ROTOR_ORDER: Record<RotorConfig, Kind[]> = {
  entre_mancais: ['M1', 'P1', 'P2', 'M2'],
  balanco_duplo: ['P1', 'M1', 'M2', 'P2'],
  balanco_esquerda: ['P1', 'P2', 'M1', 'M2'],
  balanco_direita: ['M1', 'M2', 'P1', 'P2'],
};

export type Shape =
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; w: number; dash?: string }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill: string; stroke: string; sw: number; rx?: number }
  | { t: 'poly'; points: [number, number][]; fill: string; stroke: string; sw: number }
  | { t: 'text'; x: number; y: number; text: string; size: number; fill: string; anchor: 'start' | 'middle' | 'end'; bold?: boolean };

export interface RotorDims {
  config: RotorConfig;
  a: number | null;
  b: number | null;
  c: number | null;
  r1: number | null;
  r2: number | null;
}

export const ROTOR_W = 640;
export const ROTOR_H = 300;

const C_INK = '#2a3543';
const C_BRAND = '#ee8131';
const C_MUTED = '#8796ab';
const C_FILL = '#fde8d6';

export function rotorModel(d: RotorDims) {
  const order = ROTOR_ORDER[d.config];
  const segs = [d.a, d.b, d.c];
  const valid = segs.every((s) => s != null && s > 0);
  const total = valid ? (segs as number[]).reduce((s, x) => s + x, 0) : null;
  // escala real somente se todas as cotas existem e nenhuma fica pequena demais para ser legível
  let toScale = false;
  let rel = [1 / 3, 1 / 3, 1 / 3];
  if (valid && total) {
    rel = (segs as number[]).map((s) => s / total);
    toScale = rel.every((r) => r >= 0.12);
    if (!toScale) {
      // ajusta para legibilidade mantendo a ordem dos elementos
      rel = rel.map((r) => Math.max(r, 0.14));
      const sum = rel.reduce((s, x) => s + x, 0);
      rel = rel.map((r) => r / sum);
    }
  }
  const left = 90;
  const span = ROTOR_W - 180;
  const xs = [left];
  rel.forEach((r, i) => xs.push(xs[i] + r * span));
  return { order, xs, segs, total, toScale: valid && toScale, valid };
}

export function rotorShapes(d: RotorDims): Shape[] {
  const { order, xs, segs, total, toScale } = rotorModel(d);
  const s: Shape[] = [];
  const axisY = 120;
  const shaftX1 = xs[0] - 40;
  const shaftX2 = xs[3] + 40;

  // linha de centro
  s.push({ t: 'line', x1: shaftX1 - 20, y1: axisY, x2: shaftX2 + 20, y2: axisY, stroke: C_MUTED, w: 0.8, dash: '10 4 2 4' });
  // eixo
  s.push({ t: 'rect', x: shaftX1, y: axisY - 7, w: shaftX2 - shaftX1, h: 14, fill: '#e8ecf0', stroke: C_INK, sw: 1.4, rx: 2 });

  order.forEach((k, i) => {
    const x = xs[i];
    if (k === 'M1' || k === 'M2') {
      // mancal: triângulo de apoio abaixo do eixo
      s.push({ t: 'poly', points: [[x, axisY + 8], [x - 14, axisY + 34], [x + 14, axisY + 34]], fill: '#ffffff', stroke: C_INK, sw: 1.5 });
      s.push({ t: 'line', x1: x - 22, y1: axisY + 38, x2: x + 22, y2: axisY + 38, stroke: C_INK, w: 1.5 });
      for (let h = -18; h <= 18; h += 8) s.push({ t: 'line', x1: x + h, y1: axisY + 38, x2: x + h - 6, y2: axisY + 45, stroke: C_INK, w: 0.8 });
      s.push({ t: 'text', x, y: axisY + 60, text: k === 'M1' ? 'Mancal 1' : 'Mancal 2', size: 11, fill: C_MUTED, anchor: 'middle' });
    } else {
      const big = k === 'P2';
      const hh = big ? 92 : 70;
      const ww = big ? 30 : 22;
      s.push({ t: 'rect', x: x - ww / 2, y: axisY - hh / 2, w: ww, h: hh, fill: C_FILL, stroke: C_BRAND, sw: 1.8, rx: 3 });
      // plano de correção
      s.push({ t: 'line', x1: x, y1: axisY - hh / 2 - 14, x2: x, y2: axisY + hh / 2 + 6, stroke: C_BRAND, w: 1.4, dash: '5 3' });
      const r = k === 'P1' ? d.r1 : d.r2;
      s.push({ t: 'text', x, y: axisY - hh / 2 - 34, text: k === 'P1' ? 'P1 Esquerdo' : 'P2 Direito', size: 12, fill: C_INK, anchor: 'middle', bold: true });
      s.push({ t: 'text', x, y: axisY - hh / 2 - 19, text: `R ${r != null ? fmtNum(r, 1) : '—'} mm`, size: 11, fill: C_BRAND, anchor: 'middle' });
    }
  });

  // cadeia de cotas A-B-C
  const dimY = 222;
  xs.forEach((x) => s.push({ t: 'line', x1: x, y1: axisY + 66, x2: x, y2: dimY + 6, stroke: C_MUTED, w: 0.7 }));
  const names = ['A', 'B', 'C'];
  for (let i = 0; i < 3; i++) {
    const x1 = xs[i], x2 = xs[i + 1];
    s.push({ t: 'line', x1, y1: dimY, x2, y2: dimY, stroke: C_INK, w: 1 });
    s.push({ t: 'poly', points: [[x1, dimY], [x1 + 8, dimY - 3.5], [x1 + 8, dimY + 3.5]], fill: C_INK, stroke: C_INK, sw: 0.5 });
    s.push({ t: 'poly', points: [[x2, dimY], [x2 - 8, dimY - 3.5], [x2 - 8, dimY + 3.5]], fill: C_INK, stroke: C_INK, sw: 0.5 });
    const v = segs[i];
    s.push({ t: 'text', x: (x1 + x2) / 2, y: dimY - 7, text: `${names[i]} = ${v != null ? fmtNum(v, 1) : '—'}`, size: 12, fill: C_INK, anchor: 'middle', bold: true });
  }
  // cota total
  const totY = 258;
  s.push({ t: 'line', x1: xs[0], y1: dimY + 6, x2: xs[0], y2: totY + 6, stroke: C_MUTED, w: 0.7 });
  s.push({ t: 'line', x1: xs[3], y1: dimY + 6, x2: xs[3], y2: totY + 6, stroke: C_MUTED, w: 0.7 });
  s.push({ t: 'line', x1: xs[0], y1: totY, x2: xs[3], y2: totY, stroke: C_INK, w: 1 });
  s.push({ t: 'poly', points: [[xs[0], totY], [xs[0] + 8, totY - 3.5], [xs[0] + 8, totY + 3.5]], fill: C_INK, stroke: C_INK, sw: 0.5 });
  s.push({ t: 'poly', points: [[xs[3], totY], [xs[3] - 8, totY - 3.5], [xs[3] - 8, totY + 3.5]], fill: C_INK, stroke: C_INK, sw: 0.5 });
  s.push({ t: 'text', x: (xs[0] + xs[3]) / 2, y: totY - 7, text: `Total = ${total != null ? fmtNum(total, 1) : '—'} mm`, size: 11, fill: C_INK, anchor: 'middle' });

  s.push({ t: 'text', x: ROTOR_W - 8, y: ROTOR_H - 8, text: toScale ? 'Proporcional às cotas' : 'DESENHO SEM ESCALA', size: 10, fill: toScale ? C_MUTED : C_BRAND, anchor: 'end', bold: !toScale });
  s.push({ t: 'text', x: 8, y: ROTOR_H - 8, text: 'Cotas em mm', size: 10, fill: C_MUTED, anchor: 'start' });
  return s;
}
