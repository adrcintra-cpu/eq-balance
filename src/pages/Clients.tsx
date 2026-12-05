import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ChevronRight, FileUp, Mail, Phone, Plus, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../data';
import { Button, Empty, PageHeader, Spinner, TextInput, useLoad } from '../components/ui';
import { ClientForm } from '../components/forms';

export default function Clients() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const { data, loading, reload } = useLoad(async () => {
    const [clients, eq, reports] = await Promise.all([api.listClients(), api.listEquipments(), api.listReports()]);
    return { clients, eq, reports };
  }, []);

  const list = (data?.clients ?? []).filter((c) =>
    [c.razao_social, c.nome_fantasia, c.cnpj, c.responsavel].some((v) => v?.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <>
      <PageHeader title="Clientes" subtitle="Cadastro de clientes com histórico de equipamentos e relatórios."
        actions={<>
          <Button variant="secondary" icon={<FileUp className="h-4 w-4" />} onClick={() => nav('/clientes/importar')}>Importar em massa</Button>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Novo cliente</Button>
        </>} />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <TextInput className="pl-9" placeholder="Buscar por nome, CNPJ ou responsável" value={q} onChange={setQ} />
      </div>
      {loading || !data ? <Spinner /> : list.length === 0 ? (
        <div className="card"><Empty icon={<Building2 className="h-6 w-6" />} title="Nenhum cliente" action={<div className="flex gap-2"><Button onClick={() => setOpen(true)}>Cadastrar cliente</Button><Button variant="secondary" onClick={() => nav('/clientes/importar')}>Importar planilha ou documentos</Button></div>} /></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <Link key={c.id} to={`/clientes/${c.id}`} className="card group flex flex-col p-5 hover:border-brand-200">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink-900">{c.nome_fantasia || c.razao_social}</p>
                  <p className="truncate text-xs text-ink-500">{c.razao_social}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-ink-300 group-hover:text-brand-500" />
              </div>
              <div className="mt-3 space-y-1 text-sm text-ink-500">
                {c.telefone && <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" />{c.telefone}</p>}
                {c.email && <p className="flex items-center gap-2 truncate"><Mail className="h-3.5 w-3.5" />{c.email}</p>}
              </div>
              <div className="mt-4 flex gap-5 border-t border-ink-100 pt-3 text-xs text-ink-500">
                <span><b className="num text-sm text-ink-800">{data.eq.filter((e) => e.client_id === c.id).length}</b> equipamentos</span>
                <span><b className="num text-sm text-ink-800">{data.reports.filter((r) => r.client_id === c.id).length}</b> relatórios</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      <ClientForm open={open} onClose={() => setOpen(false)} onSaved={reload} />
    </>
  );
}
