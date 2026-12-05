import { useRef, useState } from 'react';
import { Download, Eye, Loader2, MessageCircle, Printer } from 'lucide-react';
import type { Report } from '../types';
import { Button, cx, useFeedback } from '../components/ui';

type Action = 'view' | 'download' | 'whatsapp' | 'print';

/**
 * Visualizar · Baixar · WhatsApp · Imprimir.
 * WhatsApp: Web Share API com o arquivo quando suportado (celular);
 * caso contrário baixa o PDF e abre wa.me com mensagem orientando anexar.
 * Sem API paga e sem disparo automático.
 */
export function ShareButtons({ report, compact, phone }: { report: Report; compact?: boolean; phone?: string }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState<Action | null>(null);
  const cache = useRef<{ key: string; blob: Blob; fileName: string } | null>(null);

  async function getPdf() {
    const key = report.id + report.updated_at;
    if (cache.current?.key === key) return cache.current;
    const { generateReportPdf } = await import('./generate'); // carregado sob demanda
    const out = await generateReportPdf(report.id);
    cache.current = { key, blob: out.blob, fileName: out.fileName };
    return cache.current;
  }

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  async function run(action: Action) {
    // abre a aba antes do await para não ser bloqueada como pop-up
    const win = action === 'view' ? window.open('', '_blank') : null;
    setBusy(action);
    try {
      const { blob, fileName } = await getPdf();
      const url = URL.createObjectURL(blob);
      if (action === 'view') {
        if (win) win.location.href = url; else window.open(url, '_blank');
      } else if (action === 'download') {
        download(blob, fileName);
        toast('ok', `PDF baixado (${(blob.size / 1024).toFixed(0)} KB).`);
      } else if (action === 'print') {
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
        iframe.src = url;
        iframe.onload = () => {
          try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); }
          catch { window.open(url, '_blank'); }
          setTimeout(() => iframe.remove(), 60_000);
        };
        document.body.appendChild(iframe);
      } else if (action === 'whatsapp') {
        const text = `Relatório Técnico de Balanceamento ${report.numero}${report.revisao ? ` rev. ${report.revisao}` : ''} — ${report.equipamento_ident}.`;
        const file = new File([blob], fileName, { type: 'application/pdf' });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        if (nav.canShare?.({ files: [file] })) {
          try {
            await nav.share({ files: [file], title: fileName, text });
            return;
          } catch (e) {
            if ((e as Error).name === 'AbortError') return;
          }
        }
        download(blob, fileName);
        const msg = `${text}\n\nSegue o relatório em anexo (arquivo ${fileName}, baixado no seu dispositivo — anexe-o nesta conversa).`;
        const num = (phone ?? '').replace(/\D/g, '');
        window.open(`https://wa.me/${num ? (num.length <= 11 ? '55' + num : num) : ''}?text=${encodeURIComponent(msg)}`, '_blank');
        toast('info', 'PDF baixado. Anexe o arquivo na conversa do WhatsApp.');
      }
    } catch (e) {
      win?.close();
      toast('error', `Falha ao gerar o PDF: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  const btns: { a: Action; label: string; icon: typeof Eye }[] = [
    { a: 'view', label: 'Visualizar PDF', icon: Eye },
    { a: 'download', label: 'Baixar PDF', icon: Download },
    { a: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { a: 'print', label: 'Imprimir', icon: Printer },
  ];

  if (compact) {
    return (
      <>
        {btns.slice(1).map((b) => (
          <Button key={b.a} size="sm" variant="ghost" disabled={!!busy} onClick={() => run(b.a)} title={b.label}
            icon={busy === b.a ? <Loader2 className="h-4 w-4 animate-spin" /> : <b.icon className="h-4 w-4" />}>
            <span className="hidden xl:inline">{b.a === 'download' ? 'PDF' : b.label}</span>
          </Button>
        ))}
      </>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {btns.map((b) => (
        <Button key={b.a} size="lg" variant={b.a === 'whatsapp' ? 'dark' : b.a === 'view' ? 'primary' : 'secondary'} disabled={!!busy} onClick={() => run(b.a)}
          className={cx(b.a === 'whatsapp' && '!bg-[#128c4a] hover:!bg-[#0f7a40]')}
          icon={busy === b.a ? <Loader2 className="h-5 w-5 animate-spin" /> : <b.icon className="h-5 w-5" />}>
          {b.label}
        </Button>
      ))}
    </div>
  );
}
