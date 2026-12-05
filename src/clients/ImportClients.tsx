import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, Download, FileSpreadsheet, FileText, Loader2, ScanLine, Trash2, Upload, XCircle,
} from 'lucide-react';
import { api } from '../data';
import type { Client } from '../types';
import { Button, Card, Select, Spinner, cx, useFeedback } from '../components/ui';
import { detectHeader, guessMapping, readSpreadsheet, rowsToFields, templateCSV, TARGET_LABEL, type ClientFields, type Grid, type Target } from './importParse';
import { checkRows, fillEmpty, initialActions, newDraft, normalizeFields, type DraftClient, type RowAction } from './importReview';
import { extractFromDocument } from './extractClient';

interface Sheet { name: string; grid: Grid; headerRow: number; mapping: Target[] }
interface DocJob { id: string; file: File; status: 'fila' | 'lendo' | 'ok' | 'erro'; msg?: string; found?: number }
type Filter = 'todos' | 'prontos' | 'erros' | 'duplicados' | 'ignorados';

const MAX_DOCS = 50;
const PAGE = 150;

export default function ImportClients() {
  const nav = useNavigate();
  const { toast, confirm } = useFeedback();
  const [existing, setExisting] = useState<Client[] | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [rows, setRows] = useState<DraftClient[]>([]);
  const [jobs, setJobs] = useState<DocJob[]>([]);
  const [filter, setFilter] = useState<Filter>('todos');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [importing, setImporting] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<{ criados: number; atualizados: number; falhas: string[] } | null>(null);
  const running = useRef(false);
  const jobsRef = useRef<DocJob[]>([]);
  jobsRef.current = jobs;

  useEffect(() => { api.listClients().then(setExisting); }, []);

  const checks = useMemo(() => checkRows(rows, existing ?? []), [rows, existing]);

  // ---------------- planilha ----------------
  async function onSheet(file?: File) {
    if (!file) return;
    try {
      const grid = await readSpreadsheet(file);
      if (grid.length < 2) return toast('error', 'A planilha não tem linhas de dados.');
      const headerRow = detectHeader(grid);
      const mapping = guessMapping(grid[headerRow]);
      if (!mapping.includes('razao_social') && !mapping.includes('nome_fantasia')) toast('info', 'Não reconheci a coluna da razão social. Indique no mapeamento abaixo.');
      applySheet({ name: file.name, grid, headerRow, mapping });
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }
  function applySheet(s: Sheet) {
    setSheet(s);
    const fields = rowsToFields(s.grid, s.headerRow, s.mapping);
    const drafts = fields.map((f, i) => newDraft(f, `${s.name} · linha ${s.headerRow + i + 2}`, { key: `sheet-${i}` }));
    setRows((prev) => initialActions([...drafts, ...prev.filter((r) => !r.key.startsWith('sheet-'))], existing ?? []));
    setSummary(null);
  }
  const setMap = (i: number, t: Target) => sheet && applySheet({ ...sheet, mapping: sheet.mapping.map((m, j) => (j === i ? t : m === t && t !== 'ignorar' ? 'ignorar' : m)) });

  // ---------------- documentos (IA) ----------------
  function onDocs(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, MAX_DOCS - jobs.length);
    if (files.length > list.length) toast('info', `Máximo de ${MAX_DOCS} documentos por vez.`);
    setJobs((j) => [...j, ...list.map((file) => ({ id: crypto.randomUUID(), file, status: 'fila' as const }))]);
    setSummary(null);
    setTimeout(runQueue, 0);
  }
  async function runQueue() {
    if (running.current) return;
    running.current = true;
    try {
      for (;;) {
        const next = jobsRef.current.find((j) => j.status === 'fila');
        if (!next) break;
        setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, status: 'lendo' } : j)));
        try {
          const out = await extractFromDocument(next.file);
          await api.logAiUsageLocal({ recurso: 'clientes', provider: out.usage.provider, model: out.usage.model, images: 1, input_tokens: out.usage.input_tokens, output_tokens: out.usage.output_tokens, latency_ms: out.usage.latency_ms, status: 'ok', error: null });
          const r = out.result;
          const drafts = r.clientes.map((c, i) =>
            newDraft(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ?? ''])) as Partial<ClientFields>,
              `${next.file.name}${r.clientes.length > 1 ? ` · item ${i + 1}` : ''}${r.tipo_documento ? ` (${r.tipo_documento})` : ''}`,
              { confianca: r.confianca_qualitativa, pendentes: r.campos_pendentes }));
          setRows((prev) => [...prev, ...initialActions(drafts, existing ?? []).map((d) => ({ ...d, action: prev.some((p) => p.action !== 'ignorar' && sameId(p.f, d.f)) ? 'ignorar' as RowAction : d.action }))]);
          setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, status: r.documento_legivel || r.clientes.length ? 'ok' : 'erro', found: r.clientes.length, msg: r.clientes.length ? r.observacao ?? undefined : r.observacao ?? 'Nenhum dado cadastral encontrado.' } : j)));
        } catch (e) {
          const msg = (e as Error).message;
          await api.logAiUsageLocal({ recurso: 'clientes', provider: '—', model: '—', images: 1, input_tokens: null, output_tokens: null, latency_ms: 0, status: 'erro', error: msg });
          setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, status: 'erro', msg } : j)));
          if (/IA não configurada|VISION_API_KEY|limite/i.test(msg)) {
            setJobs((js) => js.map((j) => (j.status === 'fila' ? { ...j, status: 'erro', msg: 'Cancelado: ' + msg } : j)));
            break;
          }
        }
      }
    } finally {
      running.current = false;
    }
  }

  // ---------------- edição ----------------
  const edit = (key: string, patch: Partial<ClientFields>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, f: { ...r.f, ...patch } } : r)));
  const blurNormalize = (key: string) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, f: normalizeFields(r.f) } : r)));
  const setAction = (key: string, action: RowAction) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, action } : r)));

  const stat = (r: DraftClient) => {
    const c = checks.get(r.key);
    if (!c) return 'ignorados';
    if (r.action === 'ignorar') return c.errors.length ? 'erros' : c.dupExisting || c.dupInBatch ? 'duplicados' : 'ignorados';
    if (c.errors.length) return 'erros';
    if (c.dupInBatch) return 'duplicados'; // "Cadastrar novo" sobre um existente é escolha explícita do operador
    return 'prontos';
  };
  const counts = useMemo(() => {
    const k = { todos: rows.length, prontos: 0, erros: 0, duplicados: 0, ignorados: 0 } as Record<Filter, number>;
    rows.forEach((r) => { k[stat(r) as Filter]++; });
    return k;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, checks]);
  const visible = rows.filter((r) => filter === 'todos' || stat(r) === filter);
  const ready = rows.filter((r) => stat(r) === 'prontos');

  async function runImport() {
    if (!ready.length) return;
    if (!(await confirm({ title: 'Importar clientes', text: `Cadastrar ${ready.filter((r) => r.action === 'importar').length} novo(s) e atualizar ${ready.filter((r) => r.action === 'atualizar').length} existente(s)? Na atualização só campos vazios são preenchidos.`, confirm: 'Importar' }))) return;
    setImporting({ done: 0, total: ready.length });
    let criados = 0, atualizados = 0;
    const falhas: string[] = [];
    const doneKeys = new Set<string>();
    for (const [i, r] of ready.entries()) {
      try {
        const dup = checks.get(r.key)?.dupExisting;
        if (r.action === 'atualizar' && dup) { await api.saveClient(fillEmpty(dup, r.f)); atualizados++; }
        else { await api.saveClient({ ...r.f }); criados++; }
        doneKeys.add(r.key);
      } catch (e) {
        falhas.push(`${r.f.razao_social || r.fonte}: ${(e as Error).message}`);
      }
      setImporting({ done: i + 1, total: ready.length });
    }
    setImporting(null);
    setRows((rs) => rs.filter((r) => !doneKeys.has(r.key)));
    setExisting(await api.listClients());
    setSummary({ criados, atualizados, falhas });
    toast(falhas.length ? 'error' : 'ok', `${criados} cliente(s) cadastrado(s), ${atualizados} atualizado(s)${falhas.length ? `, ${falhas.length} falha(s)` : ''}.`);
  }

  const downloadTemplate = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(templateCSV());
    a.download = 'modelo_importacao_clientes.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  if (!existing) return <Spinner />;
  const docBusy = jobs.some((j) => j.status === 'fila' || j.status === 'lendo');

  return (
    <div className="pb-24">
      <Link to="/clientes" className="mb-2 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" /> Clientes</Link>
      <h1 className="text-2xl font-bold tracking-tight text-ink-900">Importar clientes</h1>
      <p className="mb-6 mt-1 text-sm text-ink-500">Envie uma planilha ou documentos. Nada é cadastrado antes da sua conferência.</p>

      <div className="grid gap-4 md:grid-cols-2">
        <DropCard
          icon={<FileSpreadsheet className="h-6 w-6" />} title="Planilha Excel ou CSV" text="Uma linha por cliente. As colunas são reconhecidas automaticamente (razão social, CNPJ, telefone, e-mail, endereço…)."
          accept=".xlsx,.csv,.txt,.xls" onFiles={(f) => onSheet(f?.[0])}
          footer={<button onClick={downloadTemplate} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"><Download className="h-4 w-4" />Baixar planilha-modelo</button>}
        />
        <DropCard
          dark icon={<ScanLine className="h-6 w-6" />} title="Documentos com IA (PDF ou foto)" text="Cartão CNPJ, ficha cadastral, cartão de visita, pedido ou lista. A IA lê cada arquivo e extrai os dados para conferência."
          accept="application/pdf,image/*" multiple onFiles={onDocs}
          footer={<span className="text-xs text-ink-400">Até {MAX_DOCS} arquivos · PDF até 3 MB · os documentos são enviados ao provedor de IA configurado</span>}
        />
      </div>

      {jobs.length > 0 && (
        <Card className="mt-6" title={<span className="flex items-center gap-2">Documentos {docBusy && <Loader2 className="h-4 w-4 animate-spin text-brand-500" />}</span>}
          action={!docBusy && <Button size="sm" variant="ghost" onClick={() => setJobs([])}>Limpar lista</Button>}>
          <ul className="divide-y divide-ink-100 text-sm">
            {jobs.map((j) => (
              <li key={j.id} className="flex items-start gap-3 py-2">
                {j.status === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok-500" /> : j.status === 'erro' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-bad-500" /> : j.status === 'lendo' ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-brand-500" /> : <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink-800">{j.file.name}</p>
                  <p className="text-xs text-ink-500">
                    {j.status === 'fila' ? 'Na fila' : j.status === 'lendo' ? 'Lendo documento…' : j.status === 'ok' ? `${j.found} cliente(s) encontrado(s)` : 'Falhou'}
                    {j.msg && ` — ${j.msg}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {sheet && (
        <Card className="mt-6" title={`Colunas da planilha · ${sheet.name}`} action={<span className="text-xs text-ink-500">{sheet.grid.length - sheet.headerRow - 1} linhas</span>}>
          <p className="mb-3 text-sm text-ink-500">Confira para onde vai cada coluna. Número, bairro, cidade, UF e CEP são juntados no endereço.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sheet.grid[sheet.headerRow].map((h, i) => (
              <div key={i} className="rounded-lg border border-ink-100 p-3">
                <p className="truncate text-xs text-ink-500">Coluna “{h || `#${i + 1}`}” <span className="text-ink-400">· ex.: {sheet.grid[sheet.headerRow + 1]?.[i] || '—'}</span></p>
                <Select className="mt-1 h-10 text-sm" value={sheet.mapping[i] ?? 'ignorar'} onChange={(v) => setMap(i, v as Target)}
                  options={(Object.keys(TARGET_LABEL) as Target[]).map((t) => ({ value: t, label: TARGET_LABEL[t] }))} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {summary && (
        <div className={cx('mt-6 rounded-xl border p-4', summary.falhas.length ? 'border-amber-300 bg-amber-50' : 'border-ok-500/30 bg-ok-50')}>
          <p className="font-semibold text-ink-900">Importação concluída: {summary.criados} cadastrado(s), {summary.atualizados} atualizado(s).</p>
          {summary.falhas.length > 0 && <ul className="mt-2 list-inside list-disc text-sm text-amber-900">{summary.falhas.map((f) => <li key={f}>{f}</li>)}</ul>}
          <Button size="sm" variant="secondary" className="mt-3" onClick={() => nav('/clientes')}>Ver clientes</Button>
        </div>
      )}

      {rows.length > 0 && (
        <Card className="mt-6" title="Prévia da importação" action={
          <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={async () => {
            if (await confirm({ title: 'Limpar prévia', text: 'Remover todas as linhas da prévia? Nada foi cadastrado ainda.', confirm: 'Limpar', danger: true })) { setRows([]); setSheet(null); }
          }}>Limpar</Button>
        }>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {([['todos', 'Todos'], ['prontos', 'Prontos'], ['erros', 'Com erro'], ['duplicados', 'Duplicados'], ['ignorados', 'Ignorados']] as [Filter, string][]).map(([k, l]) => (
              <button key={k} onClick={() => { setFilter(k); setLimit(PAGE); }}
                className={cx('h-9 rounded-full px-3.5 text-sm font-medium', filter === k ? 'bg-ink-800 text-white' : 'bg-ink-100 text-ink-600 hover:bg-ink-200')}>
                {l} <span className="num ml-1 opacity-70">{counts[k]}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {visible.slice(0, limit).map((r) => {
              const c = checks.get(r.key)!;
              const st = stat(r);
              const isOpen = open === r.key;
              return (
                <div key={r.key} className={cx('rounded-xl border', st === 'prontos' ? 'border-ink-100' : st === 'erros' ? 'border-bad-500/30 bg-bad-50/30' : st === 'duplicados' ? 'border-amber-300 bg-amber-50/40' : 'border-ink-100 bg-ink-50/60 opacity-70')}>
                  <div className="flex flex-wrap items-center gap-2 p-3">
                    <button onClick={() => setOpen(isOpen ? null : r.key)} className="rounded p-1 text-ink-400 hover:bg-ink-100" aria-label="Detalhes">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <input className="input h-10 min-w-[200px] flex-[2] text-sm font-medium" placeholder="Razão social *" value={r.f.razao_social} onChange={(e) => edit(r.key, { razao_social: e.target.value })} />
                    <input className="input num h-10 w-48 text-sm" placeholder="CNPJ" value={r.f.cnpj} onChange={(e) => edit(r.key, { cnpj: e.target.value })} onBlur={() => blurNormalize(r.key)} />
                    <input className="input hidden h-10 w-40 text-sm lg:block" placeholder="Telefone" value={r.f.telefone} onChange={(e) => edit(r.key, { telefone: e.target.value })} onBlur={() => blurNormalize(r.key)} />
                    <input className="input hidden h-10 min-w-[180px] flex-1 text-sm xl:block" placeholder="E-mail" value={r.f.email} onChange={(e) => edit(r.key, { email: e.target.value })} />
                    <select className="input h-10 w-40 text-sm" value={r.action} onChange={(e) => setAction(r.key, e.target.value as RowAction)}>
                      {!(c.dupExisting && r.f.cnpj.replace(/\D/g, '')) && <option value="importar">{c.dupExisting ? 'Cadastrar novo' : 'Importar'}</option>}
                      {c.dupExisting && <option value="atualizar">Completar existente</option>}
                      <option value="ignorar">Ignorar</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-1.5 px-3 pb-3 pl-11 text-xs">
                    {c.errors.map((e) => <span key={e} className="rounded bg-bad-50 px-1.5 py-0.5 font-semibold text-bad-700">{e}</span>)}
                    {c.dupExisting && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">Já cadastrado: {c.dupExisting.nome_fantasia || c.dupExisting.razao_social}</span>}
                    {c.dupInBatch && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">Repetido no lote</span>}
                    {r.confianca && <span className="rounded bg-ink-100 px-1.5 py-0.5 text-ink-600">IA · confiança {r.confianca}</span>}
                    {c.warnings.slice(0, isOpen ? 20 : 2).map((w) => <span key={w} className="rounded bg-ink-100 px-1.5 py-0.5 text-ink-600">{w}</span>)}
                    <span className="text-ink-400">{r.fonte}</span>
                  </div>
                  {isOpen && (
                    <div className="grid gap-2 border-t border-ink-100 p-3 sm:grid-cols-2 lg:grid-cols-3">
                      {([['nome_fantasia', 'Nome fantasia'], ['responsavel', 'Responsável'], ['telefone', 'Telefone'], ['whatsapp', 'WhatsApp'], ['email', 'E-mail']] as [keyof ClientFields, string][]).map(([k, l]) => (
                        <label key={k} className="text-xs text-ink-500">{l}
                          <input className="input mt-1 h-10 text-sm" value={r.f[k]} onChange={(e) => edit(r.key, { [k]: e.target.value })} onBlur={() => blurNormalize(r.key)} />
                        </label>
                      ))}
                      <label className="text-xs text-ink-500 sm:col-span-2 lg:col-span-3">Endereço
                        <input className="input mt-1 h-10 text-sm" value={r.f.endereco} onChange={(e) => edit(r.key, { endereco: e.target.value })} />
                      </label>
                      <label className="text-xs text-ink-500 sm:col-span-2 lg:col-span-3">Observações
                        <textarea className="input mt-1 h-auto py-2 text-sm" rows={2} value={r.f.observacoes} onChange={(e) => edit(r.key, { observacoes: e.target.value })} />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {visible.length > limit && <Button variant="ghost" className="mt-3 w-full" onClick={() => setLimit((l) => l + PAGE)}>Mostrar mais {Math.min(PAGE, visible.length - limit)}</Button>}
          {visible.length === 0 && <p className="py-6 text-center text-sm text-ink-400">Nenhuma linha neste filtro.</p>}
        </Card>
      )}

      {rows.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:left-auto lg:right-0 lg:w-[calc(100%-16rem)]">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <p className="text-sm text-ink-600">
              <b className="num text-ink-900">{ready.length}</b> pronto(s) para importar
              {counts.erros > 0 && <span className="ml-2 inline-flex items-center gap-1 text-bad-700"><AlertTriangle className="h-4 w-4" />{counts.erros} com erro</span>}
            </p>
            <Button size="lg" disabled={!ready.length || !!importing || docBusy} loading={!!importing} icon={<Upload className="h-5 w-5" />} onClick={runImport}>
              {importing ? `Importando ${importing.done}/${importing.total}…` : `Importar ${ready.length}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function sameId(a: ClientFields, b: ClientFields): boolean {
  const da = a.cnpj.replace(/\D/g, '');
  const db = b.cnpj.replace(/\D/g, '');
  return da ? da === db : !!a.razao_social && a.razao_social.toLowerCase() === b.razao_social.toLowerCase();
}

function DropCard({ icon, title, text, accept, multiple, onFiles, footer, dark }: {
  icon: React.ReactNode; title: string; text: string; accept: string; multiple?: boolean; onFiles: (f: FileList | null) => void; footer?: React.ReactNode; dark?: boolean;
}) {
  const [drag, setDrag] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); onFiles(e.dataTransfer.files); }}
      className={cx('card flex flex-col p-5 transition-colors', drag && 'border-brand-500 bg-brand-50')}
    >
      <div className={cx('mb-3 w-fit rounded-xl p-2.5', dark ? 'bg-ink-800 text-brand-400' : 'bg-ink-100 text-ink-700')}>{icon}</div>
      <p className="font-semibold text-ink-900">{title}</p>
      <p className="mt-1 flex-1 text-sm text-ink-500">{text}</p>
      <label className="mt-4 inline-flex h-11 w-fit cursor-pointer items-center gap-2 rounded-lg bg-brand-500 px-4 text-[15px] font-semibold text-white hover:bg-brand-600">
        <Upload className="h-4 w-4" />Selecionar {multiple ? 'arquivos' : 'arquivo'}
        <input type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      </label>
      <p className="mt-2 hidden text-xs text-ink-400 sm:block">ou arraste para cá</p>
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}
