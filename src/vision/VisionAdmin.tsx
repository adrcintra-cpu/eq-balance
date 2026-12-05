import { useEffect, useState } from 'react';
import { Activity, BookOpen, Check, ImagePlus, Lock, Pencil, Plus, ScanLine, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { api } from '../data';
import { useApp } from '../context';
import type { AiUsage, VisionComponent, VisionFeedback } from '../types';
import { Button, Card, Empty, Field, Modal, PageHeader, Select, Spinner, Stat, TextArea, TextInput, cx, useFeedback, useLoad } from '../components/ui';
import { compressImage } from '../lib/image';
import { fmtDate, fmtNum } from '../lib/format';
import { VISION_CATEGORIES } from './schema';

type Tab = 'base' | 'ident' | 'uso';

export default function VisionAdmin() {
  const { isAdmin } = useApp();
  const [tab, setTab] = useState<Tab>('base');
  if (!isAdmin) return <Empty icon={<Lock className="h-6 w-6" />} title="Acesso restrito" text="A base de conhecimento do EQ Vision é gerenciada pelo administrador." />;
  return (
    <>
      <PageHeader title="Base EQ Vision" subtitle="Componentes de referência, identificações confirmadas e consumo da IA." />
      <div className="mb-5 inline-flex rounded-lg bg-ink-100 p-1">
        {([['base', 'Componentes', BookOpen], ['ident', 'Identificações', ScanLine], ['uso', 'Consumo da IA', Activity]] as const).map(([k, l, I]) => (
          <button key={k} onClick={() => setTab(k)} className={cx('flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold', tab === k ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500')}>
            <I className="h-4 w-4" />{l}
          </button>
        ))}
      </div>
      {tab === 'base' && <ComponentsTab />}
      {tab === 'ident' && <FeedbackTab />}
      {tab === 'uso' && <UsageTab />}
    </>
  );
}

// ---------------- Componentes ----------------
function RefThumb({ path, onRemove }: { path: string; onRemove?: () => void }) {
  const [u, setU] = useState('');
  useEffect(() => { api.visionRefUrl(path).then(setU); }, [path]);
  return (
    <div className="relative h-16 w-20 overflow-hidden rounded-md bg-ink-100">
      {u && <img src={u} alt="" className="h-full w-full object-cover" />}
      {onRemove && <button onClick={onRemove} className="absolute right-0.5 top-0.5 rounded bg-ink-900/70 p-0.5 text-white" aria-label="Remover"><X className="h-3 w-3" /></button>}
    </div>
  );
}

function ComponentsTab() {
  const { toast, confirm } = useFeedback();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<VisionComponent> | null>(null);
  const { data, loading, reload } = useLoad(() => api.listVisionComponents(true), []);
  const list = (data ?? []).filter((c) => [c.nome, c.categoria, ...c.aliases].some((v) => v.toLowerCase().includes(q.toLowerCase())));

  const del = async (c: VisionComponent) => {
    if (!(await confirm({ title: 'Excluir componente', text: `Excluir "${c.nome}" da base? Prefira desativar se ele já foi usado como referência.`, confirm: 'Excluir', danger: true }))) return;
    await api.deleteVisionComponent(c.id);
    toast('ok', 'Componente excluído.');
    reload();
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <TextInput className="pl-9" placeholder="Buscar componente" value={q} onChange={setQ} />
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ nome: '', aliases: [], categoria: VISION_CATEGORIES[0], descricao: '', caracteristicas: '', balanceamento_usual: '', fotos: [], ativo: true })}>Novo componente</Button>
      </div>
      {loading ? <Spinner /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((c) => (
            <div key={c.id} className={cx('card p-4', !c.ativo && 'opacity-60')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">{c.nome}</p>
                  <p className="text-xs text-ink-500">{c.categoria}{c.aliases.length ? ` · ${c.aliases.join(', ')}` : ''}</p>
                </div>
                <div className="flex shrink-0">
                  <Button size="sm" variant="ghost" onClick={() => setEdit(c)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => del(c)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-ink-600">{c.descricao}</p>
              <p className="mt-1 text-xs text-ink-500"><b>Balanceamento usual:</b> {c.balanceamento_usual || '—'}</p>
              {c.fotos.length > 0 && <div className="mt-3 flex gap-2">{c.fotos.slice(0, 4).map((f) => <RefThumb key={f} path={f} />)}</div>}
              {!c.ativo && <p className="mt-2 text-xs font-semibold text-ink-500">Inativo — não é enviado à IA</p>}
            </div>
          ))}
        </div>
      )}
      <ComponentForm value={edit} onClose={() => setEdit(null)} onSaved={reload} />
    </>
  );
}

