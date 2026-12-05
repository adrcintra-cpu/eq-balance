/**
 * Prévia da importação: normalização, validação e detecção de duplicados.
 * Duplicado = mesmo CNPJ/CPF (ou, sem documento, mesma razão social) de um cliente
 * já cadastrado ou de uma linha anterior do mesmo lote.
 */
import type { Client } from '../types';
import { isValidCNPJ, isValidCPF, maskCNPJ, maskCPF, maskPhone, normalizeKey, onlyDigits, uid } from '../lib/format';
import { emptyFields, type ClientFields } from './importParse';

export type RowAction = 'importar' | 'ignorar' | 'atualizar';

export interface DraftClient {
  key: string;
  /** arquivo e linha/página de origem */
  fonte: string;
  f: ClientFields;
  action: RowAction;
  /** quando veio da IA */
  confianca?: string;
  pendentes?: string[];
}

export interface RowCheck {
  errors: string[];
  warnings: string[];
  dupExisting: Client | null;
  dupInBatch: boolean;
}

export function normalizeFields(raw: Partial<ClientFields>): ClientFields {
  const f = { ...emptyFields(), ...Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, (v ?? '').toString().trim()])) } as ClientFields;
  const d = onlyDigits(f.cnpj);
  if (d.length === 14) f.cnpj = maskCNPJ(d);
  else if (d.length === 11) f.cnpj = maskCPF(d);
  for (const k of ['telefone', 'whatsapp'] as const) {
    const p = onlyDigits(f[k]).replace(/^55(?=\d{10,11}$)/, '');
    if (p.length === 10 || p.length === 11) f[k] = maskPhone(p);
  }
  f.email = f.email.toLowerCase();
  if (!f.razao_social && f.nome_fantasia) f.razao_social = f.nome_fantasia;
  return f;
}

export function newDraft(f: Partial<ClientFields>, fonte: string, extra?: Partial<DraftClient>): DraftClient {
  return { key: uid(), fonte, f: normalizeFields(f), action: 'importar', ...extra };
}

const identity = (f: Pick<ClientFields, 'cnpj' | 'razao_social'>) => onlyDigits(f.cnpj) || `nome:${normalizeKey(f.razao_social)}`;

export function checkRows(rows: DraftClient[], existing: Client[]): Map<string, RowCheck> {
  const byId = new Map<string, Client>();
  for (const c of existing) {
    const d = onlyDigits(c.cnpj);
    if (d) byId.set(d, c);
    byId.set(`nome:${normalizeKey(c.razao_social)}`, c);
  }
  const seen = new Set<string>();
  const out = new Map<string, RowCheck>();
  for (const r of rows) {
    const { f } = r;
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!f.razao_social.trim()) errors.push('Sem razão social');
    const d = onlyDigits(f.cnpj);
    if (f.cnpj && d.length === 14 && !isValidCNPJ(d)) errors.push('CNPJ inválido');
    else if (f.cnpj && d.length === 11 && !isValidCPF(d)) errors.push('CPF inválido');
    else if (f.cnpj && d.length !== 14 && d.length !== 11) errors.push('CNPJ/CPF incompleto');
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) errors.push('E-mail inválido');
    if (!f.cnpj) warnings.push('Sem CNPJ');
    if (r.pendentes?.length) warnings.push(...r.pendentes.map((p) => `Conferir: ${p}`));

    const id = f.razao_social || f.cnpj ? identity(f) : '';
    const dupExisting = id ? byId.get(id) ?? null : null;
    // repetido no lote: outra linha anterior (que será importada) tem o mesmo CNPJ/razão social
    const dupInBatch = !!id && seen.has(id);
    if (id && r.action !== 'ignorar') seen.add(id);
    out.set(r.key, { errors, warnings, dupExisting, dupInBatch });
  }
  return out;
}

/** Ação inicial sugerida para uma linha. */
export function initialActions(rows: DraftClient[], existing: Client[]): DraftClient[] {
  const pass1 = rows.map((r) => ({ ...r, action: 'importar' as RowAction }));
  const checks = checkRows(pass1, existing);
  const seen = new Set<string>();
  return pass1.map((r) => {
    const c = checks.get(r.key)!;
    const id = identity(r.f);
    let action: RowAction = 'importar';
    if (c.errors.length || c.dupExisting || seen.has(id)) action = 'ignorar';
    if (action === 'importar') seen.add(id);
    return { ...r, action };
  });
}

/** Atualização de cliente existente: preenche somente os campos vazios (nada é sobrescrito). */
export function fillEmpty(existing: Client, f: ClientFields): Partial<Client> & { id: string; razao_social: string } {
  const patch: Partial<Client> = {};
  (Object.keys(f) as (keyof ClientFields)[]).forEach((k) => {
    if (f[k] && !existing[k]?.toString().trim()) patch[k] = f[k];
  });
  return { ...existing, ...patch, id: existing.id, razao_social: existing.razao_social };
}
