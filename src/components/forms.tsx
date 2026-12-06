import { useEffect, useRef, useState } from 'react';
import { api } from '../data';
import type { Client, Equipment } from '../types';
import { isValidCNPJ, maskCNPJ, maskPhone } from '../lib/format';
import { lookupCnpj, type CnpjData } from '../clients/cnpjLookup';
import { Button, Field, Modal, Select, TextArea, TextInput, useFeedback } from './ui';

type CnpjField = Exclude<keyof CnpjData, 'situacao' | 'fonte'>;
const CNPJ_FIELDS: CnpjField[] = ['razao_social', 'nome_fantasia', 'responsavel', 'email', 'telefone', 'whatsapp', 'endereco'];

const emptyClient = (): Partial<Client> => ({
  razao_social: '', nome_fantasia: '', cnpj: '', responsavel: '', telefone: '', whatsapp: '', email: '', endereco: '', observacoes: '',
});

export function ClientForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: Client | null; onSaved: (c: Client) => void }) {
  const { toast } = useFeedback();
  const [c, setC] = useState<Partial<Client>>(emptyClient());
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setC(initial ? { ...initial } : emptyClient()); }, [open, initial]);
  const set = (k: keyof Client) => (v: string) => {
    autoFilled.current.delete(k as CnpjField);
    setC((p) => ({ ...p, [k]: v }));
  };
  const emailBad = !!c.email && !/^\S+@\S+\.\S+$/.test(c.email);
  const cnpjDigits = (c.cnpj ?? '').replace(/\D/g, '');
  const cnpjBad = !!c.cnpj && cnpjDigits.length !== 14;
  const cnpjInvalid = cnpjDigits.length === 14 && !isValidCNPJ(cnpjDigits);

  // ---------- consulta automática do CNPJ ----------
  const [lookup, setLookup] = useState<{ state: 'idle' | 'loading' | 'ok' | 'error'; msg?: string }>({ state: 'idle' });
  const autoFilled = useRef(new Set<CnpjField>());
  const cRef = useRef(c);
  cRef.current = c;
  const lastLooked = useRef('');
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!open) return;
    setLookup({ state: 'idle' });
    autoFilled.current = new Set();
    lastLooked.current = (initial?.cnpj ?? '').replace(/\D/g, '');
    return () => abortRef.current?.abort();
  }, [open, initial]);

  const runLookup = async (d: string, overwrite: boolean) => {
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    lastLooked.current = d;
    setLookup({ state: 'loading', msg: 'Buscando dados na Receita Federal…' });
    try {
      const data = await lookupCnpj(d, ctl.signal);
      if (ctl.signal.aborted) return;
      let kept = 0;
      const p = cRef.current;
      const next = { ...p };
      for (const k of CNPJ_FIELDS) {
        const v = data[k];
        if (!v) continue;
        const cur = (p[k] ?? '').trim();
        if (overwrite || !cur || autoFilled.current.has(k)) {
          next[k] = v;
          autoFilled.current.add(k);
        } else if (cur !== v) kept++;
      }
      setC(next);
      const inativa = data.situacao && data.situacao !== 'ATIVA';
      setLookup({
        state: 'ok',
        msg: `Dados preenchidos pela Receita (${data.fonte})${data.situacao ? ` · situação: ${data.situacao}` : ''}${kept ? ' · campos que você já tinha digitado foram mantidos' : ''}.`,
      });
      if (inativa) toast('error', `Atenção: CNPJ com situação ${data.situacao} na Receita Federal.`);
    } catch (e) {
      if (ctl.signal.aborted) return;
      setLookup({ state: 'error', msg: (e as Error).message });
    }
  };

  const onCnpj = (v: string) => {
    const masked = maskCNPJ(v);
    setC((p) => ({ ...p, cnpj: masked }));
    const d = masked.replace(/\D/g, '');
    if (d.length < 14) { abortRef.current?.abort(); if (lookup.state !== 'idle') setLookup({ state: 'idle' }); return; }
    if (isValidCNPJ(d) && d !== lastLooked.current) void runLookup(d, false);
  };

  const cnpjHint = lookup.state === 'idle'
    ? (cnpjDigits.length === 14 && !cnpjInvalid
      ? <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={(e) => { e.preventDefault(); void runLookup(cnpjDigits, true); }}>Buscar dados na Receita</button>
      : 'Digite o CNPJ para preencher os dados automaticamente.')
    : lookup.state === 'loading'
      ? <span className="text-ink-500">{lookup.msg}</span>
      : <span className={lookup.state === 'error' ? 'text-bad-700' : 'text-ok-700'}>
          {lookup.msg}{' '}
          <button type="button" className="font-semibold text-brand-600 hover:underline" onClick={(e) => { e.preventDefault(); void runLookup(cnpjDigits, true); }}>
            {lookup.state === 'error' ? 'Tentar de novo' : 'Substituir tudo pelos dados da Receita'}
          </button>
        </span>;

  const save = async () => {
    if (!c.razao_social?.trim()) return toast('error', 'Informe a razão social.');
    if (emailBad || cnpjBad || cnpjInvalid) return toast('error', 'Corrija os campos destacados.');
    setSaving(true);
    try {
      const saved = await api.saveClient(c as Client);
      toast('ok', 'Cliente salvo.');
      onSaved(saved);
      onClose();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Editar cliente' : 'Novo cliente'} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={saving} onClick={save}>Salvar cliente</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Razão social *" className="sm:col-span-2"><TextInput value={c.razao_social!} onChange={set('razao_social')} /></Field>
        <Field label="Nome fantasia"><TextInput value={c.nome_fantasia!} onChange={set('nome_fantasia')} /></Field>
        <Field label="CNPJ" error={cnpjInvalid ? 'CNPJ inválido (dígitos verificadores não conferem)' : null} hint={cnpjHint}><TextInput inputMode="numeric" value={c.cnpj!} onChange={onCnpj} placeholder="00.000.000/0000-00" autoFocus={!initial} /></Field>
        <Field label="Responsável"><TextInput value={c.responsavel!} onChange={set('responsavel')} /></Field>
        <Field label="E-mail" error={emailBad ? 'E-mail inválido' : null}><TextInput type="email" value={c.email!} onChange={set('email')} /></Field>
        <Field label="Telefone"><TextInput inputMode="tel" value={c.telefone!} onChange={(v) => set('telefone')(maskPhone(v))} /></Field>
        <Field label="WhatsApp"><TextInput inputMode="tel" value={c.whatsapp!} onChange={(v) => set('whatsapp')(maskPhone(v))} /></Field>
        <Field label="Endereço" className="sm:col-span-2"><TextInput value={c.endereco!} onChange={set('endereco')} /></Field>
        <Field label="Observações" className="sm:col-span-2"><TextArea rows={3} value={c.observacoes!} onChange={set('observacoes')} /></Field>
      </div>
    </Modal>
  );
}

