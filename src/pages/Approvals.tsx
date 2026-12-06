/**
 * Aprovações: fila de relatórios para o responsável técnico conferir e aprovar.
 * Aprovar trava o relatório e o publica na área do cliente (com aviso por e-mail, quando configurado).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, CheckCircle2, ClipboardCheck, Eye, Info, Pencil, ShieldAlert, ThumbsDown, XCircle } from 'lucide-react';
import { api, isDemo } from '../data';
import { useApp } from '../context';
import type { Client, Report } from '../types';
import { BALANCING_LABEL } from '../types';
import { Button, Card, Empty, PageHeader, Spinner, StatusBadge, cx, useFeedback, useLoad } from '../components/ui';
import { fmtDate, fmtNum } from '../lib/format';
import { overallStatus, usesTwoPlanes } from '../lib/calc';
import { approvalChecks, hasBlocking, hasWarnings, type Check } from '../lib/checks';
import { PlaneSummary, StatusPill } from '../report/Results';
import { generateReportPdf } from '../pdf/generate';
import { publishReport } from '../portal/portalApi';

type Tab = 'aguardando' | 'rascunho';

function CheckList({ checks }: { checks: Check[] }) {
  if (!checks.length) return <p className="flex items-center gap-2 rounded-lg bg-ok-50 px-3 py-2.5 text-sm font-medium text-ok-700"><CheckCircle2 className="h-4 w-4" />Nenhuma pendência encontrada na conferência automática.</p>;
  const order = { erro: 0, alerta: 1, info: 2 } as const;
  return (
    <ul className="space-y-2">
      {[...checks].sort((a, b) => order[a.level] - order[b.level]).map((c, i) => (
        <li key={i} className={cx('flex items-start gap-2 rounded-lg px-3 py-2 text-sm',
          c.level === 'erro' ? 'bg-bad-50 text-bad-700' : c.level === 'alerta' ? 'bg-amber-50 text-amber-900' : 'bg-ink-50 text-ink-600')}>
          {c.level === 'erro' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : c.level === 'alerta' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{c.text}</span>
        </li>
      ))}
    </ul>
  );
}

function Detail({ r, client, onDone }: { r: Report; client: Client | undefined; onDone: () => void }) {
  const nav = useNavigate();
  const { profile } = useApp();
  const { toast, confirm } = useFeedback();
  const [conferi, setConferi] = useState(false);
  const [busy, setBusy] = useState<'pdf' | 'aprovar' | 'reprovar' | null>(null);
  useEffect(() => setConferi(false), [r.id]);

  const checks = approvalChecks(r);
  const blocked = hasBlocking(checks);
  const warns = hasWarnings(checks);
  const two = usesTwoPlanes(r.tipo_balanceamento);
  const geral = overallStatus(r.p1, r.p2, two);
  const empresa = client?.nome_fantasia || client?.razao_social || '—';

  const viewPdf = async () => {
    const w = window.open('', '_blank');
    setBusy('pdf');
    try {
      const { blob } = await generateReportPdf(r.id);
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url; else window.open(url, '_blank');
    } catch (e) { w?.close(); toast('error', (e as Error).message); } finally { setBusy(null); }
  };

  const approve = async () => {
    if (!(await confirm({
      title: `Aprovar ${r.numero}${r.revisao ? ` rev. ${r.revisao}` : ''}`,
      text: `O relatório fica travado (alterações só por nova revisão)${isDemo ? '' : ` e é publicado na área do cliente de ${empresa}`}.`,
      confirm: 'Aprovar relatório',
    }))) return;
    setBusy('aprovar');
    try {
      await api.setReportStatus(r.id, 'aprovado', {
        data_aprovacao: r.data_aprovacao ?? new Date().toISOString(),
        resp_conferencia: r.resp_conferencia.trim() || profile?.nome || '',
      });
      if (isDemo) toast('ok', `${r.numero} aprovado.`);
      else {
        try {
          const p = await publishReport(r.id);
          toast('ok', `${r.numero} aprovado e publicado na área do cliente${p.avisados ? ` · ${p.avisados} ${p.avisados === 1 ? 'contato avisado' : 'contatos avisados'}` : ''}.`);
        } catch (e) {
          toast('error', `${r.numero} aprovado, mas a publicação na área do cliente falhou (${(e as Error).message}). Abra o relatório e use "Publicar agora".`);
        }
      }
      onDone();
    } catch (e) { toast('error', (e as Error).message); } finally { setBusy(null); }
  };

  const reject = async () => {
    if (!(await confirm({ title: `Reprovar ${r.numero}`, text: 'O relatório fica marcado como Reprovado e não vai para a área do cliente. Para corrigir e reenviar, use Editar e volte o status para "Aguardando conferência".', confirm: 'Reprovar', danger: true }))) return;
    setBusy('reprovar');
    try { await api.setReportStatus(r.id, 'reprovado'); toast('ok', `${r.numero} reprovado.`); onDone(); }
    catch (e) { toast('error', (e as Error).message); } finally { setBusy(null); }
  };

  const spec: [string, string][] = [
    ['Cliente', empresa], ['Equipamento', r.equipamento_ident || '—'], ['Tipo', BALANCING_LABEL[r.tipo_balanceamento]],
    ['Rotação de trabalho', r.rpm_trabalho ? `${fmtNum(r.rpm_trabalho, 0)} RPM` : '—'], ['Rotação de ensaio', r.rpm_ensaio ? `${fmtNum(r.rpm_ensaio, 0)} RPM` : '—'],
    ['Peso do rotor', r.peso_kg ? `${fmtNum(r.peso_kg)} kg` : '—'], ['Grau G', r.grau_g ? `G ${fmtNum(r.grau_g, 1)}` : '—'],
    ['Raio P1', r.raio_p1 ? `${fmtNum(r.raio_p1, 0)} mm` : '—'], ...(two ? [['Raio P2', r.raio_p2 ? `${fmtNum(r.raio_p2, 0)} mm` : '—'] as [string, string]] : []),
    ['Tolerância P1', r.p1.tolerancia ? `${fmtNum(r.p1.tolerancia, 3)} g` : '—'], ...(two ? [['Tolerância P2', r.p2.tolerancia ? `${fmtNum(r.p2.tolerancia, 3)} g` : '—'] as [string, string]] : []),
    ['Execução', r.resp_execucao || '—'], ['Data', fmtDate(r.data, true)],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="num text-xl font-bold text-ink-900">{r.numero}{r.revisao ? ` rev. ${r.revisao}` : ''}</h2>
            <StatusBadge status={r.status} />
            <StatusPill s={geral} />
          </div>
          <p className="mt-1 text-sm text-ink-500">{empresa} · {r.equipamento_ident || 'sem equipamento'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={<Eye className="h-4 w-4" />} loading={busy === 'pdf'} onClick={viewPdf}>Ver PDF</Button>
          <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => nav(`/relatorios/${r.id}/editar`)}>Editar</Button>
        </div>
      </div>

      <section>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-800"><ClipboardCheck className="h-4 w-4 text-brand-500" />Conferência automática</h3>
        <CheckList checks={checks} />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-ink-800">Resultado</h3>
        <div className={cx('grid gap-3', two && 'sm:grid-cols-2')}>
          <PlaneSummary name="P1 Esquerdo" m={r.p1} />
          {two && <PlaneSummary name="P2 Direito" m={r.p2} />}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-ink-800">Dados técnicos</h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-ink-100 p-4 text-sm sm:grid-cols-3">
          {spec.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-400">{k}</dt><dd className="num text-ink-800">{v}</dd></div>)}
        </dl>
        {r.descricao_servico && <p className="mt-3 text-sm text-ink-600"><span className="text-xs text-ink-400">Serviço: </span>{r.descricao_servico}</p>}
      </section>

      <div className="sticky bottom-20 z-10 rounded-xl border border-ink-100 bg-white p-4 shadow-lg lg:bottom-4">
        {blocked ? (
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-bad-700"><ShieldAlert className="h-4 w-4" />Corrija os itens em vermelho (Editar) antes de aprovar.</p>
        ) : warns ? (
          <label className="mb-3 flex items-start gap-3 text-sm text-ink-700">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-500" checked={conferi} onChange={(e) => setConferi(e.target.checked)} />
            <span>Conferi os alertas acima e os valores estão corretos.</span>
          </label>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button size="lg" className="flex-1" icon={<BadgeCheck className="h-5 w-5" />} loading={busy === 'aprovar'}
            disabled={blocked || (warns && !conferi) || !!busy} onClick={approve}>Aprovar{!isDemo && ' e publicar'}</Button>
          <Button size="lg" variant="secondary" icon={<ThumbsDown className="h-5 w-5" />} loading={busy === 'reprovar'} disabled={!!busy} onClick={reject}>Reprovar</Button>
        </div>
      </div>
    </div>
  );
}

export default function Approvals() {
  const { isAdmin } = useApp();
  const [sp, setSp] = useSearchParams();
  const sel = sp.get('r');
  const [tab, setTab] = useState<Tab>('aguardando');
  const { data, loading, reload } = useLoad(async () => {
    const [aguardando, rascunho, clients] = await Promise.all([
      api.listReports({ status: 'aguardando' }), api.listReports({ status: 'rascunho' }), api.listClients(),
    ]);
    return { aguardando, rascunho, clients };
  }, []);

  // relatório aberto pelo link (?r=) define a aba
  useEffect(() => {
    if (data && sel && !data.aguardando.some((x) => x.id === sel) && data.rascunho.some((x) => x.id === sel)) setTab('rascunho');
  }, [data, sel]);

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Aprovações" />
        <div className="card"><Empty icon={<ShieldAlert className="h-6 w-6" />} title="Somente administradores aprovam relatórios" text="Envie o relatório como “Aguardando conferência” e o responsável técnico aprova por aqui." /></div>
      </>
    );
  }
  if (loading || !data) return <Spinner />;

  const list = data[tab];
  const current = list.find((x) => x.id === sel) ?? list[0];
  const clientOf = (id: string | null) => data.clients.find((c) => c.id === id);
  const pick = (id: string) => {
    setSp({ r: id }, { replace: true });
    if (window.innerWidth < 1024) setTimeout(() => document.getElementById('aprovacao-detalhe')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };
  const done = () => { setSp({}, { replace: true }); reload(); };

  return (
    <>
      <PageHeader title="Aprovações" subtitle="Confira e aprove os relatórios. Aprovado, o relatório é travado e vai automaticamente para a área do cliente." />
      <div className="mb-4 inline-flex gap-1 rounded-lg bg-white p-1 shadow-card ring-1 ring-ink-100">
        {([['aguardando', 'Aguardando aprovação'], ['rascunho', 'Rascunhos']] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => { setTab(k); setSp({}, { replace: true }); }}
            className={cx('flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition', tab === k ? 'bg-ink-800 text-white' : 'text-ink-600 hover:bg-ink-50')}>
            {l}<span className={cx('num rounded-full px-1.5 text-xs', tab === k ? 'bg-white/20' : 'bg-ink-100')}>{data[k].length}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="card"><Empty icon={<CheckCircle2 className="h-6 w-6" />}
          title={tab === 'aguardando' ? 'Nada aguardando aprovação' : 'Nenhum rascunho'}
          text={tab === 'aguardando' ? 'Relatórios enviados como “Aguardando conferência” aparecem aqui. Rascunhos também podem ser aprovados pela aba ao lado.' : undefined} /></div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <ul className="space-y-2">
            {list.map((r) => {
              const c = approvalChecks(r);
              const erros = c.filter((x) => x.level === 'erro').length;
              const alertas = c.filter((x) => x.level === 'alerta').length;
              const cl = clientOf(r.client_id);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => pick(r.id)}
                    className={cx('w-full rounded-xl bg-white p-4 text-left shadow-card ring-1 transition', current?.id === r.id ? 'ring-2 ring-brand-400' : 'ring-ink-100 hover:ring-ink-200')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="num text-sm font-semibold text-ink-900">{r.numero}{r.revisao ? ` rev. ${r.revisao}` : ''}</span>
                      <span className="text-xs text-ink-400">{fmtDate(r.data)}</span>
                    </div>
                    <p className="mt-1 truncate text-sm text-ink-700">{r.equipamento_ident || 'sem equipamento'}</p>
                    <p className="truncate text-xs text-ink-500">{cl?.nome_fantasia || cl?.razao_social || 'sem cliente'}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {erros > 0 && <span className="rounded-full bg-bad-50 px-2 py-0.5 text-xs font-semibold text-bad-700">{erros} {erros === 1 ? 'pendência' : 'pendências'}</span>}
                      {alertas > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{alertas} {alertas === 1 ? 'alerta' : 'alertas'}</span>}
                      {!erros && !alertas && <span className="rounded-full bg-ok-50 px-2 py-0.5 text-xs font-semibold text-ok-700">Pronto para aprovar</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          <div id="aprovacao-detalhe" className="scroll-mt-20">
            {current && <Card><Detail r={current} client={clientOf(current.client_id)} onDone={done} /></Card>}
          </div>
        </div>
      )}
      <p className="mt-6 text-xs text-ink-400">Relatórios já aprovados ficam em <Link to="/relatorios?status=aprovado" className="font-medium text-brand-600 hover:underline">Relatórios → Aprovados</Link>.</p>
    </>
  );
}
