/**
 * Infraestrutura comum dos endpoints de IA (EQ Vision e importação de clientes):
 * configuração do provedor, autenticação Supabase, limite por hora e registro de consumo.
 * A chave do provedor e o service role ficam apenas no servidor.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { defaultModel, type ProviderConfig } from './providers.js';

export type Env = (key: string) => string | undefined;

export interface HandlerInput {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export interface HandlerResult {
  status: number;
  body: unknown;
}

export interface HandlerOptions {
  /** Permite uso sem Supabase (somente servidor local de desenvolvimento, modo demonstrativo). */
  allowDemo?: boolean;
}

export type Recurso = 'eq_vision' | 'clientes';

export interface AiContext {
  cfg: ProviderConfig;
  sb: SupabaseClient | null;
  userId: string;
  log: (status: 'ok' | 'erro', items: number, inTok: number | null, outTok: number | null, message?: string) => Promise<void>;
}

const memoryHits = new Map<string, number[]>();

export const err = (status: number, code: string, message: string): HandlerResult => ({ status, body: { error: { code, message } } });

function header(h: HandlerInput['headers'], name: string): string | undefined {
  const v = h[name] ?? h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

export function isResult(x: AiContext | HandlerResult): x is HandlerResult {
  return 'status' in x;
}

export async function prepareAi(
  input: HandlerInput,
  env: Env,
  opts: HandlerOptions,
  recurso: Recurso,
  limitPerHour: number,
): Promise<AiContext | HandlerResult> {
  if (input.method !== 'POST') return err(405, 'METODO', 'Use POST.');

  const provider = (env('VISION_PROVIDER') ?? 'openai').toLowerCase() === 'anthropic' ? 'anthropic' : 'openai';
  const apiKey = env('VISION_API_KEY');
  if (!apiKey) return err(503, 'IA_INDISPONIVEL', 'IA não configurada no servidor (VISION_API_KEY). Prossiga com o preenchimento manual.');
  const cfg: ProviderConfig = {
    provider,
    apiKey,
    model: env('VISION_MODEL') || defaultModel(provider),
    timeoutMs: Number(env('VISION_TIMEOUT_MS') ?? 90000),
  };

  // ---------- autenticação ----------
  const sbUrl = env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  let sb: SupabaseClient | null = null;
  let userId = 'demo';
  if (sbUrl && serviceKey) {
    sb = createClient(sbUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = header(input.headers, 'authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return err(401, 'NAO_AUTENTICADO', 'Sessão expirada. Entre novamente.');
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user) return err(401, 'NAO_AUTENTICADO', 'Sessão inválida. Entre novamente.');
    const { data: prof } = await sb.from('profiles').select('ativo').eq('id', data.user.id).maybeSingle();
    if (!prof?.ativo) return err(403, 'SEM_PERMISSAO', 'Usuário inativo.');
    userId = data.user.id;
  } else if (!opts.allowDemo) {
    return err(503, 'CONFIG', 'Servidor sem SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY. IA indisponível.');
  }

  // ---------- controle de requisições (por usuário, por recurso) ----------
  const since = Date.now() - 3600_000;
  if (sb) {
    const { count } = await sb.from('ai_usage').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('recurso', recurso).gte('created_at', new Date(since).toISOString());
    if ((count ?? 0) >= limitPerHour) return err(429, 'LIMITE', `Limite de ${limitPerHour} análises por hora atingido. Tente mais tarde ou preencha manualmente.`);
  } else {
    const key = `${userId}:${recurso}`;
    const hits = (memoryHits.get(key) ?? []).filter((t) => t > since);
    if (hits.length >= limitPerHour) return err(429, 'LIMITE', `Limite de ${limitPerHour} análises por hora atingido.`);
    hits.push(Date.now());
    memoryHits.set(key, hits);
  }

  const t0 = Date.now();
  const log: AiContext['log'] = async (status, items, inTok, outTok, message) => {
    const row = {
      user_id: sb ? userId : null, recurso, provider: cfg.provider, model: cfg.model, images: items,
      input_tokens: inTok, output_tokens: outTok, latency_ms: Date.now() - t0, status, error: message?.slice(0, 500) ?? null,
    };
    if (sb) await sb.from('ai_usage').insert(row).then(() => {}, () => {});
    else console.info('[IA] uso', row);
  };

  return { cfg, sb, userId, log };
}

// ---------- validação de arquivos ----------
const MIME_IMG = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function bytesOfBase64(b64: string): number {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** Confere a assinatura binária (magic bytes) com o tipo declarado. */
export function signatureMatches(b64: string, mime: string): boolean {
  const head = typeof atob === 'function' ? atob(b64.slice(0, 24)) : Buffer.from(b64.slice(0, 24), 'base64').toString('binary');
  const b = (i: number) => head.charCodeAt(i);
  if (mime === 'image/jpeg') return b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff;
  if (mime === 'image/png') return b(0) === 0x89 && head.slice(1, 4) === 'PNG';
  if (mime === 'image/webp') return head.slice(0, 4) === 'RIFF' && head.slice(8, 12) === 'WEBP';
  if (mime === 'application/pdf') return head.slice(0, 5) === '%PDF-';
  return false;
}

export function isBase64(s: string): boolean {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(s.slice(0, 2000)) && s.length % 4 === 0;
}

export function isImageMime(m: unknown): m is 'image/jpeg' | 'image/png' | 'image/webp' {
  return typeof m === 'string' && MIME_IMG.has(m);
}
