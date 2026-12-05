import { Bar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, CircleDashed, XCircle } from 'lucide-react';
import type { PlaneMeasure } from '../types';
import { planeStatus, reductionPct, residualPctOfTolerance, type PlaneStatus } from '../lib/calc';
import { fmtNum } from '../lib/format';
import { cx } from '../components/ui';

export function StatusPill({ s }: { s: PlaneStatus }) {
  if (s === 'dentro') return <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-50 px-2.5 py-1 text-xs font-semibold text-ok-700"><CheckCircle2 className="h-3.5 w-3.5" />Dentro da tolerância</span>;
  if (s === 'acima') return <span className="inline-flex items-center gap-1.5 rounded-full bg-bad-50 px-2.5 py-1 text-xs font-semibold text-bad-700"><XCircle className="h-3.5 w-3.5" />Acima da tolerância</span>;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-500"><CircleDashed className="h-3.5 w-3.5" />Incompleto</span>;
}

export function PlaneSummary({ name, m }: { name: string; m: PlaneMeasure }) {
  const s = planeStatus(m);
  const red = reductionPct(m.inicial, m.final);
  const pct = residualPctOfTolerance(m);
  return (
    <div className={cx('rounded-xl border p-4', s === 'dentro' ? 'border-ok-500/30 bg-ok-50/40' : s === 'acima' ? 'border-bad-500/30 bg-bad-50/40' : 'border-ink-100')}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink-900">{name}</span>
        <StatusPill s={s} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div><p className="text-[11px] uppercase tracking-wide text-ink-500">Redução</p><p className="num text-xl font-semibold text-ink-900">{red == null ? '—' : `${fmtNum(red, 1)}%`}</p></div>
        <div><p className="text-[11px] uppercase tracking-wide text-ink-500">Residual</p><p className="num text-xl font-semibold text-ink-900">{fmtNum(m.final, 2)}<span className="text-xs text-ink-400"> g</span></p></div>
        <div><p className="text-[11px] uppercase tracking-wide text-ink-500">% da tol.</p><p className={cx('num text-xl font-semibold', s === 'acima' ? 'text-bad-700' : s === 'dentro' ? 'text-ok-700' : 'text-ink-900')}>{pct == null ? '—' : `${fmtNum(pct, 0)}%`}</p></div>
      </div>
    </div>
  );
}

export function ResultsChart({ p1, p2, twoPlanes }: { p1: PlaneMeasure; p2: PlaneMeasure; twoPlanes: boolean }) {
  const rows = [{ plano: 'P1 Esquerdo', ...p1 }, ...(twoPlanes ? [{ plano: 'P2 Direito', ...p2 }] : [])].map((r) => ({
    plano: r.plano, Inicial: r.inicial ?? 0, Final: r.final ?? 0, status: planeStatus(r), tol: r.tolerancia,
  }));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="h-56">
        <p className="mb-1 text-xs font-medium text-ink-500">Inicial × final (g)</p>
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e8ecf0" />
            <XAxis dataKey="plano" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#526077' }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8796ab' }} />
            <Tooltip formatter={(v: number) => `${fmtNum(v, 2)} g`} contentStyle={{ borderRadius: 8, fontSize: 13 }} />
            <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Inicial" fill="#8796ab" radius={[3, 3, 0, 0]} maxBarSize={44} />
            <Bar dataKey="Final" radius={[3, 3, 0, 0]} maxBarSize={44}>
              {rows.map((r, i) => <Cell key={i} fill={r.status === 'acima' ? '#dc2626' : r.status === 'dentro' ? '#16a34a' : '#ee8131'} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="h-56">
        <p className="mb-1 text-xs font-medium text-ink-500">Residual × tolerância (g)</p>
        <ResponsiveContainer>
          <BarChart data={rows.map((r) => ({ ...r, Tolerância: r.tol ?? 0 }))} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e8ecf0" />
            <XAxis dataKey="plano" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#526077' }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8796ab' }} />
            <Tooltip formatter={(v: number) => `${fmtNum(v, 2)} g`} contentStyle={{ borderRadius: 8, fontSize: 13 }} />
            <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Final" name="Residual" radius={[3, 3, 0, 0]} maxBarSize={44}>
              {rows.map((r, i) => <Cell key={i} fill={r.status === 'acima' ? '#dc2626' : '#16a34a'} />)}
            </Bar>
            <Bar dataKey="Tolerância" fill="#2a3543" radius={[3, 3, 0, 0]} maxBarSize={44} />
            <ReferenceLine y={0} stroke="#d3dae2" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
