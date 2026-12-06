import { Link } from 'react-router-dom';
import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import { fmtNum, parseNum } from '../lib/format';
import type { ReportStatus } from '../types';
import { STATUS_LABEL } from '../types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------------- Button ----------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600 active:bg-brand-700 shadow-sm',
  dark: 'bg-ink-800 text-white hover:bg-ink-900 shadow-sm',
  secondary: 'bg-white text-ink-800 border border-ink-200 hover:bg-ink-50 hover:border-ink-300',
  ghost: 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
  danger: 'bg-white text-bad-700 border border-bad-500/30 hover:bg-bad-50',
};

export function Button({
  variant = 'primary', size = 'md', loading, icon, children, className, ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode }) {
  const sz = size === 'sm' ? 'h-9 px-3 text-sm gap-1.5' : size === 'lg' ? 'h-14 px-6 text-base gap-2.5' : 'h-11 px-4 text-[15px] gap-2';
  return (
    <button
      {...p}
      disabled={p.disabled || loading}
      className={cx('inline-flex items-center justify-center rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none select-none', sz, VARIANTS[variant], className)}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

// ---------------- Fields ----------------
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-bad-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-400">{hint}</span> : null}
    </label>
  );
}

export function TextInput({ value, onChange, ...p }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void }) {
  return <input {...p} className={cx('input', p.className)} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
}

export function TextArea({ value, onChange, rows = 4, ...p }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void }) {
  return <textarea {...p} rows={rows} className={cx('input h-auto py-3 leading-relaxed', p.className)} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
}

export function Select<T extends string>({ value, onChange, options, placeholder, ...p }: {
  value: T | ''; onChange: (v: T) => void; options: { value: T; label: string }[]; placeholder?: string; disabled?: boolean; className?: string;
}) {
  return (
    <select {...p} className={cx('input pr-8 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%23677891%27 stroke-width=%272%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E")] bg-[length:18px] bg-[right_10px_center] bg-no-repeat', p.className)}
      value={value} onChange={(e) => onChange(e.target.value as T)}>
      {placeholder != null && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Campo numérico com teclado decimal, vírgula brasileira e unidade. */
export function NumberInput({ value, onChange, unit, min, max, placeholder, disabled, invalid, decimals = 3 }: {
  value: number | null; onChange: (v: number | null) => void; unit?: string; min?: number; max?: number;
  placeholder?: string; disabled?: boolean; invalid?: boolean; decimals?: number;
}) {
  const [text, setText] = useState(value == null ? '' : fmtNum(value, decimals).replace(/\./g, ''));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(value == null ? '' : fmtNum(value, decimals).replace(/\./g, ''));
  }, [value, focus, decimals]);
  const n = parseNum(text);
  const out = text !== '' && (n == null || (min != null && n < min) || (max != null && n > max));
  return (
    <div className="relative">
      <input
        className={cx('input num pr-14 text-right text-[17px] font-semibold', (out || invalid) && 'input-error')}
        inputMode="decimal" enterKeyHint="next" autoComplete="off" disabled={disabled} placeholder={placeholder ?? '0'}
        value={text}
        onFocus={(e) => { setFocus(true); e.currentTarget.select(); }}
        onBlur={() => setFocus(false)}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.,-]/g, '');
          setText(t);
          const v = parseNum(t);
          onChange(t === '' ? null : v != null && (min == null || v >= min) && (max == null || v <= max) ? v : null);
        }}
      />
      {unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-400">{unit}</span>}
    </div>
  );
}

// ---------------- Card / headers ----------------
export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx('card', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, unit, icon, tone, to, hint }: { label: string; value: ReactNode; unit?: string; icon?: ReactNode; tone?: 'brand' | 'ok' | 'warn'; to?: string; hint?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-ink-500">{label}</span>
        <span className={cx('rounded-md p-1.5', tone === 'brand' ? 'bg-brand-50 text-brand-600' : tone === 'ok' ? 'bg-ok-50 text-ok-700' : tone === 'warn' ? 'bg-amber-50 text-amber-700' : 'bg-ink-50 text-ink-500')}>{icon}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="num text-[28px] font-semibold leading-none text-ink-900">{value}</span>
        {unit && <span className="text-sm text-ink-400">{unit}</span>}
      </div>
    </>
  );
  if (!to) return <div className="card p-4">{body}</div>;
  return (
    <Link to={to} title={hint ?? `Ver ${label.toLowerCase()}`}
      className="card group block p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
      {body}
    </Link>
  );
}

export function StatusBadge({ status }: { status: ReportStatus }) {
  const c: Record<ReportStatus, string> = {
    rascunho: 'bg-ink-100 text-ink-600',
    aguardando: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
    aprovado: 'bg-ok-50 text-ok-700 ring-1 ring-ok-500/20',
    reprovado: 'bg-bad-50 text-bad-700 ring-1 ring-bad-500/20',
  };
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', c[status])}>{STATUS_LABEL[status]}</span>;
}

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-500">
      <Loader2 className="h-5 w-5 animate-spin text-brand-500" /> {label}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 rounded-xl bg-ink-50 p-3 text-ink-400">{icon}</div>
      <p className="font-semibold text-ink-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ---------------- Modal ----------------
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
          <h3 className="text-base font-semibold text-ink-900">{title}</h3>
          <button className="rounded-md p-1.5 text-ink-400 hover:bg-ink-50 hover:text-ink-700" onClick={onClose} aria-label="Fechar"><X className="h-5 w-5" /></button>
        </header>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-ink-100 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">{footer}</footer>}
      </div>
    </div>
  );
}

// ---------------- Toast + Confirm ----------------
type ToastT = { id: number; kind: 'ok' | 'error' | 'info'; text: string };
type ConfirmReq = { title: string; text: string; confirm?: string; danger?: boolean; resolve: (v: boolean) => void };
const FeedbackCtx = createContext<{ toast: (kind: ToastT['kind'], text: string) => void; confirm: (o: Omit<ConfirmReq, 'resolve'>) => Promise<boolean> }>(null!);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastT[]>([]);
  const [req, setReq] = useState<ConfirmReq | null>(null);
  const toast = useCallback((kind: ToastT['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3200);
  }, []);
  const confirm = useCallback((o: Omit<ConfirmReq, 'resolve'>) => new Promise<boolean>((resolve) => setReq({ ...o, resolve })), []);
  const close = (v: boolean) => { req?.resolve(v); setReq(null); };
  return (
    <FeedbackCtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-lg bg-ink-900 px-4 py-3 text-sm text-white shadow-lg">
            {t.kind === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok-500" /> : t.kind === 'error' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
      <Modal open={!!req} onClose={() => close(false)} title={req?.title ?? ''}
        footer={<><Button variant="secondary" onClick={() => close(false)}>Cancelar</Button><Button variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{req?.confirm ?? 'Confirmar'}</Button></>}>
        <div className="flex gap-3">
          {req?.danger && <AlertTriangle className="h-5 w-5 shrink-0 text-bad-500" />}
          <p className="text-sm leading-relaxed text-ink-600">{req?.text}</p>
        </div>
      </Modal>
    </FeedbackCtx.Provider>
  );
}
export const useFeedback = () => useContext(FeedbackCtx);

// ---------------- data hook ----------------
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fn().then((d) => alive && (setData(d), setError(null))).catch((e) => alive && setError(e.message)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}
