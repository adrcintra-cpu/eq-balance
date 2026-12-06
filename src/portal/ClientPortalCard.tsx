/** Ficha do cliente → cartão "Área do cliente": contatos com acesso, convite e pré-visualização. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, Globe, Link2, Mail, MessageCircle, UserPlus, UserX } from 'lucide-react';
import { isDemo } from '../data';
import { useApp } from '../context';
import type { Client } from '../types';
import { Button, Card, Field, Modal, TextInput, useFeedback, useLoad } from '../components/ui';
import { fmtDate, maskPhone } from '../lib/format';
import { inviteContact, listAccess, removeAccess, setAccessActive, type ClientAccess } from './portalApi';

export function ClientPortalCard({ client }: { client: Client }) {
  const { isAdmin } = useApp();
  const { toast, confirm } = useFeedback();
  const [open, setOpen] = useState(false);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [enviar, setEnviar] = useState(true);
  const [porWhats, setPorWhats] = useState(false);
  const [fone, setFone] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string; fone: string } | null>(null);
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
    setPorWhats(!!(client.whatsapp || client.telefone));
    setFone(client.whatsapp || client.telefone || '');
    setOpen(true);
  };

  const invite = async () => {
    if (!enviar && !porWhats) return toast('error', 'Escolha como enviar o convite: e-mail, WhatsApp ou os dois.');
    const digits = fone.replace(/\D/g, '');
    if (porWhats && digits.length < 10) return toast('error', 'Informe o WhatsApp com DDD.');
    // a janela do WhatsApp é aberta já no clique (senão o navegador bloqueia) e recebe o link depois
    const win = porWhats ? window.open('', '_blank') : null;
    setBusy(true);
    try {
      const r = await inviteContact(client.id, email.trim(), nome.trim(), enviar, porWhats);
      setOpen(false);
      reload();
      const partes: string[] = [];
      if (r.emailed) partes.push(`e-mail enviado para ${email.trim()}`);
      else if (enviar) partes.push(r.email_configurado ? 'o e-mail não pôde ser enviado' : 'e-mail ainda não configurado');
      if (r.link) {
        setLink({ email: email.trim(), url: r.link, fone: digits });
        if (porWhats && win) { win.location.href = waHref(digits, nome.trim(), r.link); partes.push('WhatsApp aberto com a mensagem'); }
      } else win?.close();
      toast('ok', `Acesso liberado${partes.length ? `: ${partes.join(' · ')}` : ''}.`);
    } catch (e) {
      win?.close();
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
  const copy = async (t: string, what = 'Link copiado.') => {
    try { await navigator.clipboard.writeText(t); toast('ok', what); }
    catch { window.prompt('Copie o link:', t); }
  };
  const [gerando, setGerando] = useState<string | null>(null);
  // novo link de primeiro acesso para um contato já cadastrado (o anterior deixa de valer)
  const newLink = async (a: ClientAccess) => {
    setGerando(a.user_id);
    try {
      const r = await inviteContact(client.id, a.email, a.nome, false, true);
      if (!r.link) throw new Error('Não foi possível gerar o link.');
      setLink({ email: a.email, url: r.link, fone: (client.whatsapp || client.telefone).replace(/\D/g, '') });
      await copy(r.link, 'Link de acesso gerado e copiado.');
    } catch (e) { toast('error', (e as Error).message); } finally { setGerando(null); }
  };
  const portalUrl = `${location.origin}/cliente`;

  const empresa = client.nome_fantasia || client.razao_social;
  const waHref = (digits: string, quem: string, url: string) => {
    const text = `Olá${quem ? `, ${quem.split(' ')[0]}` : ''}! Aqui é da Equilíbrio Preditiva. Liberamos seu acesso à *Área do Cliente* da ${empresa}, onde ficam todos os relatórios de balanceamento aprovados.\n\n*Primeiro acesso* (link válido por 1 hora):\n${url}\n\nDepois, entre sempre por ${location.origin}/cliente informando o seu e-mail — não precisa de senha.`;
    const n = digits.replace(/^0+/, '');
    return `https://wa.me/${n.length >= 10 ? (n.startsWith('55') && n.length > 11 ? n : `55${n}`) : ''}?text=${encodeURIComponent(text)}`;
  };

  return (
    <Card
      title={<span className="flex items-center gap-2"><Globe className="h-4 w-4 text-brand-500" />Área do cliente</span>}
      action={<Link to={`/cliente?preview=${client.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">Ver como o cliente<ExternalLink className="h-3.5 w-3.5" /></Link>}
    >
      <p className="text-sm text-ink-500">Relatórios aprovados aparecem automaticamente para os contatos abaixo, que entram com o e-mail (sem senha).</p>

      {link && (
        <div className="mt-4 rounded-lg bg-brand-50 p-3 text-sm ring-1 ring-brand-200">
          <p className="font-semibold text-ink-900">Link de acesso de {link.email}</p>
          <p className="mt-1 break-all rounded bg-white px-2 py-1 font-mono text-xs text-ink-600 ring-1 ring-ink-100">{link.url}</p>
          <p className="mt-0.5 text-xs text-ink-500">Vale por 1 hora e funciona uma vez. Depois, o cliente pede um novo link em /cliente.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => copy(link.url)}>Copiar link</Button>
            <a className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-sm font-semibold text-white"
              href={waHref(link.fone || (client.whatsapp || client.telefone).replace(/\D/g, ''), '', link.url)} target="_blank" rel="noreferrer">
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
                {a.ativo && <Button size="sm" variant="secondary" icon={<Link2 className="h-4 w-4" />} loading={gerando === a.user_id} onClick={() => newLink(a)}>Link de acesso</Button>}
                <Button size="sm" variant="ghost" onClick={() => toggle(a)}>{a.ativo ? 'Bloquear' : 'Liberar'}</Button>
                <Button size="sm" variant="ghost" icon={<UserX className="h-4 w-4" />} onClick={() => remove(a)} aria-label="Remover acesso" />
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {isAdmin
          ? <Button variant="secondary" icon={<UserPlus className="h-4 w-4" />} onClick={startInvite}>Convidar contato</Button>
          : <p className="text-xs text-ink-400">Somente administradores convidam contatos.</p>}
        <Button variant="ghost" icon={<Copy className="h-4 w-4" />} onClick={() => copy(portalUrl, 'Endereço da área do cliente copiado.')}>Copiar endereço da área</Button>
      </div>
      <p className="mt-2 text-xs text-ink-400"><b>Link de acesso</b>: entra direto, vale 1 hora e funciona uma vez. <b>Endereço da área</b> ({portalUrl.replace(/^https?:\/\//, '')}): fixo, o contato informa o e-mail e recebe o link.</p>

      <Modal open={open} onClose={() => setOpen(false)} title="Convidar para a área do cliente"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button loading={busy} icon={<Mail className="h-4 w-4" />} onClick={invite} disabled={!email.trim()}>Liberar acesso</Button></>}>
        <div className="space-y-4">
          <p className="text-sm text-ink-500">O contato vai ver somente os relatórios <b>aprovados</b> de <b>{client.nome_fantasia || client.razao_social}</b>.</p>
          <Field label="Nome do contato"><TextInput value={nome} onChange={setNome} placeholder="Ex.: João — Manutenção" /></Field>
          <Field label="E-mail *"><TextInput type="email" value={email} onChange={setEmail} placeholder="nome@empresa.com.br" /></Field>
          <div className="rounded-lg border border-ink-100 p-3">
            <p className="mb-2 text-sm font-semibold text-ink-800">Enviar convite por</p>
            <label className="flex items-start gap-3 py-1.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-500" checked={enviar} onChange={(e) => setEnviar(e.target.checked)} />
              <span className="flex items-center gap-1.5"><Mail className="h-4 w-4 text-ink-400" />E-mail</span>
            </label>
            <label className="flex items-start gap-3 py-1.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-500" checked={porWhats} onChange={(e) => setPorWhats(e.target.checked)} />
              <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4 text-[#25D366]" />WhatsApp<span className="text-xs text-ink-400">— abre o WhatsApp com a mensagem pronta</span></span>
            </label>
            {porWhats && (
              <div className="mt-2 pl-8"><TextInput inputMode="tel" value={fone} onChange={(v) => setFone(maskPhone(v))} placeholder="(19) 99999-9999" /></div>
            )}
            <p className="mt-2 text-xs text-ink-400">O link de primeiro acesso vale por 1 hora. Depois, o contato entra pelo próprio e-mail em /cliente.</p>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
