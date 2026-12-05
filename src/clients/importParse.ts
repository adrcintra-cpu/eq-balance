/**
 * Leitura de planilhas para importação de clientes — sem dependências externas.
 *  - CSV: delimitador detectado (; , ou tab), aspas, UTF-8 ou Windows-1252 (Excel em português).
 *  - XLSX: leitura do pacote ZIP com DecompressionStream e XML com DOMParser (primeira aba).
 */
import { normalizeKey, onlyDigits } from '../lib/format';

export type Grid = string[][];

// ---------------- CSV ----------------
export function decodeText(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

export function parseCSV(text: string): Grid {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delim = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows: Grid = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v !== ''));
}

// ---------------- XLSX ----------------
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([data.slice() as Uint8Array<ArrayBuffer>]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Arquivo Excel inválido ou corrompido.');
  const total = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const raw = u8.subarray(start, start + csize);
    files.set(name, method === 0 ? raw : method === 8 ? await inflateRaw(raw) : new Uint8Array());
  }
  return files;
}

const xml = (bytes: Uint8Array | undefined) => (bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml') : null);
const tags = (el: Document | Element, name: string) => Array.from(el.getElementsByTagName(name));

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Números grandes (CNPJ, telefone) chegam como número ou notação científica. */
function numberText(v: string): string {
  if (/e\+/i.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) return n.toFixed(0);
  }
  return v.replace(/\.0+$/, '');
}

