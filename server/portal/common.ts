/**
 * Área do cliente — infraestrutura do servidor.
 * O service role e a chave de e-mail ficam só aqui (variáveis da Vercel), nunca no navegador.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env, HandlerInput, HandlerResult } from '../ai/common.js';

export type { Env, HandlerInput, HandlerResult };

export const err = (status: number, code: string, message: string): HandlerResult => ({ status, body: { error: { code, message } } });
export const ok = (body: unknown): HandlerResult => ({ status: 200, body });

export function header(h: HandlerInput['headers'], name: string): string | undefined {
  const v = h[name] ?? h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

export const isEmail = (s: unknown): s is string => typeof s === 'string' && s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const normEmail = (s: string) => s.trim().toLowerCase();
export const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Endereço público do app (usado nos links dos e-mails). Fixo por variável — nunca vem do cabeçalho da requisição. */
export const appUrl = (env: Env) => (env('APP_URL') || 'https://app.equilibriopreditiva.com.br').replace(/\/+$/, '');

export function adminClient(env: Env): SupabaseClient | null {
  const url = env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface Caller { id: string; role: string; nome: string; email: string }

/** Confere o token do usuário logado e devolve o perfil (equipe ativa). */
export async function staffCaller(sb: SupabaseClient, input: HandlerInput, adminOnly: boolean): Promise<Caller | HandlerResult> {
  const token = header(input.headers, 'authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return err(401, 'NAO_AUTENTICADO', 'Sessão expirada. Entre novamente.');
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return err(401, 'NAO_AUTENTICADO', 'Sessão inválida. Entre novamente.');
  const { data: p } = await sb.from('profiles').select('id, role, nome, email, ativo').eq('id', data.user.id).maybeSingle();
  if (!p?.ativo || !['admin', 'operator'].includes(p.role)) return err(403, 'SEM_PERMISSAO', 'Acesso restrito à equipe.');
  if (adminOnly && p.role !== 'admin') return err(403, 'SEM_PERMISSAO', 'Somente administradores.');
  return { id: p.id, role: p.role, nome: p.nome, email: p.email };
}

export const isResult = (x: unknown): x is HandlerResult => !!x && typeof x === 'object' && 'status' in x && 'body' in x;

// ---------------------------------------------------------------- e-mail

export const emailConfigured = (env: Env) => !!env('RESEND_API_KEY') && !!env('EMAIL_FROM');

export interface Mail { to: string; subject: string; html: string; text: string }

/** Envia pelo Resend (API HTTP, sem dependências). */
export async function sendMail(env: Env, m: Mail): Promise<{ ok: boolean; error?: string }> {
  const key = env('RESEND_API_KEY');
  const from = env('EMAIL_FROM');
  if (!key || !from) return { ok: false, error: 'E-mail não configurado no servidor.' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text, reply_to: env('EMAIL_REPLY_TO') || undefined }),
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok) return { ok: true };
    const body = await r.text().catch(() => '');
    return { ok: false, error: `Resend ${r.status}: ${body.slice(0, 200)}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function logEmail(sb: SupabaseClient, email: string, tipo: 'login' | 'convite' | 'aviso', okFlag: boolean) {
  await sb.from('portal_email_log').insert({ email, tipo, ok: okFlag }).then(() => {}, () => {});
}

export async function recentEmails(sb: SupabaseClient, email: string, tipo: string, minutes: number): Promise<number> {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const { count } = await sb.from('portal_email_log').select('id', { count: 'exact', head: true }).eq('email', email).eq('tipo', tipo).gte('created_at', since);
  return count ?? 0;
}

/**
 * Link de acesso de uso único. O e-mail aponta para uma página do app que só entra quando a pessoa
 * clica em "Entrar" — assim antivírus/filtros de e-mail que abrem links sozinhos não consomem o acesso.
 */
export async function accessLink(sb: SupabaseClient, env: Env, email: string): Promise<string | null> {
  const { data, error } = await sb.auth.admin.generateLink({ type: 'magiclink', email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) return null;
  return `${appUrl(env)}/cliente/acesso?t=${encodeURIComponent(hash)}`;
}

// ---------------------------------------------------------------- modelos de e-mail

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function layout(env: Env, title: string, bodyHtml: string, cta?: { label: string; href: string }, foot?: string): string {
  const logo = `${appUrl(env)}/icon-192.png`;
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f7f9;font-family:Arial,Helvetica,sans-serif;color:#2a3543">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f7f9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e8ecf0">
<tr><td style="background:#2a3543;padding:20px 28px"><img src="${logo}" width="36" height="36" alt="" style="vertical-align:middle;border-radius:8px"> <span style="color:#fff;font-size:16px;font-weight:bold;vertical-align:middle;margin-left:8px">Equilíbrio Preditiva</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;color:#2a3543">${esc(title)}</h1>
<div style="font-size:15px;line-height:1.6;color:#434e61">${bodyHtml}</div>
${cta ? `<p style="margin:28px 0 8px"><a href="${cta.href}" style="display:inline-block;background:#ee8131;color:#fff;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:8px;font-size:15px">${esc(cta.label)}</a></p>` : ''}
${foot ? `<p style="margin:24px 0 0;font-size:12px;color:#8796ab;line-height:1.5">${foot}</p>` : ''}
</td></tr></table>
<p style="font-size:11px;color:#8796ab;margin-top:16px">Equilíbrio Preditiva · Relatórios técnicos de balanceamento</p>
</td></tr></table></body></html>`;
}

export { esc };
