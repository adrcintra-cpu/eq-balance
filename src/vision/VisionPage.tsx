import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, Camera, CheckCircle2, FileText, ImagePlus, Info, Lightbulb, Loader2, Plus, RefreshCw, ScanLine, Trash2, Upload, X,
} from 'lucide-react';
import { api } from '../data';
import { newReport } from '../data/defaults';
import { useApp } from '../context';
import type { Photo, Report } from '../types';
import { compressImage } from '../lib/image';
import { uid } from '../lib/format';
import { Button, Card, Select, Spinner, TextArea, cx, useFeedback } from '../components/ui';
import { analyzeImages, VisionUnavailable } from './client';
import { applyReview, buildReview, type Action, type ReviewField } from './apply';
import { PHOTO_KIND_LABEL, VISION_CATEGORIES, type PhotoKind, type VisionResponse } from './schema';

const MAX = 5;
const PRIMARY: PhotoKind[] = ['frontal', 'lateral', 'placa'];
const CONF_LABEL = { alta: 'Confiança alta', media: 'Confiança média', baixa: 'Confiança baixa' } as const;
const NEW_DRAFT_KEY = 'eqb.draft.new';

interface Shot {
  id: string;
  kind: PhotoKind;
  blob: Blob;
  url: string;
  path: string | null;
  width: number;
  height: number;
}

type Phase = 'captura' | 'analise' | 'conferencia' | 'erro';