export async function parseXLSX(buf: ArrayBuffer): Promise<Grid> {
  const files = await unzip(buf);
  const wb = xml(files.get('xl/workbook.xml'));
  const rels = xml(files.get('xl/_rels/workbook.xml.rels'));
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const firstSheet = wb && tags(wb, 'sheet')[0];
  if (firstSheet && rels) {
    const rid = firstSheet.getAttribute('r:id') ?? firstSheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const target = tags(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const sheet = xml(files.get(sheetPath));
  if (!sheet) throw new Error('Não foi possível ler a primeira aba da planilha.');
  const ssDoc = xml(files.get('xl/sharedStrings.xml'));
  const shared = ssDoc ? tags(ssDoc, 'si').map((si) => tags(si, 't').map((t) => t.textContent ?? '').join('')) : [];

  const grid: Grid = [];
  for (const row of tags(sheet, 'row')) {
    const r: string[] = [];
    for (const c of tags(row, 'c')) {
      const idx = colIndex(c.getAttribute('r') ?? 'A1');
      const t = c.getAttribute('t');
      const v = tags(c, 'v')[0]?.textContent ?? '';
      let val = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = tags(c, 't').map((x) => x.textContent ?? '').join('');
      else if (t === 'b') val = v === '1' ? 'Sim' : 'Não';
      else if (t === 'str' || t === 'e') val = v;
      else val = numberText(v);
      r[idx] = val.trim();
    }
    for (let i = 0; i < r.length; i++) if (r[i] === undefined) r[i] = '';
    if (r.some((x) => x !== '')) grid.push(r);
  }
  return grid;
}

export async function readSpreadsheet(file: File): Promise<Grid> {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (/\.xlsx$/i.test(file.name) || isZip) return parseXLSX(buf);
  if (/\.xls$/i.test(file.name)) throw new Error('Formato .xls antigo: no Excel, use "Salvar como" → Pasta de Trabalho do Excel (.xlsx) ou CSV.');
  return parseCSV(decodeText(buf));
}

// ---------------- mapeamento de colunas ----------------
export type Target =
  | 'ignorar' | 'razao_social' | 'nome_fantasia' | 'cnpj' | 'responsavel' | 'telefone' | 'whatsapp' | 'email' | 'endereco' | 'observacoes'
  | 'end_numero' | 'end_complemento' | 'end_bairro' | 'end_cidade' | 'end_uf' | 'end_cep';

export const TARGET_LABEL: Record<Target, string> = {
  ignorar: '— Ignorar coluna —',
  razao_social: 'Razão social',
  nome_fantasia: 'Nome fantasia',
  cnpj: 'CNPJ / CPF',
  responsavel: 'Responsável',
  telefone: 'Telefone',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  endereco: 'Endereço / logradouro',
  observacoes: 'Observações',
  end_numero: 'Endereço: número',
  end_complemento: 'Endereço: complemento',
  end_bairro: 'Endereço: bairro',
  end_cidade: 'Endereço: cidade',
  end_uf: 'Endereço: UF',
  end_cep: 'Endereço: CEP',
};

const SYNONYMS: [Target, string[]][] = [
  ['razao_social', ['razao social', 'razao', 'nome empresarial', 'empresa', 'cliente', 'nome do cliente', 'nome da empresa', 'denominacao']],
  ['nome_fantasia', ['nome fantasia', 'fantasia', 'titulo do estabelecimento', 'apelido']],
  ['cnpj', ['cnpj', 'cpf cnpj', 'cnpj cpf', 'cpf', 'documento', 'cnpj do cliente', 'inscricao']],
  ['responsavel', ['responsavel', 'contato', 'pessoa de contato', 'nome do contato', 'comprador', 'representante']],
  ['whatsapp', ['whatsapp', 'whats', 'whats app', 'celular', 'cel', 'telefone celular', 'zap']],
  ['telefone', ['telefone', 'fone', 'tel', 'telefone fixo', 'telefone 1', 'telefone comercial']],
  ['email', ['email', 'e mail', 'correio eletronico', 'email principal', 'e mail principal']],
  ['endereco', ['endereco', 'endereco completo', 'logradouro', 'rua', 'avenida']],
  ['end_numero', ['numero', 'n', 'no', 'nro', 'num']],
  ['end_complemento', ['complemento', 'compl']],
  ['end_bairro', ['bairro', 'distrito']],
  ['end_cidade', ['cidade', 'municipio', 'localidade']],
  ['end_uf', ['uf', 'estado']],
  ['end_cep', ['cep', 'codigo postal']],
  ['observacoes', ['observacoes', 'observacao', 'obs', 'notas', 'comentarios', 'anotacoes']],
];

/** Detecta a linha de cabeçalho (a que mais casa com nomes conhecidos entre as 5 primeiras). */
export function detectHeader(grid: Grid): number {
  let best = 0;
  let bestScore = -1;
  grid.slice(0, 5).forEach((row, i) => {
    const score = row.filter((h) => guessTarget(h) !== 'ignorar').length;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

export function guessTarget(header: string): Target {
  const h = normalizeKey(header);
  if (!h) return 'ignorar';
  for (const [t, list] of SYNONYMS) if (list.includes(h)) return t;
  for (const [t, list] of SYNONYMS) if (list.some((s) => s.length > 3 && h.includes(s))) return t;
  if (h === 'nome') return 'razao_social';
  return 'ignorar';
}

export function guessMapping(headers: string[]): Target[] {
  const used = new Set<Target>();
  return headers.map((h) => {
    const t = guessTarget(h);
    if (t === 'ignorar' || used.has(t)) return 'ignorar';
    used.add(t);
    return t;
  });
}

export interface ClientFields {
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  responsavel: string;
  telefone: string;
  whatsapp: string;
  email: string;
  endereco: string;
  observacoes: string;
}

export const emptyFields = (): ClientFields => ({ razao_social: '', nome_fantasia: '', cnpj: '', responsavel: '', telefone: '', whatsapp: '', email: '', endereco: '', observacoes: '' });

/** Corrige CNPJ/CPF numérico que perdeu zeros à esquerda no Excel. */
export function fixDocumentDigits(v: string): string {
  const d = onlyDigits(v);
  if (!d || /[a-z]/i.test(v)) return v;
  if (d.length === 12 || d.length === 13) return d.padStart(14, '0');
  if (d.length === 9 || d.length === 10) return d.padStart(11, '0');
  return v;
}

export function rowsToFields(grid: Grid, headerRow: number, mapping: Target[]): ClientFields[] {
  return grid.slice(headerRow + 1).map((row) => {
    const f = emptyFields();
    const addr: Partial<Record<Target, string>> = {};
    mapping.forEach((t, i) => {
      const v = (row[i] ?? '').trim();
      if (!v || t === 'ignorar') return;
      if (t.startsWith('end_')) addr[t] = v;
      else if (t === 'cnpj') f.cnpj = fixDocumentDigits(v);
      else f[t as keyof ClientFields] = f[t as keyof ClientFields] ? `${f[t as keyof ClientFields]} ${v}` : v;
    });
    if (Object.keys(addr).length) {
      const cidadeUf = [addr.end_cidade, addr.end_uf].filter(Boolean).join('/');
      f.endereco = [
        [f.endereco, addr.end_numero].filter(Boolean).join(', '),
        addr.end_complemento, addr.end_bairro, cidadeUf, addr.end_cep && `CEP ${addr.end_cep}`,
      ].filter(Boolean).join(' – ');
    }
    return f;
  }).filter((f) => Object.values(f).some((v) => v));
}

/** Planilha-modelo para download (CSV com BOM e ponto e vírgula, abre direto no Excel). */
export function templateCSV(): Blob {
  const head = ['Razão social', 'Nome fantasia', 'CNPJ', 'Responsável', 'Telefone', 'WhatsApp', 'E-mail', 'Endereço', 'Número', 'Bairro', 'Cidade', 'UF', 'CEP', 'Observações'];
  const ex = ['Indústria Exemplo Ltda.', 'Exemplo', '11.222.333/0001-81', 'João Silva', '(19) 3333-4444', '(19) 99999-8888', 'compras@exemplo.com.br', 'Rua das Indústrias', '100', 'Distrito Industrial', 'Limeira', 'SP', '13480-000', ''];
  const line = (r: string[]) => r.map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(';');
  return new Blob(['﻿' + [line(head), line(ex)].join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}
