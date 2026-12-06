import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Copy, GitBranch, Loader2, Lock, Pencil, Trash2 } from 'lucide-react';
import { api } from '../data';
import { useApp } from '../context';
import type { Photo } from '../types';
import { BALANCING_LABEL, ROTOR_LABEL } from '../types';
import { Button, Card, PageHeader, Spinner, StatusBadge, useFeedback, useLoad } from '../components/ui';
import { fmtDate, fmtNum } from '../lib/format';
import { angularVelocity, overallStatus, usesTwoPlanes } from '../lib/calc';
import { ruleDescription } from '../lib/tolerance';
import { RotorSvg } from '../report/RotorSvg';
import { PlaneSummary, ResultsChart, StatusPill } from '../report/Results';
import { ShareButtons } from '../pdf/ShareButtons';
import { PublicationPanel } from '../portal/PublicationPanel';

function Img({ p }: { p: Photo }) {
  const [u, setU] = useState('');
  useEffect(() => { api.photoUrl(p).then(setU); }, [p]);
  return u ? <img src={u} alt={p.legenda} className="h-full w-full object-contain" /> : <Loader2 className="m-auto h-5 w-5 animate-spin text-ink-300" />;
}

export default function ReportView() {
  const { id } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const { settings, isAdmin } = useApp();
  const { toast, confirm } = useFeedback();
  const { data, loading } = useLoad(async () => {
    const r = await api.getReport(id!);
    const [client, revisions] = await Promise.all([r?.client_id ? api.getClient(r.client_id) : null, r ? api.listRevisions(r.id) : []]);
    return { r, client, revisions };
  }, [id]);

  if (loading || !data) return <Spinner />;
  const { r, client, revisions } = data;
  if (!r) return <p className="text-ink-500">Relatório não encontrado.</p>;
  const two = usesTwoPlanes(r.tipo_balanceamento);
  const locked = r.status === 'aprovado';
  const omega = angularVelocity(r.rpm_trabalho, settings.pi_modo);

  const revise = async () => {
    if (!(await confirm({ title: 'Criar nova revisão', text: `O relatório ${r.numero} aprovado será preservado. Uma cópia editável (rev. ${r.revisao + 1}) será criada como rascunho.`, confirm: 'Criar revisão' }))) return;
    try {
      const nr = await api.createRevision(r.id);
      toast('ok', `Revisão ${nr.revisao} criada.`);
      nav(`/relatorios/${nr.id}/editar`);
    } catch (e) { toast('error', (e as Error).message); }
  };
  const duplicate = async () => {
    const nr = await api.duplicateReport(r.id);
    toast('ok', `Duplicado como ${nr.numero}.`);
    nav(`/relatorios/${nr.id}/editar`);
  };
  const del = async () => {
    if (!(await confirm({ title: 'Excluir relatório', text: 'Esta ação não pode ser desfeita.', confirm: 'Excluir', danger: true }))) return;
    try { await api.deleteReport(r.id); toast('ok', 'Relatório excluído.'); nav('/relatorios'); } catch (e) { toast('error', (e as Error).message); }
  };

  const spec: [string, string][] = [
    ['Rotação de trabalho', `${fmtNum(r.rpm_trabalho, 0)} RPM`], ['Rotação de ensaio', `${fmtNum(r.rpm_ensaio, 0)} RPM`],
    ['Peso do rotor', `${fmtNum(r.peso_kg)} kg`], ['Potência', `${fmtNum(r.potencia_cv)} CV`],
    ['Grau de qualidade', `G ${fmtNum(r.grau_g)}`], ['Tipo', BALANCING_LABEL[r.tipo_balanceamento]],
    ['Raio P1', `${fmtNum(r.raio_p1)} mm`], ['Raio P2', two ? `${fmtNum(r.raio_p2)} mm` : '—'],
    ['ω', `${fmtNum(omega, 4)} rad/s`], ['U admissível', `${fmtNum(r.u_residual, 2)} g·mm`],
    ['Tolerância P1', `${fmtNum(r.p1.tolerancia, 3)} g${r.p1.tolerancia_manual ? ' (manual)' : ''}`], ['Tolerância P2', two ? `${fmtNum(r.p2.tolerancia, 3)} g${r.p2.tolerancia_manual ? ' (manual)' : ''}` : '—'],
  ];

  return (
    <>
      <Link to="/relatorios" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" /> Relatórios</Link>
      <PageHeader
        title={`${r.numero || 'Rascunho'}${r.revisao ? ` · rev. ${r.revisao}` : ''}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={r.status} />{r.demonstrativo && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-brand-700">Dados demonstrativos</span>}<span>{client?.razao_social} · {r.equipamento_ident} · {fmtDate(r.data, true)}</span></span>}
        actions={<>
          {locked
            ? <Button variant="secondary" icon={<GitBranch className="h-4 w-4" />} onClick={revise}>Nova revisão</Button>
            : <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => nav(`/relatorios/${r.id}/editar`)}>Editar</Button>}
          {isAdmin && (r.status === 'aguardando' || r.status === 'rascunho') && <Button icon={<BadgeCheck className="h-4 w-4" />} onClick={() => nav(`/aprovacoes?r=${r.id}`)}>Aprovar</Button>}
          <Button variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={duplicate}>Duplicar</Button>
          {isAdmin && r.status === 'rascunho' && <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={del}>Excluir</Button>}
        </>}
      />

      <Card className="mb-6" title="Relatório PDF">
        <ShareButtons report={r} phone={client?.whatsapp} />
        {locked && <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-500"><Lock className="h-3.5 w-3.5" />Relatório aprovado: dados originais preservados. Alterações geram nova revisão.</p>}
        <PublicationPanel report={r} auto={!!(location.state as { publicar?: boolean } | null)?.publicar} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {r.photos.length > 0 && (
            <Card title="Registro fotográfico">
              <div className="grid gap-3 sm:grid-cols-2">
                {r.photos.map((p, i) => (
                  <figure key={p.id} className={i === 0 || p.principal ? 'sm:col-span-2' : ''}>
                    <div className="flex aspect-[16/10] items-center rounded-lg bg-ink-50"><Img p={p} /></div>
                    <figcaption className="mt-1 text-xs text-ink-500">Foto {i + 1}{p.principal ? ' (principal)' : ''}{p.legenda ? ` — ${p.legenda}` : ''}</figcaption>
                  </figure>
                ))}
              </div>
            </Card>
          )}
          <Card title={`Geometria — ${ROTOR_LABEL[r.geometria]}`}>
            <RotorSvg config={r.geometria} a={r.dist_a} b={r.dist_b} c={r.dist_c} r1={r.raio_p1} r2={two ? r.raio_p2 : null} />
          </Card>
          <Card title="Resultados" action={<StatusPill s={overallStatus(r.p1, r.p2, two)} />}>
            <div className={two ? 'mb-5 grid gap-4 md:grid-cols-2' : 'mb-5'}>
              <PlaneSummary name="P1 Esquerdo" m={r.p1} />
              {two && <PlaneSummary name="P2 Direito" m={r.p2} />}
            </div>
            <ResultsChart p1={r.p1} p2={r.p2} twoPlanes={two} />
            <div className={`mt-4 rounded-lg px-4 py-3 text-sm ${two && r.tol_regra !== 'manual' && !r.tol_homologada ? 'bg-amber-50 text-amber-900' : 'bg-ink-50 text-ink-600'}`}>
              <b>Distribuição da tolerância:</b> {ruleDescription(r)}
              {(['p1', 'p2'] as const).filter((k) => r[k].tolerancia_manual).map((k) => (
                <p key={k} className="mt-1.5"><b>Ajuste manual {k.toUpperCase()}:</b> {fmtNum(r[k].tolerancia, 3)} g (calculado {fmtNum(r[k].tolerancia_calc, 3)} g) — {r[k].justificativa} <span className="text-ink-400">· {r[k].ajustado_por}, {fmtDate(r[k].ajustado_em, true)}</span></p>
              ))}
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {(r.fabricante || r.modelo || r.numero_serie || r.descricao_componente) && (
            <Card title="Componente">
              <dl className="space-y-3 text-sm">
                {([['Fabricante', r.fabricante], ['Modelo', r.modelo], ['Número de série', r.numero_serie], ['Descrição', r.descricao_componente]] as const).filter(([, v]) => v).map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-ink-400">{k}</dt><dd className="text-ink-800">{v}</dd></div>
                ))}
              </dl>
              {r.identificacao_ia && <p className="mt-3 text-xs text-ink-500">Identificação assistida pelo EQ Vision ({r.identificacao_ia.modelo}), conferida por {r.identificacao_ia.confirmado_por ?? 'operador'} em {fmtDate(r.identificacao_ia.analisado_em, true)}.</p>}
            </Card>
          )}
          <Card title="Especificações">
            <dl className="grid grid-cols-2 gap-3">
              {spec.map(([k, v]) => (<div key={k}><dt className="text-xs text-ink-400">{k}</dt><dd className="num text-sm font-semibold text-ink-900">{v}</dd></div>))}
            </dl>
          </Card>
          <Card title="Conclusão">
            <dl className="space-y-3 text-sm">
              <div><dt className="text-xs text-ink-400">Observações</dt><dd className="whitespace-pre-line">{r.observacoes || '—'}</dd></div>
              <div><dt className="text-xs text-ink-400">Recomendações</dt><dd className="whitespace-pre-line">{r.recomendacoes || '—'}</dd></div>
              <div><dt className="text-xs text-ink-400">Norma</dt><dd>{r.norma || '—'}</dd></div>
              <div><dt className="text-xs text-ink-400">Execução / conferência</dt><dd>{r.resp_execucao || '—'} / {r.resp_conferencia || '—'}</dd></div>
              <div><dt className="text-xs text-ink-400">Aprovação</dt><dd>{fmtDate(r.data_aprovacao)}</dd></div>
            </dl>
          </Card>
          {revisions.length > 0 && (
            <Card title="Revisões">
              <ul className="space-y-2 text-sm">
                {revisions.map((v) => (
                  <li key={v.id}><Link className="flex justify-between hover:text-brand-600" to={`/relatorios/${v.id}`}><span className="num">rev. {v.revisao}</span><span className="text-ink-500">{fmtDate(v.created_at)}</span></Link></li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
