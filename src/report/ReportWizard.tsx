import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, PenLine, RotateCcw, ScanLine, ArrowRight, Calculator, Camera, Check, ClipboardCheck, Cog, FileCheck2, Gauge, IdCard, Plus, Ruler, Save,
} from 'lucide-react';
import { api, ApprovedLockError } from '../data';
import { newReport, normalizeReport } from '../data/defaults';
import { useApp } from '../context';
import type { BalancingType, Client, Equipment, PlaneMeasure, Report, ReportStatus, RotorConfig } from '../types';
import { BALANCING_LABEL, ROTOR_LABEL, STATUS_LABEL } from '../types';
import { overallStatus, usesTwoPlanes } from '../lib/calc';
import { applyAutoTolerances, distributionFor, ruleDescription } from '../lib/tolerance';
import { fmtDate, fmtNum, toLocalInput } from '../lib/format';
import { Button, Card, Field, NumberInput, Select, Spinner, TextArea, TextInput, cx, useFeedback } from '../components/ui';
import { ClientForm, EquipmentForm } from '../components/forms';
import { PhotoManager } from './PhotoManager';
import { RotorSvg } from './RotorSvg';
import { PlaneSummary, ResultsChart, StatusPill } from './Results';
import { ROTOR_ORDER } from '../lib/rotor';

const STEPS = [
  { key: 'id', label: 'Identificação', icon: IdCard },
  { key: 'fotos', label: 'Fotos', icon: Camera },
  { key: 'tec', label: 'Dados técnicos', icon: Cog },
  { key: 'geo', label: 'Geometria', icon: Ruler },
  { key: 'calc', label: 'Calculadora', icon: Calculator },
  { key: 'res', label: 'Resultados', icon: Gauge },
  { key: 'fim', label: 'Conclusão', icon: ClipboardCheck },
];

const backupKey = (id: string) => `eqb.draft.${id}`;