export function EquipmentForm({ open, onClose, initial, clients, fixedClientId, onSaved }: {
  open: boolean; onClose: () => void; initial?: Equipment | null; clients: Client[]; fixedClientId?: string; onSaved: (e: Equipment) => void;
}) {
  const { toast } = useFeedback();
  const blank = (): Partial<Equipment> => ({ client_id: fixedClientId ?? '', identificacao: '', grupo: '', tipo_rotor: '', descricao: '' });
  const [e, setE] = useState<Partial<Equipment>>(blank());
  const [saving, setSaving] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setE(initial ? { ...initial } : blank()); }, [open, initial]);
  const set = (k: keyof Equipment) => (v: string) => setE((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!e.client_id) return toast('error', 'Selecione o cliente.');
    if (!e.identificacao?.trim()) return toast('error', 'Informe a identificação do equipamento.');
    setSaving(true);
    try {
      const saved = await api.saveEquipment(e as Equipment);
      toast('ok', 'Equipamento salvo.');
      onSaved(saved);
      onClose();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Editar equipamento' : 'Novo equipamento'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={saving} onClick={save}>Salvar equipamento</Button></>}>
      <div className="grid gap-4">
        <Field label="Cliente *">
          <Select value={e.client_id ?? ''} onChange={set('client_id')} disabled={!!fixedClientId} placeholder="Selecione"
            options={clients.map((c) => ({ value: c.id, label: c.nome_fantasia || c.razao_social }))} />
        </Field>
        <Field label="Identificação *" hint="Ex.: Fancoil 28, Exaustor E-03"><TextInput value={e.identificacao!} onChange={set('identificacao')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Grupo"><TextInput value={e.grupo!} onChange={set('grupo')} placeholder="Exaustor, Ventilador…" /></Field>
          <Field label="Tipo de rotor"><TextInput value={e.tipo_rotor!} onChange={set('tipo_rotor')} placeholder="Rotor / Eixo e Polia" /></Field>
        </div>
        <Field label="Descrição"><TextArea rows={3} value={e.descricao!} onChange={set('descricao')} /></Field>
      </div>
    </Modal>
  );
}
