import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, History, ScanLine } from 'lucide-react';
import { PageHeader } from '../components/ui';

export default function NewReport() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  const pending = (() => {
    try { return !!localStorage.getItem('eqb.draft.new'); } catch { return false; }
  })();

  return (
    <>
      <PageHeader title="Novo relatório" subtitle="Como deseja começar?" />
      <div className="grid gap-4 md:grid-cols-2">
        <button onClick={() => nav(`/relatorios/novo/ia${qs}`)} className="card group flex flex-col items-start p-6 text-left transition-colors hover:border-brand-300">
          <div className="rounded-xl bg-ink-800 p-3 text-brand-400"><ScanLine className="h-7 w-7" /></div>
          <p className="mt-4 text-lg font-semibold text-ink-900">Identificar componente com IA</p>
          <p className="mt-1 text-sm text-ink-500">Fotografe o componente e a placa. O EQ Vision sugere identificação, fabricante, modelo e dados da placa para você conferir.</p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">EQ Vision <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </button>
        <button onClick={() => nav(`/relatorios/novo/manual${qs}`)} className="card group flex flex-col items-start p-6 text-left transition-colors hover:border-ink-300">
          <div className="rounded-xl bg-ink-100 p-3 text-ink-700"><ClipboardList className="h-7 w-7" /></div>
          <p className="mt-4 text-lg font-semibold text-ink-900">Preencher relatório manualmente</p>
          <p className="mt-1 text-sm text-ink-500">Formulário em 7 etapas, como de costume. A IA é opcional.</p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-ink-700">Formulário <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </button>
      </div>
      {pending && (
        <button onClick={() => nav('/relatorios/novo/manual')} className="mt-4 flex w-full items-center gap-3 rounded-xl border border-dashed border-ink-300 p-4 text-left text-sm text-ink-600 hover:bg-white">
          <History className="h-5 w-5 text-ink-400" />
          <span><b className="text-ink-800">Continuar rascunho não salvo</b> — há um relatório em andamento neste aparelho.</span>
        </button>
      )}
    </>
  );
}