export default function ReportWizard() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const fromVision = !!(loc.state as { fromVision?: boolean } | null)?.fromVision;
  const { settings, profile, isAdmin } = useApp();
  const { toast } = useFeedback();
  const [r, setR] = useState<Report | null>(null);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [persisted, setPersisted] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [cOpen, setCOpen] = useState(false);
  const [eOpen, setEOpen] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      const [cl, eq] = await Promise.all([api.listClients(), api.listEquipments()]);
      setClients(cl);
      setEquipments(eq);
      if (id) {
        const rep = await api.getReport(id);
        if (!rep) { toast('error', 'Relatório não encontrado.'); return nav('/relatorios'); }
        if (rep.status === 'aprovado') { toast('info', 'Relatório aprovado: crie uma revisão para alterar.'); return nav(`/relatorios/${id}`); }
        const bk = localStorage.getItem(backupKey(rep.id));
        if (bk) { setR(normalizeReport(JSON.parse(bk))); setDirty(true); if (!fromVision) toast('info', 'Alterações não salvas recuperadas deste aparelho.'); }
        else setR(rep);
        setPersisted(true);
      } else {
        const bk = localStorage.getItem(backupKey('new'));
        if (bk && !sp.get('cliente')) {
          setR(normalizeReport(JSON.parse(bk)));
          setDirty(true);
          if (!fromVision) toast('info', 'Rascunho não salvo recuperado deste aparelho.');
          return;
        }
        const fresh = newReport(settings, profile?.nome ?? '', profile?.id ?? null);
        const cid = sp.get('cliente');
        if (cid) fresh.client_id = cid;
        setR(fresh);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // recálculo automático das tolerâncias sempre que um parâmetro técnico muda
  useEffect(() => {
    if (!r || r.status === 'aprovado') return;
    const next = applyAutoTolerances(r, settings);
    const sig = (x: Report) => JSON.stringify([x.p1.tolerancia, x.p1.tolerancia_calc, x.p2.tolerancia, x.p2.tolerancia_calc, x.u_residual, x.tol_regra, x.tol_p1_pct, x.tol_homologada]);
    if (sig(next) !== sig(r)) setR(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r?.peso_kg, r?.rpm_trabalho, r?.grau_g, r?.raio_p1, r?.raio_p2, r?.tipo_balanceamento, r?.p1.tolerancia_manual, r?.p2.tolerancia_manual, r?.id, settings]);

  // cópia de segurança local a cada alteração (protege contra perda de sinal na fábrica)
  useEffect(() => {
    if (r && dirty) localStorage.setItem(backupKey(persisted ? r.id : 'new'), JSON.stringify(r));
  }, [r, dirty, persisted]);

  const upd = (patch: Partial<Report>) => { setR((p) => (p ? { ...p, ...patch } : p)); setDirty(true); };
  const updPlane = (k: 'p1' | 'p2', patch: Partial<PlaneMeasure>) => { setR((p) => (p ? { ...p, [k]: { ...p[k], ...patch } } : p)); setDirty(true); };

  async function persist(silent = false, override?: Partial<Report>): Promise<Report | null> {
    if (!r) return null;
    setSaving(true);
    try {
      const saved = await api.saveReport({ ...r, ...override });
      setR(saved);
      setPersisted(true);
      setDirty(false);
      localStorage.removeItem(backupKey(r.id));
      localStorage.removeItem(backupKey('new'));
      if (!silent) toast('ok', `Rascunho salvo — ${saved.numero}`);
      if (!id) window.history.replaceState(null, '', `/relatorios/${saved.id}/editar`);
      return saved;
    } catch (e) {
      toast('error', e instanceof ApprovedLockError ? e.message : `Não foi possível salvar: ${(e as Error).message}`);
      return null;
    } finally {
      setSaving(false);
    }
  }

  const go = async (n: number) => {
    if (dirty && (persisted || step === 0) && r?.client_id) await persist(true);
    setStep(n);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!r) return <Spinner />;
  const client = clients.find((c) => c.id === r.client_id);
  const clientEq = equipments.filter((e) => e.client_id === r.client_id);
  const twoPlanes = usesTwoPlanes(r.tipo_balanceamento);
  const canApprove = isAdmin;
  const progress = ((step + 1) / STEPS.length) * 100;

  const finish = async () => {
    if (!r.client_id) { setStep(0); return toast('error', 'Selecione o cliente antes de concluir.'); }
    const semJust = (['p1', 'p2'] as const).find((k) => r[k].tolerancia_manual && r[k].justificativa.trim().length < 10);
    if (semJust) { setStep(4); return toast('error', `Ajuste manual em ${semJust.toUpperCase()} sem justificativa.`); }
    if ((r.status === 'aprovado' || r.status === 'reprovado') && !canApprove) return toast('error', 'Somente administradores aprovam ou reprovam relatórios.');
    const saved = await persist(true, r.status === 'aprovado' && !r.data_aprovacao ? { data_aprovacao: new Date().toISOString() } : {});
    // aprovado → a tela do relatório publica automaticamente na área do cliente e avisa os contatos
    if (saved) { toast('ok', `Relatório ${saved.numero} salvo.`); nav(`/relatorios/${saved.id}`, { state: { publicar: saved.status === 'aprovado' } }); }
  };

  return (
    <div ref={topRef} className="scroll-mt-20">
      {/* Cabeçalho + progresso */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <button onClick={() => nav(-1)} className="mb-1 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Voltar</button>
          <h1 className="text-xl font-bold tracking-tight text-ink-900 sm:text-2xl">
            {id || persisted ? 'Editar relatório' : 'Novo relatório'}
            {r.numero && <span className="num ml-2 text-base font-semibold text-brand-600">{r.numero}{r.revisao ? ` rev.${r.revisao}` : ''}</span>}
          </h1>
        </div>
        <Button variant="secondary" icon={<Save className="h-4 w-4" />} loading={saving} disabled={!r.client_id} onClick={() => persist()}>
          Salvar rascunho
        </Button>
      </div>

      <div className="mb-6">
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${progress}%` }} /></div>
        <ol className="mt-3 flex gap-1 overflow-x-auto pb-1">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button onClick={() => go(i)} className={cx('flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors',
                i === step ? 'bg-ink-800 text-white' : i < step ? 'text-ink-700 hover:bg-ink-100' : 'text-ink-400 hover:bg-ink-100')}>
                <span className={cx('flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold', i === step ? 'bg-brand-500 text-white' : i < step ? 'bg-ink-200 text-ink-700' : 'bg-ink-100')}>
                  {i < step ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className={cx(i !== step && 'hidden md:inline')}>{s.label}</span>
              </button>
            </li>
          ))}
        </ol>
        {dirty && <p className="mt-2 text-xs text-ink-400">Alterações não salvas — cópia de segurança mantida neste aparelho.</p>}
      </div>

      {r.demonstrativo && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-2.5 text-sm text-brand-800">Relatório com <b>dados demonstrativos</b>.</p>}

      {/* Etapas */}
      {step === 0 && (
        <Card title="Identificação" action={
          <Button size="sm" variant="secondary" icon={<ScanLine className="h-4 w-4" />} onClick={async () => {
            if (persisted || r.client_id) {
              const saved = dirty || !persisted ? await persist(true) : r;
              if (saved) nav(`/relatorios/${saved.id}/ia`);
            } else nav('/relatorios/novo/ia', { state: { draft: r } });
          }}>Identificar com EQ Vision</Button>
        }>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Número do relatório" hint="Gerado automaticamente ao salvar">
              <input className="input num" disabled value={r.numero || 'Será gerado ao salvar'} />
            </Field>
            <Field label="Ordem de produção (OP)"><TextInput inputMode="numeric" value={r.op} onChange={(v) => upd({ op: v })} /></Field>
            <Field label="Cliente *">
              <div className="flex gap-2">
                <Select className="flex-1" value={r.client_id ?? ''} placeholder="Selecione o cliente"
                  options={clients.map((c) => ({ value: c.id, label: c.nome_fantasia || c.razao_social }))}
                  onChange={(v) => upd({ client_id: v || null, equipment_id: null })} />
                <Button variant="secondary" className="h-12 w-12 shrink-0 px-0" onClick={() => setCOpen(true)} aria-label="Novo cliente"><Plus className="h-5 w-5" /></Button>
              </div>
            </Field>
            <Field label="Data e horário"><input type="datetime-local" className="input" value={toLocalInput(r.data)} onChange={(e) => upd({ data: new Date(e.target.value).toISOString() })} /></Field>
            <Field label="Equipamento cadastrado" hint={!r.client_id ? 'Selecione o cliente primeiro' : 'Preenche identificação, grupo e tipo de rotor'}>
              <div className="flex gap-2">
                <Select className="flex-1" value={r.equipment_id ?? ''} disabled={!r.client_id} placeholder="Selecione o equipamento"
                  options={clientEq.map((e) => ({ value: e.id, label: e.identificacao }))}
                  onChange={(v) => {
                    const e = clientEq.find((x) => x.id === v);
                    upd({ equipment_id: v || null, ...(e ? { equipamento_ident: e.identificacao, grupo: e.grupo, tipo_rotor: e.tipo_rotor } : {}) });
                  }} />
                <Button variant="secondary" className="h-12 w-12 shrink-0 px-0" disabled={!r.client_id} onClick={() => setEOpen(true)} aria-label="Novo equipamento"><Plus className="h-5 w-5" /></Button>
              </div>
            </Field>
            <Field label="Operador responsável"><TextInput value={r.operador} onChange={(v) => upd({ operador: v })} /></Field>
            <Field label="Identificação do equipamento"><TextInput value={r.equipamento_ident} onChange={(v) => upd({ equipamento_ident: v })} /></Field>
            <Field label="Grupo do equipamento"><TextInput value={r.grupo} onChange={(v) => upd({ grupo: v })} placeholder="Exaustor" /></Field>
            <Field label="Tipo de rotor"><TextInput value={r.tipo_rotor} onChange={(v) => upd({ tipo_rotor: v })} placeholder="Rotor / Eixo e Polia" /></Field>
            <Field label="Fabricante"><TextInput value={r.fabricante} onChange={(v) => upd({ fabricante: v })} /></Field>
            <Field label="Modelo"><TextInput value={r.modelo} onChange={(v) => upd({ modelo: v })} /></Field>
            <Field label="Número de série"><TextInput value={r.numero_serie} onChange={(v) => upd({ numero_serie: v })} /></Field>
            <Field label="Descrição técnica do componente" className="md:col-span-2"><TextArea rows={3} value={r.descricao_componente} onChange={(v) => upd({ descricao_componente: v })} /></Field>
            <Field label="Descrição do serviço" className="md:col-span-2"><TextArea rows={3} value={r.descricao_servico} onChange={(v) => upd({ descricao_servico: v })} /></Field>
            {r.identificacao_ia && (
              <p className="flex items-start gap-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-600 md:col-span-2">
                <ScanLine className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                Identificação assistida pelo EQ Vision em {fmtDate(r.identificacao_ia.analisado_em, true)} ({r.identificacao_ia.confianca === 'alta' ? 'confiança alta' : r.identificacao_ia.confianca === 'media' ? 'confiança média' : 'confiança baixa'}), conferida por {r.identificacao_ia.confirmado_por ?? 'operador'}.
              </p>
            )}
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card title="Registro fotográfico">
          <PhotoManager reportId={r.id} photos={r.photos} onChange={(photos) => upd({ photos })} />
        </Card>
      )}

      {step === 2 && (
        <Card title="Dados técnicos">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Rotação de trabalho"><NumberInput unit="RPM" min={0} value={r.rpm_trabalho} onChange={(v) => upd({ rpm_trabalho: v })} /></Field>
            <Field label="Rotação de ensaio"><NumberInput unit="RPM" min={0} value={r.rpm_ensaio} onChange={(v) => upd({ rpm_ensaio: v })} /></Field>
            <Field label="Peso do rotor"><NumberInput unit="kg" min={0} value={r.peso_kg} onChange={(v) => upd({ peso_kg: v })} /></Field>
            <Field label="Potência"><NumberInput unit="CV" min={0} value={r.potencia_cv} onChange={(v) => upd({ potencia_cv: v })} /></Field>
            <Field label="Grau de qualidade (G)">
              <Select value={r.grau_g != null ? String(r.grau_g) : ''} placeholder="Selecione"
                options={settings.graus_qualidade.map((g) => ({ value: String(g), label: `G ${fmtNum(g, 2)}` }))}
                onChange={(v) => upd({ grau_g: v ? Number(v) : null })} />
            </Field>
            <Field label="Tipo de balanceamento">
              <Select value={r.tipo_balanceamento} onChange={(v) => upd({ tipo_balanceamento: v as BalancingType })}
                options={(Object.keys(BALANCING_LABEL) as BalancingType[]).map((k) => ({ value: k, label: BALANCING_LABEL[k] }))} />
            </Field>
            <Field label="Raio de correção P1"><NumberInput unit="mm" min={0} value={r.raio_p1} onChange={(v) => upd({ raio_p1: v })} /></Field>
            <Field label="Raio de correção P2"><NumberInput unit="mm" min={0} value={r.raio_p2} onChange={(v) => upd({ raio_p2: v })} disabled={!twoPlanes} /></Field>
            <div className="hidden lg:block" />
            <Field label="Distância A"><NumberInput unit="mm" min={0} value={r.dist_a} onChange={(v) => upd({ dist_a: v })} /></Field>
            <Field label="Distância B"><NumberInput unit="mm" min={0} value={r.dist_b} onChange={(v) => upd({ dist_b: v })} /></Field>
            <Field label="Distância C"><NumberInput unit="mm" min={0} value={r.dist_c} onChange={(v) => upd({ dist_c: v })} /></Field>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card title="Geometria do rotor">
          <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {(Object.keys(ROTOR_LABEL) as RotorConfig[]).map((k) => (
              <button key={k} onClick={() => upd({ geometria: k })}
                className={cx('rounded-xl border p-3 text-left transition-colors', r.geometria === k ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/20' : 'border-ink-200 hover:border-ink-300')}>
                <MiniRotor config={k} />
                <p className="mt-2 text-sm font-semibold text-ink-900">{ROTOR_LABEL[k]}</p>
                <p className="num text-[11px] text-ink-500">{ROTOR_ORDER[k].join(' · ')}</p>
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-ink-100 p-2">
            <RotorSvg config={r.geometria} a={r.dist_a} b={r.dist_b} c={r.dist_c} r1={r.raio_p1} r2={twoPlanes ? r.raio_p2 : null} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Distância A"><NumberInput unit="mm" min={0} value={r.dist_a} onChange={(v) => upd({ dist_a: v })} /></Field>
            <Field label="Distância B"><NumberInput unit="mm" min={0} value={r.dist_b} onChange={(v) => upd({ dist_b: v })} /></Field>
            <Field label="Distância C"><NumberInput unit="mm" min={0} value={r.dist_c} onChange={(v) => upd({ dist_c: v })} /></Field>
          </div>
          <p className="mt-3 text-xs text-ink-500">A, B e C são as distâncias entre elementos consecutivos, da esquerda para a direita (M = mancal, P = plano de correção). Quando as cotas não cabem proporcionalmente, o desenho é identificado como <b>sem escala</b>.</p>
        </Card>
      )}

      {step === 4 && <CalcStep r={r} setPlane={updPlane} twoPlanes={twoPlanes} />}

      {step === 5 && (
        <div className="space-y-6">
          <Card title="Resultados do balanceamento">
            <MeasureTable r={r} upd={updPlane} twoPlanes={twoPlanes} />
          </Card>
          <div className={cx('grid gap-4', twoPlanes && 'md:grid-cols-2')}>
            <PlaneSummary name="P1 Esquerdo" m={r.p1} />
            {twoPlanes && <PlaneSummary name="P2 Direito" m={r.p2} />}
          </div>
          <Card title="Comparativo"><ResultsChart p1={r.p1} p2={r.p2} twoPlanes={twoPlanes} /></Card>
          <p className="flex items-start gap-2 text-xs text-ink-500"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />A classificação automática compara o residual com a tolerância registrada e não substitui a aprovação do responsável técnico.</p>
        </div>
      )}

      {step === 6 && (
        <Card title="Conferência e conclusão">
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-ink-50 p-4">
            <span className="text-sm text-ink-600">Situação automática:</span>
            <StatusPill s={overallStatus(r.p1, r.p2, twoPlanes)} />
            <span className="text-sm text-ink-400">· {client?.nome_fantasia || client?.razao_social || 'sem cliente'} · {r.equipamento_ident || 'sem equipamento'} · {r.photos.length} foto(s)</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Observações técnicas" className="md:col-span-2"><TextArea value={r.observacoes} onChange={(v) => upd({ observacoes: v })} /></Field>
            <Field label="Recomendações" className="md:col-span-2"><TextArea rows={3} value={r.recomendacoes} onChange={(v) => upd({ recomendacoes: v })} /></Field>
            <Field label="Norma técnica adotada"><TextInput value={r.norma} onChange={(v) => upd({ norma: v })} /></Field>
            <Field label="Status" hint={!canApprove ? 'Aprovação e reprovação são feitas pelo administrador' : undefined}>
              <Select value={r.status} onChange={(v) => upd({ status: v as ReportStatus, data_aprovacao: v === 'aprovado' ? r.data_aprovacao ?? new Date().toISOString() : r.data_aprovacao })}
                options={(Object.keys(STATUS_LABEL) as ReportStatus[]).filter((s) => canApprove || s === 'rascunho' || s === 'aguardando').map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
            </Field>
            <Field label="Responsável pela execução"><TextInput value={r.resp_execucao} onChange={(v) => upd({ resp_execucao: v })} /></Field>
            <Field label="Responsável pela conferência"><TextInput value={r.resp_conferencia} onChange={(v) => upd({ resp_conferencia: v })} /></Field>
            <Field label="Data de aprovação"><input type="date" className="input" value={r.data_aprovacao?.slice(0, 10) ?? ''} onChange={(e) => upd({ data_aprovacao: e.target.value ? new Date(e.target.value + 'T12:00').toISOString() : null })} /></Field>
          </div>
          {r.status === 'aprovado' && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Ao salvar como <b>Aprovado</b>, o relatório fica bloqueado. Alterações futuras geram uma nova revisão.</p>}
        </Card>
      )}

      {/* Navegação */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex gap-3 border-t border-ink-100 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button size="lg" variant="secondary" className="flex-1 sm:flex-none" disabled={step === 0} icon={<ArrowLeft className="h-5 w-5" />} onClick={() => go(step - 1)}>Anterior</Button>
        <div className="hidden flex-1 sm:block" />
        {step < STEPS.length - 1 ? (
          <Button size="lg" className="flex-[2] sm:flex-none" onClick={() => {
            if (step === 0 && !r.client_id) return toast('error', 'Selecione o cliente para continuar.');
            go(step + 1);
          }}>Próximo <ArrowRight className="h-5 w-5" /></Button>
        ) : (
          <Button size="lg" className="flex-[2] sm:flex-none" loading={saving} icon={<FileCheck2 className="h-5 w-5" />} onClick={finish}>Salvar e gerar relatório</Button>
        )}
      </div>

      <ClientForm open={cOpen} onClose={() => setCOpen(false)} onSaved={(c) => { setClients((l) => [...l, c]); upd({ client_id: c.id, equipment_id: null }); }} />
      <EquipmentForm open={eOpen} onClose={() => setEOpen(false)} clients={clients} fixedClientId={r.client_id ?? undefined}
        onSaved={(e) => { setEquipments((l) => [...l, e]); upd({ equipment_id: e.id, equipamento_ident: e.identificacao, grupo: e.grupo, tipo_rotor: e.tipo_rotor }); }} />
    </div>
  );
}

function MiniRotor({ config }: { config: RotorConfig }) {
  const order = ROTOR_ORDER[config];
  return (
    <svg viewBox="0 0 120 40" className="h-10 w-full">
      <line x1="6" y1="18" x2="114" y2="18" stroke="#2a3543" strokeWidth="3" />
      {order.map((k, i) => {
        const x = 18 + i * 28;
        return k.startsWith('M')
          ? <polygon key={i} points={`${x},21 ${x - 6},33 ${x + 6},33`} fill="#fff" stroke="#2a3543" strokeWidth="1.5" />
          : <rect key={i} x={x - 4} y={k === 'P2' ? 4 : 7} width="8" height={k === 'P2' ? 28 : 22} rx="1.5" fill="#fde8d6" stroke="#ee8131" strokeWidth="1.5" />;
      })}
    </svg>
  );
}


function CalcStep({ r, setPlane, twoPlanes }: { r: Report; setPlane: (k: 'p1' | 'p2', p: Partial<PlaneMeasure>) => void; twoPlanes: boolean }) {
  const { settings } = useApp();
  const d = distributionFor(r, settings);
  const piTxt = settings.pi_modo === 'exato' ? 'π' : '3,14';
  const pct = (f: number | null) => (f == null ? '—' : `${fmtNum(f * 100, 1)}%`);

  return (
    <div className="space-y-6">
      <Card title="Tolerância admissível">
        {d.errors.length > 0 && (
          <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p className="font-semibold">Faltam dados para o cálculo automático:</p>
            <ul className="mt-1 list-inside list-disc">{d.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}

        <div className="rounded-xl bg-ink-800 p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-300">Desbalanceamento residual total admissível</p>
          <p className="mt-1 flex items-baseline gap-2"><span className="num text-4xl font-semibold text-brand-400">{fmtNum(d.U, 2, 2)}</span><span className="text-ink-300">g·mm</span></p>
          <p className="mt-1 text-xs text-ink-300">U = G × M ÷ ω · G {fmtNum(r.grau_g)} · {fmtNum(d.massG, 0)} g · ω {fmtNum(d.omega, 4)} rad/s</p>
        </div>

        <div className={cx('mt-4 grid gap-4', twoPlanes && 'md:grid-cols-2')}>
          <PlaneTolerance name="P1 Esquerdo" k="p1" m={r.p1} radius={r.raio_p1} share={pct(d.f1)} setPlane={setPlane} />
          {twoPlanes && <PlaneTolerance name="P2 Direito" k="p2" m={r.p2} radius={r.raio_p2} share={pct(d.f2)} setPlane={setPlane} />}
        </div>

        <div className={cx('mt-4 flex flex-wrap items-start gap-2 rounded-lg px-4 py-3 text-sm', d.hypothesis ? 'bg-amber-50 text-amber-900' : 'bg-ink-50 text-ink-600')}>
          {d.hypothesis && <span className="rounded bg-amber-200/70 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">Hipótese de teste</span>}
          <span>{ruleDescription({ tipo_balanceamento: r.tipo_balanceamento, tol_regra: settings.regra_tolerancia, tol_p1_pct: settings.tol_p1_pct, tol_homologada: settings.regra_homologada })}</span>
        </div>

        <details className="group mt-4 text-sm text-ink-600">
          <summary className="cursor-pointer select-none font-medium text-ink-700 hover:text-brand-700">Memória de cálculo</summary>
          <div className="mt-3 space-y-2">
            <div className="num overflow-x-auto rounded-lg bg-ink-50 px-4 py-3 text-[13px] leading-relaxed text-ink-800">
              ω = RPM × 2 × {piTxt} ÷ 60 = {fmtNum(r.rpm_trabalho, 0)} × 2 × {piTxt} ÷ 60 = {fmtNum(d.omega, 4)} rad/s<br />
              U = G × M ÷ ω = {fmtNum(r.grau_g)} × {fmtNum(d.massG, 0)} ÷ {fmtNum(d.omega, 4)} = {fmtNum(d.U, 3)} g·mm<br />
              T(P1) = {pct(d.f1)} × U ÷ R1 = {fmtNum(d.t1, 4)} g{twoPlanes && <><br />T(P2) = {pct(d.f2)} × U ÷ R2 = {fmtNum(d.t2, 4)} g</>}
            </div>
            <p className="text-xs text-ink-500">Reproduz a planilha "Calculo Tolerancia Balanceamento.xls" (π = 3,14{settings.pi_modo === 'exato' ? '; configurado para π exato' : ''}). Precisão interna completa; exibição arredondada. Recalculado automaticamente a cada alteração dos dados técnicos. Regra definitiva sujeita à homologação da Equilíbrio Preditiva.</p>
          </div>
        </details>
      </Card>
    </div>
  );
}

function PlaneTolerance({ name, k, m, radius, share, setPlane }: {
  name: string; k: 'p1' | 'p2'; m: PlaneMeasure; radius: number | null; share: string; setPlane: (k: 'p1' | 'p2', p: Partial<PlaneMeasure>) => void;
}) {
  const { isAdmin, profile } = useApp();
  const { toast } = useFeedback();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState<number | null>(m.tolerancia);
  const [why, setWhy] = useState(m.justificativa);

  const apply = () => {
    if (!(val != null && val > 0)) return toast('error', 'Informe uma tolerância maior que zero.');
    if (why.trim().length < 10) return toast('error', 'Descreva a justificativa técnica (mínimo 10 caracteres).');
    setPlane(k, { tolerancia: val, tolerancia_manual: true, justificativa: why.trim(), ajustado_por: profile?.nome ?? null, ajustado_em: new Date().toISOString() });
    setEditing(false);
  };
  const reset = () => setPlane(k, { tolerancia: m.tolerancia_calc, tolerancia_manual: false, justificativa: '', ajustado_por: null, ajustado_em: null });

  return (
    <div className={cx('rounded-xl border-2 p-4', m.tolerancia_manual ? 'border-amber-300 bg-amber-50/40' : 'border-brand-200 bg-brand-50/40')}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-ink-900">{name}</span>
        <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', m.tolerancia_manual ? 'bg-amber-200/70 text-amber-900' : 'bg-brand-100 text-brand-800')}>
          {m.tolerancia_manual ? 'Ajuste manual' : 'Automático'}
        </span>
      </div>
      <p className="mt-2 flex items-baseline gap-1">
        <span className={cx('num text-5xl font-semibold', m.tolerancia_manual ? 'text-amber-700' : 'text-brand-600')}>{fmtNum(m.tolerancia, 3, 3)}</span>
        <span className="text-lg text-ink-400">g</span>
      </p>
      <p className="mt-1 text-xs text-ink-500">{share} de U · raio {fmtNum(radius)} mm{m.tolerancia_manual && <> · calculado: <b className="num">{fmtNum(m.tolerancia_calc, 3)} g</b></>}</p>

      {m.tolerancia_manual && !editing && (
        <p className="mt-2 rounded-md bg-white/70 px-3 py-2 text-xs text-ink-700"><b>Justificativa:</b> {m.justificativa}<br /><span className="text-ink-400">{m.ajustado_por} · {fmtDate(m.ajustado_em, true)}</span></p>
      )}

      {editing ? (
        <div className="mt-3 space-y-2">
          <NumberInput unit="g" min={0} value={val} onChange={setVal} />
          <TextArea rows={2} value={why} onChange={setWhy} placeholder="Justificativa técnica do ajuste (obrigatória)" />
          <div className="flex gap-2">
            <Button size="sm" onClick={apply}>Aplicar ajuste</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
          </div>
        </div>
      ) : isAdmin ? (
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" icon={<PenLine className="h-4 w-4" />} onClick={() => { setVal(m.tolerancia ?? m.tolerancia_calc); setWhy(m.justificativa); setEditing(true); }}>
            {m.tolerancia_manual ? 'Editar ajuste' : 'Ajuste manual'}
          </Button>
          {m.tolerancia_manual && <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={reset}>Voltar ao automático</Button>}
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-ink-400">Ajuste manual excepcional: somente o responsável técnico (administrador).</p>
      )}
    </div>
  );
}

function MeasureTable({ r, upd, twoPlanes }: { r: Report; upd: (k: 'p1' | 'p2', p: Partial<PlaneMeasure>) => void; twoPlanes: boolean }) {
  const rows: { key: 'inicial' | 'ang_inicial' | 'final' | 'ang_final'; label: string; unit: string; max?: number }[] = [
    { key: 'inicial', label: 'Desbalanceamento inicial', unit: 'g' },
    { key: 'ang_inicial', label: 'Ângulo inicial', unit: '°', max: 359.999 },
    { key: 'final', label: 'Desbalanceamento final', unit: 'g' },
    { key: 'ang_final', label: 'Ângulo final', unit: '°', max: 359.999 },
  ];
  const tolCell = (m: PlaneMeasure) => (
    <div className="flex h-12 items-center justify-end gap-2 rounded-lg bg-ink-50 px-3">
      <span className={cx('rounded px-1.5 py-0.5 text-[10px] font-bold uppercase', m.tolerancia_manual ? 'bg-amber-200/70 text-amber-900' : 'bg-brand-100 text-brand-800')}>{m.tolerancia_manual ? 'manual' : 'auto'}</span>
      <span className="num text-[17px] font-semibold text-ink-900">{fmtNum(m.tolerancia, 3, 3)}</span><span className="text-sm text-ink-400">g</span>
    </div>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px]">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-ink-500">
            <th className="pb-3 pr-3 font-semibold">Medição</th>
            <th className="pb-3 pr-3 font-semibold">P1 Esquerdo</th>
            {twoPlanes && <th className="pb-3 font-semibold">P2 Direito</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="py-2 pr-3 text-sm font-medium text-ink-700">{row.label}</td>
              <td className="w-[38%] py-2 pr-3"><NumberInput unit={row.unit} min={0} max={row.max} value={r.p1[row.key] as number | null} onChange={(v) => upd('p1', { [row.key]: v })} /></td>
              {twoPlanes && <td className="w-[38%] py-2"><NumberInput unit={row.unit} min={0} max={row.max} value={r.p2[row.key] as number | null} onChange={(v) => upd('p2', { [row.key]: v })} /></td>}
            </tr>
          ))}
          <tr>
            <td className="py-2 pr-3 text-sm font-medium text-ink-700">Tolerância<span className="block text-[11px] font-normal text-ink-400">da etapa Calculadora</span></td>
            <td className="py-2 pr-3">{tolCell(r.p1)}</td>
            {twoPlanes && <td className="py-2">{tolCell(r.p2)}</td>}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
