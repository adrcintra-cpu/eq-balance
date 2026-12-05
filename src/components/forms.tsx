import { useEffect, useState } from 'react';
import { api } from '../data';
import type { Client, Equipment } from '../types';
import { maskCNPJ, maskPhone } from '../lib/format';
import { Button, Field, Modal, Select, TextArea, TextInput, useFeedback } from './ui';

const emptyClient = (): Partial<Client> => ({
  razao_social: '', nome_fantasia: '', cnpj: '', responsavel: '', telefone: '', whatsapp: '', email: '', endereco: '', observacoes: '',
});

export function ClientForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: Client | null; onSaved: (c: Client) => void }) {
  const { toast } = useFeedback();
  const [c, setC] = useState<Partial<Client>>(emptyClient());
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setC(initial ? { ...initial } : emptyClient()); }, [open, initial]);
  const set = (k: keyof Client) => (v: string) => setC((p) => ({ ...p, [k]: v }));
  const emailBad = !!c.email && !/^\S+@\S+\.\S+$/.test(c.email);
  const cnpjBad = !!c.cnpj && c.cnpj.replace(/\D/g, '').length !== 14;

  const save = async () => {
    if (!c.razao_social?.trim()) return toast('error', 'Informe a razão social.');
    if (emailBad || cnpjBad) return toast('error', 'Corrija os campos destacados.');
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
        <Field label="CNPJ" error={cnpjBad ? 'CNPJ incompleto' : null}><TextInput inputMode="numeric" value={c.cnpj!} onChange={(v) => set('cnpj')(maskCNPJ(v))} placeholder="00.000.000/0000-00" /></Field>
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