function ComponentForm({ value, onClose, onSaved }: { value: Partial<VisionComponent> | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [c, setC] = useState<Partial<VisionComponent>>({});
  const [aliases, setAliases] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (value) { setC(value); setAliases((value.aliases ?? []).join(', ')); } }, [value]);
  if (!value) return null;
  const set = <K extends keyof VisionComponent>(k: K) => (v: VisionComponent[K]) => setC((p) => ({ ...p, [k]: v }));

  const save = async (extra?: Partial<VisionComponent>) => {
    if (!c.nome?.trim()) { toast('error', 'Informe o nome técnico.'); return null; }
    setSaving(true);
    try {
      const saved = await api.saveVisionComponent({ ...c, ...extra, nome: c.nome!.trim(), aliases: aliases.split(',').map((a) => a.trim()).filter(Boolean) } as VisionComponent);
      setC(saved);
      onSaved();
      return saved;
    } catch (e) { toast('error', (e as Error).message); return null; } finally { setSaving(false); }
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const saved = c.id ? (c as VisionComponent) : await save();
    if (!saved) return;
    const paths = [...(saved.fotos ?? [])];
    for (const f of Array.from(files).slice(0, 6 - paths.length)) {
      const img = await compressImage(f, 1024, 0.8);
      paths.push(await api.uploadVisionRef(saved.id, img.blob));
    }
    await save({ fotos: paths, id: saved.id });
    toast('ok', 'Fotografias de referência adicionadas.');
  };

  return (
    <Modal open onClose={onClose} title={c.id ? 'Editar componente' : 'Novo componente'} wide
      footer={<><Button variant="secondary" onClick={onClose}>Fechar</Button><Button loading={saving} onClick={async () => { if (await save()) { toast('ok', 'Componente salvo.'); onClose(); } }}>Salvar</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome técnico *" className="sm:col-span-2"><TextInput value={c.nome ?? ''} onChange={set('nome')} /></Field>
        <Field label="Nomes alternativos" hint="Separados por vírgula"><TextInput value={aliases} onChange={setAliases} /></Field>
        <Field label="Categoria"><Select value={c.categoria ?? ''} onChange={set('categoria')} options={VISION_CATEGORIES.map((v) => ({ value: v, label: v }))} /></Field>
        <Field label="Descrição" className="sm:col-span-2"><TextArea rows={3} value={c.descricao ?? ''} onChange={set('descricao')} /></Field>
        <Field label="Características técnicas" className="sm:col-span-2"><TextArea rows={2} value={c.caracteristicas ?? ''} onChange={set('caracteristicas')} /></Field>
        <Field label="Configurações usuais de balanceamento" className="sm:col-span-2"><TextArea rows={2} value={c.balanceamento_usual ?? ''} onChange={set('balanceamento_usual')} /></Field>
        <div className="sm:col-span-2">
          <p className="label">Fotografias de referência</p>
          <div className="flex flex-wrap items-center gap-2">
            {(c.fotos ?? []).map((f) => <RefThumb key={f} path={f} onRemove={() => save({ fotos: (c.fotos ?? []).filter((x) => x !== f) })} />)}
            {(c.fotos ?? []).length < 6 && (
              <label className="flex h-16 w-20 cursor-pointer items-center justify-center rounded-md border border-dashed border-ink-300 text-ink-400 hover:text-brand-600">
                <ImagePlus className="h-5 w-5" />
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
              </label>
            )}
          </div>
          <p className="mt-1 text-xs text-ink-400">Usadas pela equipe para conferência visual. A IA recebe a descrição textual da base.</p>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="h-5 w-5 accent-brand-500" checked={c.ativo ?? true} onChange={(e) => set('ativo')(e.target.checked)} />
          Ativo (enviado como referência nas análises)
        </label>
      </div>
    </Modal>
  );
}

