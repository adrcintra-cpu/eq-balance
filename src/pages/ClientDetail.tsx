import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import { api } from '../data';
import { Button, Card, Empty, PageHeader, Spinner, StatusBadge, useFeedback, useLoad } from '../components/ui';
import { ClientForm, EquipmentForm } from '../components/forms';
import { fmtDate } from '../lib/format';
import { useApp } from '../context';
import type { Equipment } from '../types';
import { ClientPortalCard } from '../portal/ClientPortalCard';

export default function ClientDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { isAdmin } = useApp();
  const { toast, confirm } = useFeedback();
  const [edit, setEdit] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [eqEdit, setEqEdit] = useState<Equipment | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const [client, equipments, reports, clients] = await Promise.all([
      api.getClient(id!), api.listEquipments(id), api.listReports({ clientId: id }), api.listClients(),
    ]);
    return { client, equipments, reports, clients };
  }, [id]);

  if (loading || !data) return <Spinner />;
  const c = data.client;
  if (!c) return <Empty icon={<FileText className="h-6 w-6" />} title="Cliente não encontrado" />;

  const del = async () => {
    if (!(await confirm({ title: 'Excluir cliente', text: `Excluir "${c.razao_social}" e seus equipamentos? Esta ação não pode ser desfeita.`, confirm: 'Excluir', danger: true }))) return;
    try {
      await api.deleteClient(c.id);
      toast('ok', 'Cliente excluído.');
      nav('/clientes');
    } catch (e) {
      toast('error', (e as Error).message);
    }
  };
  const delEq = async (e: Equipment) => {
    if (!(await confirm({ title: 'Excluir equipamento', text: `Excluir "${e.identificacao}"?`, confirm: 'Excluir', danger: true }))) return;
    try {
      await api.deleteEquipment(e.id);
      reload();
    } catch (err) {
      toast('error', (err as Error).message);
    }
  };

  const info: [string, string][] = [
    ['CNPJ', c.cnpj], ['Responsável', c.responsavel], ['Telefone', c.telefone], ['WhatsApp', c.whatsapp], ['E-mail', c.email], ['Endereço', c.endereco],
  ];

  return (
    <>
      <Link to="/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" /> Clientes</Link>
      <PageHeader title={c.nome_fantasia || c.razao_social} subtitle={c.razao_social}
        actions={<>
          <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>Editar</Button>
          {isAdmin && <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={del}>Excluir</Button>}
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => nav(`/relatorios/novo?cliente=${c.id}`)}>Novo relatório</Button>
        </>} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Dados cadastrais">
          <dl className="space-y-3 text-sm">
            {info.map(([k, v]) => (
              <div key={k}><dt className="text-xs text-ink-400">{k}</dt><dd className="text-ink-800">{v || '—'}</dd></div>
            ))}
            {c.observacoes && <div><dt className="text-xs text-ink-400">Observações</dt><dd className="whitespace-pre-line text-ink-800">{c.observacoes}</dd></div>}
          </dl>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <ClientPortalCard client={c} />
          <Card title={`Equipamentos (${data.equipments.length})`} action={<Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => { setEqEdit(null); setEqOpen(true); }}>Adicionar</Button>}>
            {data.equipments.length === 0 ? <Empty icon={<Wrench className="h-6 w-6" />} title="Nenhum equipamento" /> : (
              <ul className="-my-2 divide-y divide-ink-100">
                {data.equipments.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink-900">{e.identificacao}</p>
                      <p className="text-xs text-ink-500">{[e.grupo, e.tipo_rotor].filter(Boolean).join(' · ') || '—'} · {data.reports.filter((r) => r.equipment_id === e.id).length} relatórios</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => { setEqEdit(e); setEqOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                    {isAdmin && <Button size="sm" variant="ghost" onClick={() => delEq(e)}><Trash2 className="h-4 w-4" /></Button>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`Relatórios emitidos (${data.reports.length})`}>
            {data.reports.length === 0 ? <Empty icon={<FileText className="h-6 w-6" />} title="Nenhum relatório" /> : (
              <ul className="-my-2 divide-y divide-ink-100">
                {data.reports.map((r) => (
                  <li key={r.id}>
                    <Link to={`/relatorios/${r.id}`} className="flex items-center gap-3 py-3 hover:bg-ink-50/60">
                      <span className="num w-36 shrink-0 text-sm font-semibold">{r.numero}{r.revisao ? ` r${r.revisao}` : ''}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-700">{r.equipamento_ident}</span>
                      <span className="hidden text-xs text-ink-500 sm:block">{fmtDate(r.data)}</span>
                      <StatusBadge status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <ClientForm open={edit} onClose={() => setEdit(false)} initial={c} onSaved={reload} />
      <EquipmentForm open={eqOpen} onClose={() => setEqOpen(false)} initial={eqEdit} clients={data.clients} fixedClientId={c.id} onSaved={reload} />
    </>
  );
}
