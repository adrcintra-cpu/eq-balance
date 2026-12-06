/**
 * Consulta pública de CNPJ (dados abertos da Receita Federal).
 * Fonte principal: BrasilAPI; reserva: publica.cnpj.ws. Ambas gratuitas, sem chave e com CORS liberado,
 * então a consulta é feita direto do navegador — nenhum dado do usuário passa pelo nosso servidor.
 */
import { maskPhone } from '../lib/format';

export interface CnpjData {
  razao_social: string;
  nome_fantasia: string;
  responsavel: string;
  email: string;
  telefone: string;
  /** Preenchido só quando o telefone da Receita é celular (11 dígitos, começa com 9). */
  whatsapp: string;
  endereco: string;
  situacao: string;
  fonte: 'BrasilAPI' | 'CNPJ.ws';
}

export class CnpjLookupError extends Error {
  notFound: boolean;
  constructor(message: string, notFound = false) { super(message); this.notFound = notFound; }
}

const LOWER = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o']);
const KEEP_UPPER = new Set(['ltda', 'me', 'epp', 'eireli', 's/a', 'sa', 's.a.', 'ii', 'iii', 'iv']);

/** "RUA EDUARDO SCHULZ NETTO" → "Rua Eduardo Schulz Netto". */
export function titleCase(s: string | null | undefined): string {
  if (!s) return '';
  return s.toLowerCase().trim().replace(/\s+/g, ' ').split(' ').map((w, i) => {
    if (KEEP_UPPER.has(w)) return w.toUpperCase();
    if (i > 0 && LOWER.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

const clean = (s: unknown) => (typeof s === 'string' ? s.trim() : s == null ? '' : String(s).trim());
const digits = (s: unknown) => clean(s).replace(/\D/g, '');

function fmtCep(cep: unknown): string {
  const d = digits(cep);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function formatAddress(p: {
  tipo?: unknown; logradouro?: unknown; numero?: unknown; complemento?: unknown;
  bairro?: unknown; cidade?: unknown; uf?: unknown; cep?: unknown;
}): string {
  const tipo = titleCase(clean(p.tipo));
  let rua = titleCase(clean(p.logradouro));
  if (tipo && rua && !rua.toLowerCase().startsWith(tipo.toLowerCase())) rua = `${tipo} ${rua}`;
  const num = clean(p.numero);
  const comp = titleCase(clean(p.complemento));
  const linha1 = [rua, num && num !== '0' ? num : 'S/N'].filter(Boolean).join(', ') + (comp ? ` (${comp})` : '');
  const bairro = titleCase(clean(p.bairro));
  const cidade = titleCase(clean(p.cidade));
  const uf = clean(p.uf).toUpperCase();
  const local = [cidade, uf].filter(Boolean).join('/');
  const cep = fmtCep(p.cep);
  return [rua ? linha1 : '', [bairro, local].filter(Boolean).join(', '), cep ? `CEP ${cep}` : '']
    .filter(Boolean).join(' – ');
}

function phoneParts(raw: string): { telefone: string; whatsapp: string } {
  let d = digits(raw);
  if (d.length > 11 && d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length < 10 || d.length > 11) return { telefone: '', whatsapp: '' };
  const telefone = maskPhone(d);
  const celular = d.length === 11 && d[2] === '9';
  return { telefone, whatsapp: celular ? telefone : '' };
}

/* ---------- BrasilAPI ---------- */
interface BrasilApi {
  razao_social?: string; nome_fantasia?: string; email?: string | null;
  ddd_telefone_1?: string; ddd_telefone_2?: string;
  descricao_tipo_de_logradouro?: string; logradouro?: string; numero?: string; complemento?: string;
  bairro?: string; municipio?: string; uf?: string; cep?: string;
  descricao_situacao_cadastral?: string;
  qsa?: { nome_socio?: string; qualificacao_socio?: string }[];
}

export function fromBrasilApi(j: BrasilApi): CnpjData {
  const tel = phoneParts(j.ddd_telefone_1 || j.ddd_telefone_2 || '');
  const adm = j.qsa?.find((s) => /administrador|s[óo]cio-administrador|diretor|presidente/i.test(s.qualificacao_socio ?? '')) ?? j.qsa?.[0];
  return {
    razao_social: clean(j.razao_social).toUpperCase(),
    nome_fantasia: titleCase(j.nome_fantasia),
    responsavel: titleCase(adm?.nome_socio),
    email: clean(j.email).toLowerCase(),
    ...tel,
    endereco: formatAddress({
      tipo: j.descricao_tipo_de_logradouro, logradouro: j.logradouro, numero: j.numero, complemento: j.complemento,
      bairro: j.bairro, cidade: j.municipio, uf: j.uf, cep: j.cep,
    }),
    situacao: clean(j.descricao_situacao_cadastral).toUpperCase(),
    fonte: 'BrasilAPI',
  };
}

/* ---------- publica.cnpj.ws ---------- */
interface CnpjWs {
  razao_social?: string;
  socios?: { nome?: string; qualificacao_socio?: { descricao?: string } }[];
  estabelecimento?: {
    nome_fantasia?: string; email?: string | null; ddd1?: string; telefone1?: string;
    tipo_logradouro?: string; logradouro?: string; numero?: string; complemento?: string; bairro?: string; cep?: string;
    cidade?: { nome?: string }; estado?: { sigla?: string }; situacao_cadastral?: string;
  };
}

export function fromCnpjWs(j: CnpjWs): CnpjData {
  const e = j.estabelecimento ?? {};
  const tel = phoneParts(`${clean(e.ddd1)}${clean(e.telefone1)}`);
  const adm = j.socios?.find((s) => /administrador|diretor|presidente/i.test(s.qualificacao_socio?.descricao ?? '')) ?? j.socios?.[0];
  return {
    razao_social: clean(j.razao_social).toUpperCase(),
    nome_fantasia: titleCase(e.nome_fantasia),
    responsavel: titleCase(adm?.nome),
    email: clean(e.email).toLowerCase(),
    ...tel,
    endereco: formatAddress({
      tipo: e.tipo_logradouro, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento,
      bairro: e.bairro, cidade: e.cidade?.nome, uf: e.estado?.sigla, cep: e.cep,
    }),
    situacao: clean(e.situacao_cadastral).toUpperCase(),
    fonte: 'CNPJ.ws',
  };
}

async function getJson(url: string, signal?: AbortSignal): Promise<{ status: number; body: unknown }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  signal?.addEventListener('abort', () => ctl.abort());
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    const body = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
    return { status: r.status, body };
  } finally {
    clearTimeout(t);
  }
}

/** Busca os dados do CNPJ. Lança CnpjLookupError (notFound=true quando o CNPJ não existe na Receita). */
export async function lookupCnpj(cnpj: string, signal?: AbortSignal): Promise<CnpjData> {
  const d = digits(cnpj);
  if (d.length !== 14) throw new CnpjLookupError('CNPJ incompleto.');
  let notFound = 0;
  try {
    const r = await getJson(`https://brasilapi.com.br/api/cnpj/v1/${d}`, signal);
    if (r.status === 200 && r.body) return fromBrasilApi(r.body as BrasilApi);
    if (r.status === 404 || r.status === 400) notFound++;
  } catch (e) {
    if (signal?.aborted) throw e;
  }
  try {
    const r = await getJson(`https://publica.cnpj.ws/cnpj/${d}`, signal);
    if (r.status === 200 && r.body) return fromCnpjWs(r.body as CnpjWs);
    if (r.status === 404 || r.status === 400) notFound++;
    if (r.status === 429) throw new CnpjLookupError('Muitas consultas seguidas. Aguarde 1 minuto e tente de novo.');
  } catch (e) {
    if (signal?.aborted || e instanceof CnpjLookupError) throw e;
  }
  if (notFound > 0) throw new CnpjLookupError('CNPJ não encontrado na Receita Federal.', true);
  throw new CnpjLookupError('Não foi possível consultar o CNPJ agora. Preencha manualmente.');
}