// ---------------- Identificações ----------------
function FeedbackTab() {
  const { toast } = useFeedback();
  const [edit, setEdit] = useState<VisionFeedback | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const [fb, comps] = await Promise.all([api.listVisionFeedback(), api.listVisionComponents(true)]);
    return { fb, comps };
  }, []);
  if (loading || !data) return <Spinner />;
  if (!data.fb.length) return <div className="card"><Empty icon={<ScanLine className="h-6 w-6" />} title="Nenhuma identificação ainda" text="As identificações confirmadas pelos operadores aparecem aqui para revisão." /></div>;

  const toggle = async (f: VisionFeedback) => {
    await api.updateVisionFeedback(f.id, { validado: !f.validado });
    toast('ok', f.validado ? 'Removida das referências.' : 'Validada: passa a ser referência para novas análises.');
    reload();
  };

  return (
    <>
      <p className="mb-3 text-sm text-ink-500">Identificações <b>validadas</b> são enviadas como referência nas próximas análises (sem treinar modelo próprio).</p>
      <div className="card divide-y divide-ink-100">
        {data.fb.map((f) => (
          <div key={f.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink-900">{f.nome_confirmado || '—'} <span className="font-normal text-ink-400">· {f.categoria || 'sem categoria'}</span></p>
              <p className="text-xs text-ink-500">
                IA sugeriu: {f.sugerido_nome ?? '—'} ({f.confianca}) · {fmtDate(f.created_at, true)}
                {f.corrigido && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">corrigido pelo operador</span>}
              </p>
              {f.observacao && <p className="mt-1 text-xs text-ink-600">{f.observacao}</p>}
            </div>
            <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(f)}>Corrigir</Button>
            <Button size="sm" variant={f.validado ? 'dark' : 'secondary'} icon={f.validado ? <ShieldCheck className="h-4 w-4" /> : <Check className="h-4 w-4" />} onClick={() => toggle(f)}>
              {f.validado ? 'Validada' : 'Validar'}
            </Button>
          </div>
        ))}
      </div>
      {edit && <FeedbackForm f={edit} comps={data.comps} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}

function FeedbackForm({ f, comps, onClose, onSaved }: { f: VisionFeedback; comps: VisionComponent[]; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [v, setV] = useState(f);
  const save = async (validado?: boolean) => {
    await api.updateVisionFeedback(f.id, { nome_confirmado: v.nome_confirmado, categoria: v.categoria, tipo_rotor: v.tipo_rotor, observacao: v.observacao, component_id: v.component_id, ...(validado != null ? { validado } : {}) });
    toast('ok', 'Identificação corrigida.');
    onSaved();
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Corrigir identificação"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant="secondary" onClick={() => save()}>Salvar</Button><Button onClick={() => save(true)}>Salvar e validar</Button></>}>
      <div className="grid gap-4">
        <p className="text-sm text-ink-500">Sugestão original da IA: <b>{f.sugerido_nome ?? '—'}</b> ({f.sugerido_categoria ?? 'sem categoria'})</p>
        <Field label="Nome correto"><TextInput value={v.nome_confirmado} onChange={(x) => setV({ ...v, nome_confirmado: x })} /></Field>
        <Field label="Categoria"><Select value={v.categoria} onChange={(x) => setV({ ...v, categoria: x })} placeholder="Selecione" options={VISION_CATEGORIES.map((c) => ({ value: c, label: c }))} /></Field>
        <Field label="Tipo de rotor"><TextInput value={v.tipo_rotor} onChange={(x) => setV({ ...v, tipo_rotor: x })} /></Field>
        <Field label="Componente da base"><Select value={v.component_id ?? ''} onChange={(x) => setV({ ...v, component_id: x || null })} placeholder="Nenhum" options={comps.map((c) => ({ value: c.id, label: c.nome }))} /></Field>
        <Field label="Observação para futuras análises" hint="Ex.: diferença visual que distingue este componente de outro parecido."><TextArea rows={2} value={v.observacao} onChange={(x) => setV({ ...v, observacao: x })} /></Field>
      </div>
    </Modal>
  );
}

// ---------------- Consumo ----------------
function UsageTab() {
  const { data, loading } = useLoad(() => api.listAiUsage(), []);
  if (loading || !data) return <Spinner />;
  const month = new Date().toISOString().slice(0, 7);
  const m = data.filter((u: AiUsage) => u.created_at.startsWith(month));
  const ok = m.filter((u) => u.status === 'ok');
  const sum = (k: 'input_tokens' | 'output_tokens') => ok.reduce((s, u) => s + (u[k] ?? 0), 0);
  const avg = ok.length ? ok.reduce((s, u) => s + u.latency_ms, 0) / ok.length / 1000 : null;
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
         <Stat label="Chamadas à IA no mês" value={m.length} icon={<ScanLine className="h-4 w-4" />} tone="brand" />
        <Stat label="Com falha" value={m.length - ok.length} icon={<X className="h-4 w-4" />} tone="warn" />
        <Stat label="Tokens (entrada / saída)" value={`${fmtNum(sum('input_tokens') / 1000, 1)}k / ${fmtNum(sum('output_tokens') / 1000, 1)}k`} icon={<Activity className="h-4 w-4" />} />
        <Stat label="Tempo médio" value={avg == null ? '—' : fmtNum(avg, 1)} unit="s" icon={<Activity className="h-4 w-4" />} />
      </div>
      <Card title="Registro de uso">
        {data.length === 0 ? <Empty icon={<Activity className="h-6 w-6" />} title="Nenhum uso registrado" /> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-ink-500">
                <tr><th className="px-5 py-2">Data</th><th className="px-3 py-2">Recurso</th><th className="px-3 py-2">Modelo</th><th className="px-3 py-2 text-right">Arquivos</th><th className="px-3 py-2 text-right">Tokens</th><th className="px-3 py-2 text-right">Tempo</th><th className="px-5 py-2">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.slice(0, 100).map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-2 text-ink-600">{fmtDate(u.created_at, true)}</td>
                    <td className="px-3 py-2 text-ink-600">{u.recurso === 'clientes' ? 'Importação de clientes' : 'EQ Vision'}</td>
                    <td className="px-3 py-2 text-ink-600">{u.model}</td>
                    <td className="num px-3 py-2 text-right">{u.images}</td>
                    <td className="num px-3 py-2 text-right">{u.input_tokens != null ? `${fmtNum(u.input_tokens, 0)} / ${fmtNum(u.output_tokens, 0)}` : '—'}</td>
                    <td className="num px-3 py-2 text-right">{u.latency_ms ? `${fmtNum(u.latency_ms / 1000, 1)} s` : '—'}</td>
                    <td className="px-5 py-2">{u.status === 'ok' ? <span className="text-ok-700">OK</span> : <span className="text-bad-700" title={u.error ?? ''}>Falha</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-ink-400">Em produção o servidor registra cada chamada na tabela <code>ai_usage</code>. O custo depende da tabela de preços do provedor configurado.</p>
      </Card>
    </>
  );
}
