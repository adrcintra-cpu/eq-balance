/** Ficha do cliente → cartão "Área do cliente": contatos com acesso, convite e pré-visualização. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, Globe, Mail, MessageCircle, UserPlus, UserX } from 'lucide-react';
import { isDemo } from '../data';
import { useApp } from '../context';
import type { Client } from '../types';
import { Button, Card, Field, Modal, TextInput, useFeedback, useLoad } from '../components/ui';
import { fmtDate } from '../lib/format';
import { inviteContact, listAccess, removeAccess, setAccessActive, type ClientAccess } from './portalApi';

export function ClientPortalCard({ client }: { client: Client }) {
  const { isAdmin } = useApp();
  const { toast, confirm } = useFeedback();
  const [open, setOpen] = useState(false);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [enviar, setEnviar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const { data, reload } = useLoad(async () => (isDemo ? [] : listAccess(client.id)), [client.id]);

  if (isDemo) {
    return (
      <Card title={<span className="flex items-center gap-2"><Globe className="h-4 w-4 text-brand-500" />Área do cliente</span>}>
        <p className="text-sm text-ink-500">Disponível somente com o banco de dados conectado.</p>
      </Card>
    );
  }

  const startInvite = () => {
    setNome(data?.length ? '' : client.responsavel);
    setEmail(data?.length ? '' : client.email);
    setEnviar(true);
    setOpen(true);
  };

  const invite = async () => {
    setBusy(true);
    try {
      const r = await inviteContact(client.id, email.trim(), nome.trim(), enviar);
      setOpen(false);
      reload();
      if (r.emailed) toast('ok', `Convite enviado para ${email.trim()}.`);
      else {
        if (r.link) setLink({ email: email.trim(), url: r.link });
        toast('ok', r.email_configurado ? 'Acesso liberado.' : 'Acesso liberado. O envio de e-mails ainda não está configurado: mande o link de primeiro acesso pelo WhatsApp.');
      }
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (a: ClientAccess) => {
    try { await setAccessActive(a, !a.ativo); reload(); toast('ok', a.ativo ? 'Acesso bloqueado.' : 'Acesso liberado.'); } catch (e) { toast('error', (e as Error).message); }
  };
  const remove = async (a: ClientAccess) => {
    if (!(await confirm({ title: 'Remover acesso', text: `${a.email} deixa de ver os relatórios de ${client.nome_fantasia || client.razao_social}.`, confirm: 'Remover', danger: true }))) return;
    try { await removeAccess(a); reload(); toast('ok', 'Acesso removido.'); } catch (e) { toast('error', (e as Error).message); }
  };
  const copy = async (t: string) => { await navigator.clipboard.writeText(t).catch(() => {}); toast('ok', 'Link copiado.'); };

  const waText = link ? `Olá! Seu acesso à Área do Cliente da Equilíbrio Preditiva foi liberado. Para o primeiro acesso (válido por 1 hora), toque aqui: ${link.url}\n\nDepois, entre sempre por ${location.origin}/cliente com o seu e-mail.` : '';
  const waPhone = (client.whatsapp || client.telefone).replace(/\D/g, '');

  return (
    <Card
      title={<span className="flex items-center gap-2"><Globe className="h-4 w-4 text-brand-500" />Área do cliente</span>}
      action={<Link to={`/cliente?preview=${client.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">Ver como o cliente<ExternalLink className="h-3.5 w-3.5" /></Link>}
    >
      <p className="text-sm text-ink-500">Relatórios aprovados aparecem automaticamente para os contatos abaixo, que entram com o e-mail (sem senha).</p>

      {link && (
        <div className="mt-4 rounded-lg bg-brand-50 p-3 text-sm ring-1 ring-brand-200">
          <p className="font-semibold text-ink-900">Link de primeiro acesso de {link.email}</p>
          <p className="mt-0.5 text-xs text-ink-500">Vale por 1 hora e funciona uma vez. Depois, o cliente pede um novo link em /cliente.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => copy(link.url)}>Copiar link</Button>
            <a className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-sm font-semibold text-white"
              href={`https://wa.me/${waPhone.length >= 10 ? `55${waPhone.replace(/^55/, '')}` : ''}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noreferrer">
              <MessageCircle className="h-4 w-4" />Enviar no WhatsApp
            </a>
            <button type="button" className="text-xs text-ink-500 hover:text-ink-800" onClick={() => setLink(null)}>Fechar</button>
          </div>
        </div>
      )}

      <ul className="mt-4 divide-y divide-ink-100">
        {(data ?? []).length === 0 && <li className="py-3 text-sm text-ink-400">Nenhum contato com acesso ainda.</li>}
        {(data ?? []).map((a) => (
          <li key={a.user_id} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-900">{a.nome || a.email}{!a.ativo && <span className="ml-2 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-semibold text-ink-500">Bloqueado</span>}</p>
              <p className="truncate text-xs text-ink-500">{a.email} · {a.ultimo_acesso ? `último acesso ${fmtDate(a.ultimo_acesso)}` : 'ainda não acessou'}</p>
            </div>
            {isAdmin && (
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => toggle(a)}>{a.ativo ? 'Bloquear' : 'Liberar'}</Button>
                <Button size="sm" variant="ghost" icon={<UserX className="h-4 w-4" />} onClick={() => remove(a)} aria-label="Remover acesso" />
              </div>
            )}
          </li>
        ))}
      </ul>

      {isAdmin
        ? <Button className="mt-3" variant="secondary" icon={<UserPlus className="h-4 w-4" />} onClick={startInvite}>Convidar contato</Button>
        : <p className="mt-3 text-xs text-ink-400">Somente administradores convidam contatos.</p>}

      <Modal open={open} onClose={() => setOpen(false)} title="Convidar para a área do cliente"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button loading={busy} icon={<Mail className="h-4 w-4" />} onClick={invite} disabled={!email.trim()}>Liberar acesso</Button></>}>
        <div className="space-y-4">
          <p className="text-sm text-ink-500">O contato vai ver somente os relatórios <b>aprovados</b> de <b>{client.nome_fantasia || client.razao_social}</b>.</p>
          <Field label="Nome do contato"><TextInput value={nome} onChange={setNome} placeholder="Ex.: João — Manutenção" /></Field>
          <Field label="E-mail *"><TextInput type="email" value={email} onChange={setEmail} placeholder="nome@empresa.com.br" /></Field>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-500" checked={enviar} onChange={(e) => setEnviar(e.target.checked)} />
            <span>Enviar convite por e-mail<span className="block text-xs text-ink-400">Sem e-mail configurado, você recebe um link para mandar pelo WhatsApp.</span></span>
          </label>
        </div>
      </Modal>
    </Card>
  );
}
