import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, BadgeCheck, Copy, Eye, FileText, Pencil, Plus, Search } from 'lucide-react';
import { api } from '../data';
import { Button, Empty, PageHeader, Select, Spinner, StatusBadge, TextInput, useFeedback, useLoad } from '../components/ui';
import { fmtDate } from '../lib/format';
import { STATUS_LABEL, type ReportStatus } from '../types';
import { ShareButtons } from '../pdf/ShareButtons';
import { useApp } from '../context';

type StatusFilter = ReportStatus | 'emitidos' | 'pendentes' | '';

export default function Reports() {
  const nav = useNavigate();
  const { toast, confirm } = useFeedback();
  const { isAdmin } = useApp();
  // Filtros ficam na URL: os cartões do painel abrem esta tela já filtrada (ex.: ?status=pendentes).
  const [sp, setSp] = useSearchParams();
  const param = (k: string) => sp.get(k) ?? '';
  const setParam = (k: string) => (v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const q = param('q'), status = param('status') as StatusFilter, from = param('de'), to = param('ate');
  const archived = sp.get('arquivados') === '1';
  const setQ = setParam('q'), setStatus = setParam('status'), setFrom = setParam('de'), setTo = setParam('ate');
  const setArchived = (v: boolean) => setParam('arquivados')(v ? '1' : '');
  const { data, loading, reload } = useLoad(async () => {
    const group = status === 'emitidos' || status === 'pendentes';
    const [all, clients] = await Promise.all([
      api.listReports({ q, status: group ? '' : status, from, to, archived }),
      api.listClients(),
    ]);
    const reports = status === 'emitidos' ? all.filter((r) => r.status !== 'rascunho')
      : status === 'pendentes' ? all.filter((r) => r.status === 'rascunho' || r.status === 'aguardando')
      : all;
    return { reports, clients };
  }, [q, status, from, to, archived]);
  const hasFilter = !!(q || status || from || to);

  const clientName = (id: string | null) => {
    const c = data?.clients.find((x) => x.id === id);
    return c?.nome_fantasia || c?.razao_social || '—';
  };

  const duplicate = async (id: string) => {
    try {
      const r = await api.duplicateReport(id);
      toast('ok', `Relatório duplicado como ${r.numero}.`);
      nav(`/relatorios/${r.id}/editar`);
    } catch (e) {
      toast('error', (e as Error).message);
    }
  };
  const toggleArchive = async (id: string, value: boolean) => {
    if (value && !(await confirm({ title: 'Arquivar relatório', text: 'O relatório sai da lista principal, mas continua disponível em "Arquivados".', confirm: 'Arquivar' }))) return;
    await api.setArchived(id, value);
    toast('ok', value ? 'Relatório arquivado.' : 'Relatório restaurado.');
    reload();
  };

  return (
    <>
      <PageHeader title="Relatórios" subtitle="Histórico de todos os relatórios emitidos."
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => nav('/relatorios/novo')}>Novo relatório</Button>} />

      <div className="card mb-4 grid gap-3 p-4 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <TextInput className="pl-9" placeholder="Cliente, equipamento, nº ou OP" value={q} onChange={setQ} />
        </div>
        <Select value={status} onChange={setStatus} placeholder="Todos os status" options={[
          { value: 'emitidos', label: 'Emitidos (exceto rascunhos)' },
          { value: 'pendentes', label: 'Pendentes (rascunho + aguardando)' },
          ...(Object.keys(STATUS_LABEL) as ReportStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] })),
        ]} />
        <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
        <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
        <Button variant={archived ? 'dark' : 'secondary'} icon={<Archive className="h-4 w-4" />} onClick={() => setArchived(!archived)}>
          {archived ? 'Arquivados' : 'Ativos'}
        </Button>
      </div>
      {hasFilter && (
        <div className="-mt-2 mb-4 flex justify-end">
          <button type="button" className="text-sm font-semibold text-brand-600 hover:underline" onClick={() => setSp(archived ? { arquivados: '1' } : {}, { replace: true })}>Limpar filtros</button>
        </div>
      )}

      {loading || !data ? <Spinner /> : data.reports.length === 0 ? (
        <div className="card"><Empty icon={<FileText className="h-6 w-6" />} title="Nenhum relatório encontrado" text="Ajuste os filtros ou crie um novo relatório." /></div>
      ) : (
        <div className="space-y-2">
          {data.reports.map((r) => (
            <div key={r.id} className="card flex flex-col gap-3 p-4 md:flex-row md:items-center">
              <Link to={`/relatorios/${r.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num text-sm font-semibold text-ink-900">{r.numero || 'sem número'}{r.revisao ? ` · rev. ${r.revisao}` : ''}</span>
                  <StatusBadge status={r.status} />
                  {r.demonstrativo && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-brand-700">Demonstrativo</span>}
                </div>
                <p className="mt-1 truncate text-[15px] text-ink-800">{r.equipamento_ident || '—'} <span className="text-ink-400">· {clientName(r.client_id)}</span></p>
                <p className="text-xs text-ink-500">OP {r.op || '—'} · {fmtDate(r.data, true)} · {r.operador}</p>
              </Link>
              <div className="flex flex-wrap items-center gap-1.5">
                {isAdmin && (r.status === 'aguardando' || r.status === 'rascunho') && <Button size="sm" variant="ghost" className="text-brand-600" icon={<BadgeCheck className="h-4 w-4" />} onClick={() => nav(`/aprovacoes?r=${r.id}`)}>Aprovar</Button>}
                <Button size="sm" variant="ghost" icon={<Eye className="h-4 w-4" />} onClick={() => nav(`/relatorios/${r.id}`)}>Ver</Button>
                {r.status !== 'aprovado' && <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => nav(`/relatorios/${r.id}/editar`)}>Editar</Button>}
                <Button size="sm" variant="ghost" icon={<Copy className="h-4 w-4" />} onClick={() => duplicate(r.id)}>Duplicar</Button>
                <ShareButtons report={r} compact />
                <Button size="sm" variant="ghost" icon={r.arquivado ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />} onClick={() => toggleArchive(r.id, !r.arquivado)}>
                  {r.arquivado ? 'Restaurar' : 'Arquivar'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
