/** Relatório aprovado → situação na área do cliente (publicação automática logo após a aprovação). */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Globe, Loader2, Send } from 'lucide-react';
import { isDemo } from '../data';
import type { Report } from '../types';
import { Button, useFeedback } from '../components/ui';
import { fmtDate } from '../lib/format';
import { getPublication, publishReport, type Publication } from './portalApi';

export function PublicationPanel({ report, auto }: { report: Report; auto: boolean }) {
  const { toast } = useFeedback();
  const [pub, setPub] = useState<Publication | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const publish = async (silent = false) => {
    setBusy(true);
    try {
      const r = await publishReport(report.id);
      setPub(await getPublication(report.id));
      toast('ok', r.avisados
        ? `Publicado na área do cliente e ${r.avisados} ${r.avisados === 1 ? 'contato avisado' : 'contatos avisados'} por e-mail.`
        : 'Publicado na área do cliente.');
    } catch (e) {
      if (!silent) toast('error', `Não foi possível publicar na área do cliente: ${(e as Error).message}`);
      else toast('error', 'Relatório aprovado, mas a publicação na área do cliente falhou. Use o botão "Publicar agora".');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (isDemo || report.status !== 'aprovado' || report.demonstrativo) return;
    getPublication(report.id).then((p) => {
      setPub(p);
      if (!p && auto && !started.current) { started.current = true; void publish(true); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.id, report.status]);

  if (isDemo || report.status !== 'aprovado' || report.demonstrativo || pub === undefined) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm">
      <Globe className="h-4 w-4 text-brand-500" />
      {busy ? (
        <span className="flex items-center gap-1.5 text-ink-600"><Loader2 className="h-4 w-4 animate-spin" />Publicando na área do cliente…</span>
      ) : pub ? (
        <span className="flex flex-wrap items-center gap-1.5 text-ink-600">
          <CheckCircle2 className="h-4 w-4 text-ok-500" />Na área do cliente desde {fmtDate(pub.created_at, true)}
          {pub.notificado_em && <span className="text-ink-400">· {pub.notificados} {pub.notificados === 1 ? 'contato avisado' : 'contatos avisados'}</span>}
          {report.client_id && <Link className="font-semibold text-brand-600 hover:underline" to={`/cliente?preview=${report.client_id}&r=${report.id}`}>Ver como o cliente</Link>}
        </span>
      ) : (
        <>
          <span className="text-ink-600">Ainda não está na área do cliente.</span>
          <Button size="sm" icon={<Send className="h-4 w-4" />} onClick={() => publish()}>Publicar agora</Button>
        </>
      )}
    </div>
  );
}