export default function VisionPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const { settings, profile } = useApp();
  const { toast } = useFeedback();
  const [report, setReport] = useState<Report | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(0);
  const [phase, setPhase] = useState<Phase>('captura');
  const [errorMsg, setErrorMsg] = useState('');
  const [resp, setResp] = useState<VisionResponse | null>(null);
  const [fields, setFields] = useState<ReviewField[]>([]);
  const [categoria, setCategoria] = useState('');
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    (async () => {
      if (id) {
        const r = await api.getReport(id);
        if (!r) { toast('error', 'Relatório não encontrado.'); return nav('/relatorios'); }
        if (r.status === 'aprovado') { toast('info', 'Relatório aprovado: crie uma revisão para alterar.'); return nav(`/relatorios/${id}`); }
        setReport(r);
      } else if ((loc.state as { draft?: Report } | null)?.draft) {
        setReport((loc.state as { draft: Report }).draft);
      } else {
        const r = newReport(settings, profile?.nome ?? '', profile?.id ?? null);
        const cid = sp.get('cliente');
        if (cid) r.client_id = cid;
        setReport(r);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!report) return <Spinner />;
  const room = MAX - report.photos.length - shots.length;

  async function addFiles(files: FileList | File[], kind?: PhotoKind) {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!list.length) return toast('error', 'Selecione arquivos de imagem.');
    if (room <= 0) return toast('error', `Limite de ${MAX} fotografias por relatório.`);
    const take = list.slice(0, room);
    if (list.length > take.length) toast('info', `Somente ${take.length} foto(s) adicionada(s) — limite de ${MAX}.`);
    setBusy((b) => b + take.length);
    for (const [i, f] of take.entries()) {
      try {
        // 1568 px: resolução recomendada para análise e suficiente para o PDF
        const c = await compressImage(f, 1568, 0.82);
        const sid = uid();
        const path = await api.uploadPhoto(report!.id, sid, c.blob).catch(() => null);
        if (!path) toast('error', 'Fotografia não pôde ser salva no armazenamento; ela será usada só na análise.');
        setShots((prev) => {
          const replacing = kind && i === 0 && PRIMARY.includes(kind);
          const base = replacing ? prev.filter((p) => p.kind !== kind) : prev;
          const k = replacing ? kind! : nextKind(base);
          return [...base, { id: sid, kind: k, blob: c.blob, url: URL.createObjectURL(c.blob), path, width: c.width, height: c.height }];
        });
      } catch (e) {
        toast('error', `${f.name}: ${(e as Error).message}`);
      } finally {
        setBusy((b) => b - 1);
      }
    }
  }
  function nextKind(list: Shot[]): PhotoKind {
    const used = new Set(list.map((s) => s.kind));
    return PRIMARY.find((k) => !used.has(k)) ?? 'detalhe';
  }
  const removeShot = (sid: string) => setShots((l) => l.filter((s) => s.id !== sid));

  async function analyze() {
    if (!shots.length) return toast('error', 'Adicione ao menos uma fotografia.');
    setPhase('analise');
    try {
      const out = await analyzeImages(shots.map((s) => ({ blob: s.blob, kind: s.kind })));
      await api.logAiUsageLocal({ recurso: 'eq_vision', ...out.usage, status: 'ok', error: null });
      setResp(out);
      setFields(buildReview(out.result, report!));
      setCategoria(out.result.categoria ?? '');
      if (!out.result.identificado) toast('info', 'Componente não identificado com segurança. Veja a recomendação e as alternativas.');
      setPhase('conferencia');
    } catch (e) {
      const msg = e instanceof VisionUnavailable ? e.message : `Falha inesperada: ${(e as Error).message}`;
      await api.logAiUsageLocal({ recurso: 'eq_vision', provider: '—', model: '—', images: shots.length, input_tokens: null, output_tokens: null, latency_ms: 0, status: 'erro', error: msg });
      setErrorMsg(msg);
      setPhase('erro');
    }
  }

  function withPhotos(r: Report): Report {
    const existing = r.photos.length;
    const added: Photo[] = shots
      .filter((s) => s.path)
      .map((s, i) => ({ id: s.id, path: s.path!, legenda: PHOTO_KIND_LABEL[s.kind], ordem: existing + i, principal: false, width: s.width, height: s.height }));
    let photos = [...r.photos.map((p) => ({ ...p })), ...added];
    if (!photos.some((p) => p.principal) && photos.length) {
      const main = photos.find((p) => p.legenda === PHOTO_KIND_LABEL.frontal) ?? photos[0];
      photos = photos.map((p) => ({ ...p, principal: p === main }));
    }
    return { ...r, photos };
  }

  async function finish(next: Report, fromVision: boolean) {
    setSaving(true);
    try {
      if (id) {
        await api.saveReport(next);
        nav(`/relatorios/${id}/editar`, { state: { fromVision } });
      } else {
        localStorage.setItem(NEW_DRAFT_KEY, JSON.stringify(next));
        nav('/relatorios/novo/manual', { state: { fromVision } });
      }
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function confirm() {
    if (!resp) return;
    const next = withPhotos(applyReview(report!, fields, resp.result, { modelo: resp.usage.model, categoria: categoria || null, confirmadoPor: profile?.nome ?? null }));
    const pendentes = fields.filter((f) => f.critical && f.action === 'aplicar');
    if (pendentes.length) toast('info', `Confirmados pelo operador: ${pendentes.map((f) => f.label.toLowerCase()).join(', ')}.`);
    const nome = fields.find((f) => f.key === 'equipamento_ident');
    const tipo = fields.find((f) => f.key === 'tipo_rotor');
    const nomeFinal = nome?.action === 'aplicar' ? nome.value : next.equipamento_ident;
    await api.saveVisionFeedback({
      report_id: id ?? null, // relatório novo ainda não existe no banco
      sugerido_nome: resp.result.nome_componente,
      sugerido_categoria: resp.result.categoria,
      confianca: resp.result.confianca_qualitativa,
      nome_confirmado: nomeFinal || resp.result.nome_componente || '',
      categoria: categoria || resp.result.categoria || '',
      tipo_rotor: tipo?.action === 'aplicar' ? tipo.value : next.tipo_rotor,
      observacao: '',
      corrigido: (nome?.value ?? '') !== (nome?.initial ?? '') || (categoria || null) !== resp.result.categoria,
      component_id: null,
    }).catch(() => {});
    toast('ok', 'Identificação aplicada. Confira e complete o relatório.');
    finish(next, true);
  }

  const manual = () => finish(withPhotos(report!), false);

  const setField = (key: string, patch: Partial<ReviewField>) => setFields((l) => l.map((f) => (f.key === key ? { ...f, ...patch } : f)));

  // ---------------- render ----------------
  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-2 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Voltar</button>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-ink-800 p-2.5 text-brand-400"><ScanLine className="h-6 w-6" /></div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink-900">EQ Vision</h1>
            <p className="text-sm text-ink-500">Identificação assistida do componente por fotografia. Tudo é conferido por você antes de entrar no relatório.</p>
          </div>
        </div>
        {phase !== 'analise' && <Button variant="ghost" icon={<FileText className="h-4 w-4" />} loading={saving} onClick={manual}>Preencher manualmente</Button>}
      </div>

      {phase === 'captura' && (
        <div className="space-y-5">
          <Card title="Fotografias do componente" action={<span className="text-xs text-ink-500">{MAX - room}/{MAX} no relatório</span>}>
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
              className={cx('grid gap-3 rounded-xl sm:grid-cols-3', drag && 'ring-2 ring-brand-500 ring-offset-4')}
            >
              {PRIMARY.map((k) => (
                <Slot key={k} kind={k} shot={shots.find((s) => s.kind === k)} disabled={room <= 0 && !shots.some((s) => s.kind === k)}
                  onFiles={(f) => addFiles(f, k)} onRemove={removeShot} />
              ))}
            </div>
            {shots.filter((s) => !PRIMARY.includes(s.kind)).length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {shots.filter((s) => !PRIMARY.includes(s.kind)).map((s) => (
                  <div key={s.id} className="relative aspect-[4/3] overflow-hidden rounded-lg bg-ink-100">
                    <img src={s.url} alt="" className="h-full w-full object-cover" />
                    <button onClick={() => removeShot(s.id)} className="absolute right-1.5 top-1.5 rounded-md bg-ink-900/70 p-1 text-white" aria-label="Remover"><X className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <FilePick multiple disabled={room <= 0} onFiles={(f) => addFiles(f)}>
                <span className="inline-flex h-11 items-center gap-2 rounded-lg border border-ink-200 bg-white px-4 text-[15px] font-semibold text-ink-800 hover:bg-ink-50"><Plus className="h-4 w-4" />Foto complementar</span>
              </FilePick>
              <span className="hidden text-sm text-ink-400 sm:inline"><Upload className="mr-1 inline h-4 w-4" />ou arraste imagens para cá</span>
              {busy > 0 && <span className="flex items-center gap-2 text-sm text-ink-500"><Loader2 className="h-4 w-4 animate-spin text-brand-500" />Preparando {busy}…</span>}
            </div>
            <p className="mt-3 text-xs text-ink-400">Dica: foto da placa bem enquadrada, sem reflexo, permite ler fabricante, modelo, potência e rotação. As fotos entram automaticamente no relatório.</p>
          </Card>
          <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-ink-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
            <Button size="lg" className="flex-1 sm:flex-none" disabled={!shots.length || busy > 0} icon={<ScanLine className="h-5 w-5" />} onClick={analyze}>Analisar fotografias</Button>
          </div>
        </div>
      )}

      {phase === 'analise' && (
        <Card>
          <div className="mx-auto flex max-w-md flex-col items-center py-6 text-center">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-ink-900">
              {shots[0] && <img src={shots[0].url} alt="" className="h-full w-full object-cover opacity-80" />}
              <div className="eq-scan pointer-events-none absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-brand-500/25 to-transparent" />
              <div className="absolute inset-3 rounded-lg border border-white/20" />
            </div>
            <p className="mt-5 flex items-center gap-2 font-semibold text-ink-900"><Loader2 className="h-5 w-5 animate-spin text-brand-500" />Analisando {shots.length} fotografia(s)…</p>
            <p className="mt-1 text-sm text-ink-500">Identificando o componente e lendo a placa. Leva alguns segundos.</p>
          </div>
        </Card>
      )}

      {phase === 'erro' && (
        <Card>
          <div className="flex flex-col items-center py-8 text-center">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-600"><AlertTriangle className="h-7 w-7" /></div>
            <p className="mt-3 font-semibold text-ink-900">Não foi possível concluir a análise</p>
            <p className="mt-1 max-w-md text-sm text-ink-500">{errorMsg}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={analyze}>Tentar novamente</Button>
              <Button icon={<FileText className="h-4 w-4" />} loading={saving} onClick={manual}>Preencher manualmente</Button>
            </div>
            <p className="mt-3 text-xs text-ink-400">As fotografias já enviadas serão mantidas no relatório.</p>
          </div>
        </Card>
      )}

      {phase === 'conferencia' && resp && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {shots.map((s, i) => (
                <div key={s.id} className={cx('relative overflow-hidden rounded-lg bg-ink-100', i === 0 ? 'col-span-3 aspect-video max-h-72' : 'aspect-square')}>
                  <img src={s.url} alt={PHOTO_KIND_LABEL[s.kind]} className="h-full w-full object-cover" />
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-ink-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white">{PHOTO_KIND_LABEL[s.kind]}</span>
                </div>
              ))}
            </div>

            <div className={cx('rounded-xl border p-4', resp.result.confianca_qualitativa === 'alta' ? 'border-ok-500/30 bg-ok-50/60' : resp.result.confianca_qualitativa === 'media' ? 'border-amber-300 bg-amber-50/60' : 'border-bad-500/30 bg-bad-50/60')}>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{resp.result.identificado ? CONF_LABEL[resp.result.confianca_qualitativa] : 'Não identificado com segurança'}</p>
              <p className="mt-0.5 text-lg font-semibold text-ink-900">{resp.result.nome_componente ?? 'Componente não identificado'}</p>
              <label className="mt-3 block text-xs text-ink-500">Categoria</label>
              <Select value={categoria} onChange={setCategoria} placeholder="Não definida"
                options={[...new Set([...(resp.result.categoria ? [resp.result.categoria] : []), ...VISION_CATEGORIES])].map((c) => ({ value: c, label: c }))} />
            </div>

            {resp.result.recomendacao && (
              <div className="flex gap-2 rounded-xl bg-brand-50 p-4 text-sm text-brand-900"><Camera className="mt-0.5 h-4 w-4 shrink-0" /><span><b>Recomendação:</b> {resp.result.recomendacao}</span></div>
            )}
            <InfoList icon={<Info className="h-4 w-4" />} title="Evidências visuais" items={resp.result.evidencias_visuais} />
            <InfoList icon={<AlertTriangle className="h-4 w-4 text-amber-500" />} title="Campos pendentes — confirmar em campo" items={resp.result.campos_pendentes} />
            {resp.result.identificacoes_alternativas.length > 0 && (
              <div className="card p-4">
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-800"><Lightbulb className="h-4 w-4 text-brand-500" />Identificações alternativas</p>
                <ul className="space-y-2">
                  {resp.result.identificacoes_alternativas.map((a) => {
                    const nome = a.split(' — ')[0].trim();
                    return (
                      <li key={a} className="flex items-start justify-between gap-2 text-sm">
                        <span className="text-ink-700">{a}</span>
                        <button className="shrink-0 text-xs font-semibold text-brand-700 hover:underline" onClick={() => setField('equipamento_ident', { value: nome, action: 'aplicar' })}>Usar</button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <p className="text-[11px] text-ink-400">Sugestões geradas por IA ({resp.usage.model}). Não substituem inspeção, medições nem a aprovação do responsável técnico. Cálculos de balanceamento não usam IA.</p>
          </div>

          <div className="space-y-3">
            <p className="text-sm text-ink-600">Confira cada informação. Campos já preenchidos no relatório ficam <b>mantidos</b>, a menos que você escolha substituir.</p>
            {fields.map((f) => <FieldCard key={f.key} f={f} onChange={(p) => setField(f.key, p)} />)}
          </div>

          <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-ink-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:col-span-2 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0">
            <Button size="lg" className="flex-1 sm:flex-none" loading={saving} icon={<CheckCircle2 className="h-5 w-5" />} onClick={confirm}>Confirmar e continuar</Button>
            <Button size="lg" variant="secondary" className="flex-1 sm:flex-none" icon={<RefreshCw className="h-5 w-5" />} onClick={() => { setResp(null); setPhase('captura'); }}>Analisar outra fotografia</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function FilePick({ children, onFiles, multiple, capture, disabled }: { children: React.ReactNode; onFiles: (f: FileList) => void; multiple?: boolean; capture?: boolean; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <label className={cx('cursor-pointer', disabled && 'pointer-events-none opacity-40')}>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple={multiple} capture={capture ? 'environment' : undefined} className="hidden"
        onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
      {children}
    </label>
  );
}

function Slot({ kind, shot, onFiles, onRemove, disabled }: { kind: PhotoKind; shot?: Shot; onFiles: (f: FileList) => void; onRemove: (id: string) => void; disabled?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-ink-200 bg-white">
      <div className="relative aspect-[4/3] bg-ink-50">
        {shot ? <img src={shot.url} alt={PHOTO_KIND_LABEL[kind]} className="h-full w-full object-cover" /> : (
          <div className="flex h-full flex-col items-center justify-center text-ink-300">
            <ScanLine className="h-9 w-9" strokeWidth={1.4} />
            <span className="mt-1 text-xs">{kind === 'placa' ? 'Placa legível, sem reflexo' : 'Componente inteiro no quadro'}</span>
          </div>
        )}
        {shot && !shot.path && <span className="absolute left-2 top-2 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">Não salva</span>}
      </div>
      <div className="flex items-center justify-between gap-1 px-3 py-2">
        <span className="text-sm font-semibold text-ink-800">{PHOTO_KIND_LABEL[kind]}</span>
        <div className="flex items-center">
          <FilePick capture disabled={disabled} onFiles={onFiles}><span className="flex rounded-md p-2 text-ink-600 hover:bg-ink-50" title="Câmera"><Camera className="h-5 w-5" /></span></FilePick>
          <FilePick disabled={disabled} onFiles={onFiles}><span className="flex rounded-md p-2 text-ink-600 hover:bg-ink-50" title={shot ? 'Substituir' : 'Galeria / arquivo'}>{shot ? <RefreshCw className="h-5 w-5" /> : <ImagePlus className="h-5 w-5" />}</span></FilePick>
          {shot && <button onClick={() => onRemove(shot.id)} className="rounded-md p-2 text-bad-700 hover:bg-bad-50" title="Remover"><Trash2 className="h-5 w-5" /></button>}
        </div>
      </div>
    </div>
  );
}

function InfoList({ icon, title, items }: { icon: React.ReactNode; title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="card p-4">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-800">{icon}{title}</p>
      <ul className="list-inside list-disc space-y-1 text-sm text-ink-600">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

function FieldCard({ f, onChange }: { f: ReviewField; onChange: (p: Partial<ReviewField>) => void }) {
  const hasCurrent = f.current.trim() !== '';
  const hasValue = f.value.trim() !== '';
  const options: { a: Action; label: string }[] = hasCurrent
    ? [{ a: 'manter', label: 'Manter atual' }, { a: 'aplicar', label: 'Substituir' }]
    : [{ a: 'aplicar', label: 'Usar' }, { a: 'descartar', label: 'Descartar' }];
  const edit = (value: string) => onChange({ value, ...(value.trim() && !hasCurrent ? { action: 'aplicar' as Action } : {}) });
  const currentLabel = f.kind === 'select' ? f.options?.find((o) => o.value === f.current)?.label ?? f.current : f.current;
  const dim = f.action !== 'aplicar';

  return (
    <div className={cx('rounded-xl border bg-white p-4 transition-colors', f.action === 'aplicar' ? 'border-brand-300' : 'border-ink-100')}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-ink-900">{f.label}</span>
          {f.critical && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">Entrada do cálculo</span>}
          {!f.suggested && <span className="text-[11px] text-ink-400">Não identificado</span>}
        </div>
        <div className="inline-flex rounded-lg bg-ink-100 p-0.5">
          {options.map((o) => (
            <button key={o.a} disabled={o.a === 'aplicar' && !hasValue}
              onClick={() => onChange({ action: o.a })}
              className={cx('h-8 rounded-md px-3 text-xs font-semibold transition-colors disabled:opacity-40', f.action === o.a ? (o.a === 'aplicar' ? 'bg-brand-500 text-white shadow-sm' : 'bg-white text-ink-800 shadow-sm') : 'text-ink-500')}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {hasCurrent && <p className="mb-2 text-xs text-ink-500">Atual no relatório: <b className="text-ink-700">{currentLabel}</b></p>}
      <div className={cx(dim && 'opacity-60')}>
        {f.kind === 'textarea' ? <TextArea rows={3} value={f.value} onChange={edit} placeholder="—" />
          : f.kind === 'select' ? <Select value={f.value} onChange={edit} placeholder="Sem sugestão" options={f.options ?? []} />
            : (
              <div className="relative">
                <input className={cx('input', f.kind === 'number' && 'num pr-14 text-right font-semibold')} inputMode={f.kind === 'number' ? 'decimal' : undefined}
                  value={f.value} placeholder="—" onChange={(e) => edit(f.kind === 'number' ? e.target.value.replace(/[^0-9.,]/g, '') : e.target.value)} />
                {f.unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-400">{f.unit}</span>}
              </div>
            )}
      </div>
      {f.note && <p className={cx('mt-1 text-xs', f.critical ? 'text-amber-700' : 'text-ink-500')}>{f.note}</p>}
    </div>
  );
}
