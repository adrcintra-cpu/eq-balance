import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Building2, CalendarDays, CheckCircle2, ChevronRight, Clock, FileText, Plus, Wrench } from 'lucide-react';
import { api } from '../data';
import { Button, Card, Empty, PageHeader, Spinner, Stat, StatusBadge, useLoad } from '../components/ui';
import { fmtDate } from '../lib/format';
import { useApp } from '../context';

export default function Dashboard() {
  const nav = useNavigate();
  const { profile, isAdmin } = useApp();
  const { data, loading } = useLoad(async () => {
    const [reports, clients, equipments] = await Promise.all([api.listReports(), api.listClients(), api.listEquipments()]);
    return { reports, clients, equipments };
  }, []);

  if (loading || !data) return <Spinner />;
  const { reports, clients, equipments } = data;
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const monthFrom = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  const monthTo = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`;
  const ym = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
  const emitted = reports.filter((r) => r.status !== 'rascunho');
  const thisMonth = reports.filter((r) => ym(new Date(r.data)) === ym(now)).length;
  const approved = reports.filter((r) => r.status === 'aprovado').length;
  const pending = reports.filter((r) => r.status === 'aguardando' || r.status === 'rascunho').length;

  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return {
      key: ym(d),
      mes: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      total: reports.filter((r) => ym(new Date(r.data)) === ym(d)).length,
    };
  });
  const clientName = (id: string | null) => clients.find((c) => c.id === id)?.nome_fantasia || clients.find((c) => c.id === id)?.razao_social || '—';

  return (
    <>
      <PageHeader
        title="Visão geral"
        subtitle={`Olá, ${profile?.nome?.split(' ')[0] ?? ''}. ${now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}.`}
        actions={<Button size="lg" icon={<Plus className="h-5 w-5" />} onClick={() => nav('/relatorios/novo')}>Novo relatório</Button>}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Emitidos" value={emitted.length} to="/relatorios?status=emitidos" icon={<FileText className="h-4 w-4" />} tone="brand" />
        <Stat label="No mês" value={thisMonth} to={`/relatorios?de=${monthFrom}&ate=${monthTo}`} icon={<CalendarDays className="h-4 w-4" />} />
        <Stat label="Aprovados" value={approved} to="/relatorios?status=aprovado" icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" />
        <Stat label="Pendentes" value={pending} to={isAdmin ? '/aprovacoes' : '/relatorios?status=pendentes'} icon={<Clock className="h-4 w-4" />} tone="warn" />
        <Stat label="Clientes" value={clients.length} to="/clientes" icon={<Building2 className="h-4 w-4" />} />
        <Stat label="Equipamentos" value={equipments.length} to="/equipamentos" icon={<Wrench className="h-4 w-4" />} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card title="Relatórios por mês" className="xl:col-span-3">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={months} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e8ecf0" />
                <XAxis dataKey="mes" tickLine={false} axisLine={false} tick={{ fill: '#677891', fontSize: 12 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#8796ab', fontSize: 12 }} />
                <Tooltip cursor={{ fill: '#fef5ee' }} formatter={(v) => [v, 'Relatórios']} contentStyle={{ borderRadius: 8, border: '1px solid #e8ecf0', fontSize: 13 }} />
                <Bar dataKey="total" fill="#ee8131" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Últimos serviços" className="xl:col-span-2" action={<Link to="/relatorios" className="text-sm font-medium text-brand-600 hover:underline">Ver todos</Link>}>
          {reports.length === 0 ? (
            <Empty icon={<FileText className="h-6 w-6" />} title="Nenhum relatório ainda" action={<Button onClick={() => nav('/relatorios/novo')}>Criar o primeiro</Button>} />
          ) : (
            <ul className="-my-2 divide-y divide-ink-100">
              {reports.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <Link to={`/relatorios/${r.id}`} className="flex items-center gap-3 py-3 hover:bg-ink-50/60">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink-900">{r.equipamento_ident || 'Sem equipamento'} <span className="font-normal text-ink-400">· {clientName(r.client_id)}</span></p>
                      <p className="num text-xs text-ink-500">{r.numero || 'sem número'}{r.revisao ? ` rev.${r.revisao}` : ''} · {fmtDate(r.data)}</p>
                    </div>
                    <StatusBadge status={r.status} />
                    <ChevronRight className="h-4 w-4 text-ink-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
