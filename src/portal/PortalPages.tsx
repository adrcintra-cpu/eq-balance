/**
 * Área do cliente: /cliente/entrar (pede o link), /cliente/acesso (usa o link), /cliente (relatórios).
 * Separada do sistema interno: o cliente nunca vê menus, dados ou telas da equipe.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Building2, CheckCircle2, Download, Eye, FileText, History, LogIn, LogOut, Mail, Search, Share2, ShieldCheck, TriangleAlert, Wrench,
} from 'lucide-react';
import { useApp } from '../context';
import { isDemo } from '../data';
import { Button, Empty, Field, Spinner, TextInput, cx, useFeedback, useLoad } from '../components/ui';
import { fmtDate, fmtNum } from '../lib/format';
import { BALANCING_LABEL, type BalancingType } from '../types';
import { pdfBlob, pdfUrl, portalContext, portalReports, requestLoginLink, verifyAccess, type PortalReport } from './portalApi';

// ---------------------------------------------------------------- moldura

function Shell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="min-h-screen bg-ink-50">
      <header className="bg-ink-800 text-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
          <img src="/favicon.svg" alt="" className="h-9 w-9 rounded-lg" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[15px] font-semibold">Equilíbrio Preditiva</p>
            <p className="text-xs text-ink-300">Área do Cliente</p>
          </div>
          {right}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <Shell>
      <div className="mx-auto mt-4 max-w-md rounded-2xl bg-white p-6 shadow-card ring-1 ring-ink-100 sm:mt-10 sm:p-8">{children}</div>
    </Shell>
  );
}

function DemoNotice() {
  return (
    <Centered>
      <h1 className="text-xl font-bold text-ink-900">Área do Cliente</h1>
      <p className="mt-2 text-sm text-ink-500">A área do cliente funciona somente com o banco de dados conectado. No modo demonstrativo ela fica desativada.</p>
    </Centered>
  );
}

// ---------------------------------------------------------------- /cliente/entrar

export function PortalLogin() {
  const { profile, ready } = useApp();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState(sp.get('email') ?? '');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  if (isDemo) return <DemoNotice />;
  if (!ready) return <Spinner />;
  if (profile?.role === 'cliente') return <Navigate to={`/cliente${sp.get('r') ? `?r=${sp.get('r')}` : ''}`} replace />;

  const submit = async () => {
    setLoading(true); setError(null);
    try { setSent(await requestLoginLink(email.trim())); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  };

  return (
    <Centered>
      <h1 className="text-xl font-bold tracking-tight text-ink-900">Entrar na Área do Cliente</h1>
      <p className="mt-1 text-sm text-ink-500">Relatórios de balanceamento da sua empresa, sempre à mão. Sem senha: enviamos um link de acesso para o seu e-mail.</p>
      {sent ? (
        <div className="mt-6 rounded-xl bg-ok-50 p-4 text-sm text-ok-700 ring-1 ring-ok-500/20">
          <p className="flex items-center gap-2 font-semibold"><Mail className="h-4 w-4" />Verifique seu e-mail</p>
          <p className="mt-1 text-ink-700">{sent}</p>
          <button type="button" className="mt-3 text-sm font-semibold text-brand-600 hover:underline" onClick={() => setSent(null)}>Usar outro e-mail</button>
        </div>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Field label="Seu e-mail cadastrado">
            <TextInput type="email" autoComplete="email" inputMode="email" required autoFocus value={email} onChange={setEmail} placeholder="nome@empresa.com.br" />
          </Field>
          {error && <p className="rounded-lg bg-bad-50 px-3 py-2 text-sm text-bad-700">{error}</p>}
          <Button size="lg" type="submit" className="w-full" loading={loading} icon={<Mail className="h-5 w-5" />}>Receber link de acesso</Button>
        </form>
      )}
      <div className="mt-6 border-t border-ink-100 pt-4 text-xs leading-relaxed text-ink-400">
        <p>Ainda não tem acesso? Fale com a Equilíbrio Preditiva para liberar o seu e-mail.</p>
        <p className="mt-2"><Link to="/login" className="font-medium text-ink-500 hover:text-ink-800">Sou da equipe Equilíbrio →</Link></p>
      </div>
    </Centered>
  );
}

// ---------------------------------------------------------------- /cliente/acesso?t=…

export function PortalAccess() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const t = sp.get('t');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  if (isDemo) return <DemoNotice />;
  if (!t) return <Navigate to="/cliente/entrar" replace />;

  // o acesso só é usado no clique (filtros de e-mail que abrem links sozinhos não gastam o link)
  const enter = async () => {
    setLoading(true); setError(null);
    try { await verifyAccess(t); nav('/cliente', { replace: true }); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  };

  return (
    <Centered>
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><ShieldCheck className="h-6 w-6" /></span>
      <h1 className="mt-4 text-xl font-bold tracking-tight text-ink-900">Confirme seu acesso</h1>
      <p className="mt-1 text-sm text-ink-500">Toque no botão para entrar na Área do Cliente da Equilíbrio Preditiva.</p>
      {error ? (
        <div className="mt-6 space-y-3">
          <p className="rounded-lg bg-bad-50 px-3 py-2 text-sm text-bad-700">{error}</p>
          <Button size="lg" variant="secondary" className="w-full" onClick={() => nav('/cliente/entrar')}>Pedir um novo link</Button>
        </div>
      ) : (
        <Button size="lg" className="mt-6 w-full" loading={loading} icon={<LogIn className="h-5 w-5" />} onClick={enter}>Entrar</Button>
      )}
    </Centered>
  );
}

// ---------------------------------------------------------------- /cliente

type PlaneRes = 'dentro' | 'acima' | 'indefinido';
const plane = (final: number | null, tol: number | null): PlaneRes => (final == null || !tol ? 'indefinido' : final <= tol ? 'dentro' : 'acima');
function result(r: PortalReport): PlaneRes {
  const s = [plane(r.p1_final, r.p1_tolerancia)];
  if (r.tipo_balanceamento !== 'estatico') s.push(plane(r.p2_final, r.p2_tolerancia));
  if (s.includes('indefinido')) return 'indefinido';
  return s.every((x) => x === 'dentro') ? 'dentro' : 'acima';
}

function ResultBadge({ r }: { r: PortalReport }) {
  const s = result(r);
  if (s === 'indefinido') return null;
  return s === 'dentro'
    ? <span className="inline-flex items-center gap-1 rounded-full bg-ok-50 px-2.5 py-0.5 text-xs font-semibold text-ok-700 ring-1 ring-ok-500/20"><CheckCircle2 className="h-3.5 w-3.5" />Dentro da tolerância</span>
    : <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200"><TriangleAlert className="h-3.5 w-3.5" />Acima da tolerância</span>;
}

const num = (r: PortalReport) => `${r.numero}${r.revisao ? ` rev. ${r.revisao}` : ''}`;

function ReportActions({ r }: { r: PortalReport }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const run = (k: string, fn: () => Promise<void>) => async () => {
    setBusy(k);
    try { await fn(); } catch (e) { toast('error', (e as Error).message); } finally { setBusy(null); }
  };
  const view = run('ver', async () => {
    const w = window.open('', '_blank');
    const u = await pdfUrl(r);
    if (w) w.location.href = u; else location.href = u;
  });
  const download = run('baixar', async () => { location.href = await pdfUrl(r, true); });
  const share = run('enviar', async () => {
    const blob = await pdfBlob(r);
    const file = new File([blob], r.file_name || `${r.numero}.pdf`, { type: 'application/pdf' });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], title: `Relatório ${num(r)}`, text: `Relatório de balanceamento ${num(r)} — ${r.equipamento}` }).catch(() => {});
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('info', 'PDF baixado. Anexe-o no WhatsApp ou e-mail.');
    }
  });
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" icon={<Eye className="h-4 w-4" />} loading={busy === 'ver'} onClick={view}>Ver PDF</Button>
      <Button size="sm" variant="secondary" icon={<Download className="h-4 w-4" />} loading={busy === 'baixar'} onClick={download}>Baixar</Button>
      <Button size="sm" variant="secondary" icon={<Share2 className="h-4 w-4" />} loading={busy === 'enviar'} onClick={share}>Enviar</Button>
    </div>
  );
}

function ReportCard({ r, highlight }: { r: PortalReport; highlight: boolean }) {
  useEffect(() => { if (highlight) document.getElementById(`rel-${r.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [highlight, r.id]);
  return (
    <div id={`rel-${r.id}`} className={cx('rounded-xl bg-white p-4 shadow-card ring-1 transition sm:p-5', highlight ? 'ring-2 ring-brand-400' : 'ring-ink-100')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="num text-sm font-semibold text-ink-900">{num(r)}</span>
        <span className="text-sm text-ink-400">·</span>
        <span className="text-sm text-ink-600">{fmtDate(r.data)}</span>
        <ResultBadge r={r} />
        {r.substituido && <span className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-semibold text-ink-600">Substituído por revisão</span>}
      </div>
      <p className="mt-2 text-[15px] font-semibold text-ink-900">{r.equipamento || 'Equipamento'}</p>
      <p className="mt-0.5 text-sm text-ink-500">
        {[BALANCING_LABEL[r.tipo_balanceamento as BalancingType] && `Balanceamento ${BALANCING_LABEL[r.tipo_balanceamento as BalancingType].toLowerCase()}`,
          r.rpm_trabalho && `${fmtNum(r.rpm_trabalho, 0)} RPM`, r.peso_kg && `${fmtNum(r.peso_kg)} kg`, r.grau_g && `G ${fmtNum(r.grau_g, 1)}`]
          .filter(Boolean).join(' · ')}
      </p>
      {r.descricao_servico && <p className="mt-1 line-clamp-2 text-sm text-ink-500">{r.descricao_servico}</p>}
      <div className="mt-4"><ReportActions r={r} /></div>
    </div>
  );
}

function EquipmentHistory({ reports, onOpen }: { reports: PortalReport[]; onOpen: (eq: string) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, PortalReport[]>();
    for (const r of reports.filter((x) => !x.substituido)) {
      const k = r.equipamento || 'Sem identificação';
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()].sort((a, b) => b[1][0].data.localeCompare(a[1][0].data));
  }, [reports]);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {groups.map(([eq, list]) => (
        <button key={eq} type="button" onClick={() => onOpen(eq)}
          className="rounded-xl bg-white p-4 text-left shadow-card ring-1 ring-ink-100 transition hover:-translate-y-0.5 hover:ring-brand-300">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink-900">{eq}</p>
              <p className="text-xs text-ink-500">{list.length} {list.length === 1 ? 'relatório' : 'relatórios'} · último em {fmtDate(list[0].data)}</p>
            </div>
            <span className="rounded-md bg-ink-50 p-1.5 text-ink-500"><Wrench className="h-4 w-4" /></span>
          </div>
          <ol className="mt-3 space-y-1.5">
            {list.slice(0, 4).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="num text-ink-600">{fmtDate(r.data)}</span>
                <span className="truncate text-xs text-ink-400">{num(r)}</span>
                <span className={cx('h-2 w-2 shrink-0 rounded-full', result(r) === 'dentro' ? 'bg-ok-500' : result(r) === 'acima' ? 'bg-amber-500' : 'bg-ink-300')} />
              </li>
            ))}
          </ol>
          <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-600">Ver relatórios <ArrowRight className="h-4 w-4" /></span>
        </button>
      ))}
    </div>
  );
}

export function PortalHome() {
  const { profile, ready, signOut } = useApp();
  const [sp, setSp] = useSearchParams();
  const preview = sp.get('preview');
  const highlight = sp.get('r');
  const isStaff = profile?.role === 'admin' || profile?.role === 'operator';
  const [empresa, setEmpresa] = useState<string>('');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'relatorios' | 'equipamentos'>('relatorios');
  const [eqFilter, setEqFilter] = useState('');

  const { data, loading, error } = useLoad(async () => {
    if (!profile || isDemo) return null;
    if (isStaff && !preview) return null;
    const ctx = await portalContext();
    const reports = await portalReports(isStaff ? preview! : undefined);
    return { ctx, reports };
  }, [profile?.id, preview]);

  useEffect(() => { if (data && !empresa) setEmpresa(isStaff ? preview ?? '' : data.ctx.empresas[0]?.id ?? ''); }, [data, empresa, isStaff, preview]);

  if (isDemo) return <DemoNotice />;
  if (!ready) return <Spinner />;
  if (!profile) return <Navigate to={`/cliente/entrar${highlight ? `?r=${highlight}` : ''}`} replace />;
  if (isStaff && !preview) return <Navigate to="/clientes" replace />;

  const out = async () => { await signOut(); location.href = '/cliente/entrar'; };
  const right = (
    <div className="flex items-center gap-3">
      <span className="hidden text-right text-xs leading-tight text-ink-300 sm:block">{profile.nome}<br />{profile.email}</span>
      {isStaff
        ? <Link to={`/clientes/${preview}`} className="rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20">Voltar ao sistema</Link>
        : <button type="button" onClick={out} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20"><LogOut className="h-4 w-4" />Sair</button>}
    </div>
  );

  if (loading || !data) return <Shell right={right}>{error ? <p className="rounded-lg bg-bad-50 p-4 text-sm text-bad-700">{error}</p> : <Spinner />}</Shell>;

  const { ctx } = data;
  const all = data.reports.filter((r) => !empresa || r.client_id === empresa);
  const empresaNome = isStaff ? all[0]?.empresa ?? 'Cliente' : ctx.empresas.find((e) => e.id === empresa)?.nome_fantasia || ctx.empresas.find((e) => e.id === empresa)?.razao_social || '';
  const qq = q.trim().toLowerCase();
  const list = all.filter((r) => (!eqFilter || r.equipamento === eqFilter)
    && (!qq || [r.numero, r.equipamento, r.descricao_servico, r.grupo].some((v) => v?.toLowerCase().includes(qq))));
  const equipamentos = [...new Set(all.map((r) => r.equipamento).filter(Boolean))].sort();
  const ultimo = all[0];

  return (
    <Shell right={right}>
      {isStaff && (
        <div className="mb-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-800 ring-1 ring-brand-200">
          <b>Pré-visualização:</b> é assim que os contatos deste cliente veem a área do cliente.
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-ink-500">{isStaff ? 'Área do cliente' : `Olá, ${profile.nome.split(' ')[0]}`}</p>
          <h1 className="text-2xl font-bold tracking-tight text-ink-900">{empresaNome}</h1>
        </div>
        {!isStaff && ctx.empresas.length > 1 && (
          <select className="input w-auto" value={empresa} onChange={(e) => { setEmpresa(e.target.value); setEqFilter(''); }}>
            {ctx.empresas.map((e) => <option key={e.id} value={e.id}>{e.nome_fantasia || e.razao_social}</option>)}
          </select>
        )}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3">
        {[
          ['Relatórios', String(all.filter((r) => !r.substituido).length), <FileText key="a" className="h-4 w-4" />],
          ['Equipamentos', String(equipamentos.length), <Wrench key="b" className="h-4 w-4" />],
          ['Último serviço', ultimo ? fmtDate(ultimo.data) : '—', <History key="c" className="h-4 w-4" />],
        ].map(([label, value, icon]) => (
          <div key={label as string} className="rounded-xl bg-white p-3 shadow-card ring-1 ring-ink-100 sm:p-4">
            <div className="flex items-center justify-between text-ink-500"><span className="text-xs font-medium sm:text-[13px]">{label}</span><span className="hidden sm:block">{icon}</span></div>
            <p className="num mt-1.5 text-lg font-semibold text-ink-900 sm:text-2xl">{value}</p>
          </div>
        ))}
      </div>

      {all.length === 0 ? (
        <div className="mt-6 rounded-xl bg-white shadow-card ring-1 ring-ink-100">
          <Empty icon={<Building2 className="h-6 w-6" />} title="Nenhum relatório disponível ainda" text="Assim que um relatório de balanceamento for aprovado pela Equilíbrio Preditiva, ele aparece aqui automaticamente." />
        </div>
      ) : (
        <>
          <div className="mt-6 flex gap-1 rounded-lg bg-white p-1 shadow-card ring-1 ring-ink-100 sm:inline-flex">
            {([['relatorios', 'Relatórios'], ['equipamentos', 'Por equipamento']] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTab(k)}
                className={cx('flex-1 rounded-md px-4 py-2 text-sm font-semibold transition', tab === k ? 'bg-ink-800 text-white' : 'text-ink-600 hover:bg-ink-50')}>{l}</button>
            ))}
          </div>

          {tab === 'equipamentos' ? (
            <div className="mt-4"><EquipmentHistory reports={all} onOpen={(eq) => { setEqFilter(eq); setTab('relatorios'); }} /></div>
          ) : (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr]">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <TextInput className="pl-9" placeholder="Buscar por número, equipamento ou serviço" value={q} onChange={setQ} />
                </div>
                <select className="input" value={eqFilter} onChange={(e) => setEqFilter(e.target.value)}>
                  <option value="">Todos os equipamentos</option>
                  {equipamentos.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </div>
              {(q || eqFilter) && (
                <button type="button" className="mt-2 text-sm font-semibold text-brand-600 hover:underline" onClick={() => { setQ(''); setEqFilter(''); if (highlight) { sp.delete('r'); setSp(sp, { replace: true }); } }}>Limpar filtros</button>
              )}
              <div className="mt-4 space-y-3">
                {list.length === 0
                  ? <p className="rounded-xl bg-white p-6 text-center text-sm text-ink-500 ring-1 ring-ink-100">Nenhum relatório encontrado com esses filtros.</p>
                  : list.map((r) => <ReportCard key={r.id} r={r} highlight={r.id === highlight} />)}
              </div>
            </>
          )}
        </>
      )}
      <p className="mt-10 text-center text-xs text-ink-400">Os relatórios aparecem aqui automaticamente assim que são aprovados pelo responsável técnico.</p>
    </Shell>
  );
}
