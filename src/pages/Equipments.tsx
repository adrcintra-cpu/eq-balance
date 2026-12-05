import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react';
import { api } from '../data';
import { Button, Empty, PageHeader, Spinner, TextInput, useFeedback, useLoad } from '../components/ui';
import { EquipmentForm } from '../components/forms';
import { useApp } from '../context';
import type { Equipment } from '../types';

export default function Equipments() {
  const { isAdmin } = useApp();
  const { toast, confirm } = useFeedback();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Equipment | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const [eq, clients, reports] = await Promise.all([api.listEquipments(), api.listClients(), api.listReports()]);
    return { eq, clients, reports };
  }, []);
  const cName = (id: string) => data?.clients.find((c) => c.id === id)?.nome_fantasia || data?.clients.find((c) => c.id === id)?.razao_social || '—';
  const list = (data?.eq ?? []).filter((e) => [e.identificacao, e.grupo, e.tipo_rotor, cName(e.client_id)].some((v) => v.toLowerCase().includes(q.toLowerCase())));

  const del = async (e: Equipment) => {
    if (!(await confirm({ title: 'Excluir equipamento', text: `Excluir "${e.identificacao}"?`, confirm: 'Excluir', danger: true }))) return;
    try { await api.deleteEquipment(e.id); toast('ok', 'Equipamento excluído.'); reload(); } catch (err) { toast('error', (err as Error).message); }
  };

  return (
    <>
      <PageHeader title="Equipamentos" subtitle="Equipamentos cadastrados por cliente."
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => { setEdit(null); setOpen(true); }} disabled={!data?.clients.length}>Novo equipamento</Button>} />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <TextInput className="pl-9" placeholder="Buscar equipamento ou cliente" value={q} onChange={setQ} />
      </div>
      {loading || !data ? <Spinner /> : list.length === 0 ? (
        <div className="card"><Empty icon={<Wrench className="h-6 w-6" />} title="Nenhum equipamento" text={data.clients.length ? undefined : 'Cadastre um cliente primeiro.'} /></div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
              <tr><th className="px-4 py-3">Equipamento</th><th className="hidden px-4 py-3 md:table-cell">Grupo</th><th className="hidden px-4 py-3 md:table-cell">Tipo de rotor</th><th className="px-4 py-3">Cliente</th><th className="px-4 py-3 text-right">Rel.</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {list.map((e) => (
                <tr key={e.id} className="hover:bg-ink-50/50">
                  <td className="px-4 py-3 font-medium text-ink-900">{e.identificacao}</td>
                  <td className="hidden px-4 py-3 text-ink-600 md:table-cell">{e.grupo || '—'}</td>
                  <td className="hidden px-4 py-3 text-ink-600 md:table-cell">{e.tipo_rotor || '—'}</td>
                  <td className="px-4 py-3"><Link className="text-brand-700 hover:underline" to={`/clientes/${e.client_id}`}>{cName(e.client_id)}</Link></td>
                  <td className="num px-4 py-3 text-right">{data.reports.filter((r) => r.equipment_id === e.id).length}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    <Button size="sm" variant="ghost" onClick={() => { setEdit(e); setOpen(true); }} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                    {isAdmin && <Button size="sm" variant="ghost" onClick={() => del(e)} aria-label="Excluir"><Trash2 className="h-4 w-4" /></Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <EquipmentForm open={open} onClose={() => setOpen(false)} initial={edit} clients={data?.clients ?? []} onSaved={reload} />
    </>
  );
}
