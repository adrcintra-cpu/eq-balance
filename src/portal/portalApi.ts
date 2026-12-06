/**
 * Área do cliente — acesso a dados.
 * Clientes só leem pelas funções portal_* do banco (relatórios aprovados da própria empresa).
 * A equipe usa as mesmas funções para pré-visualizar e as tabelas client_users/report_pdfs para gerenciar.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { api } from '../data';
import { generateReportPdf } from '../pdf/generate';

const PDF_BUCKET = 'report-pdfs';

export function sbClient(): SupabaseClient | null {
  return (api.raw as SupabaseClient | undefined) ?? null;
}
function need(): SupabaseClient {
  const sb = sbClient();
  if (!sb) throw new Error('A área do cliente funciona somente com o banco de dados conectado (fora do modo demonstrativo).');
  return sb;
}

export interface PortalContext {
  nome: string;
  email: string;
  equipe: boolean;
  empresas: { id: string; razao_social: string; nome_fantasia: string }[];
}

export interface PortalReport {
  id: string; client_id: string; empresa: string; numero: string; revisao: number; data: string; data_aprovacao: string | null;
  equipment_id: string | null; equipamento: string; grupo: string; tipo_rotor: string; tipo_balanceamento: string; descricao_servico: string;
  rpm_trabalho: number | null; peso_kg: number | null; grau_g: number | null;
  p1_inicial: number | null; p1_final: number | null; p1_tolerancia: number | null;
  p2_inicial: number | null; p2_final: number | null; p2_tolerancia: number | null;
  pdf_path: string; file_name: string; publicado_em: string; substituido: boolean;
}

export interface ClientAccess {
  user_id: string; client_id: string; nome: string; email: string; ativo: boolean; created_at: string; ultimo_acesso: string | null;
}

export interface Publication {
  report_id: string; path: string; file_name: string; created_at: string; notificado_em: string | null; notificados: number;
}

const msg = (e: { message: string } | null) => { if (e) throw new Error(e.message.includes('Não autorizado') ? 'Acesso não autorizado.' : e.message); };

async function token(): Promise<string> {
  const { data } = await need().auth.getSession();
  if (!data.session) throw new Error('Sessão expirada. Entre novamente.');
  return data.session.access_token;
}

async function post<T>(path: string, body: unknown, auth: boolean): Promise<T> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${await token()}` } : {}) },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error?.message ?? `Erro ${r.status}`);
  return j as T;
}

// ---------------------------------------------------------------- login do cliente

export async function requestLoginLink(email: string): Promise<string> {
  const j = await post<{ message: string }>('/api/portal/login', { email }, false);
  return j.message;
}

export async function verifyAccess(tokenHash: string): Promise<void> {
  const { error } = await need().auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
  if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'Este link já foi usado ou expirou. Peça um novo link.' : error.message);
}

// ---------------------------------------------------------------- leitura (cliente e pré-visualização da equipe)

export async function portalContext(): Promise<PortalContext> {
  const { data, error } = await need().rpc('portal_context');
  msg(error);
  return data as PortalContext;
}

export async function portalReports(clientId?: string): Promise<PortalReport[]> {
  const { data, error } = await need().rpc('portal_reports', { p_client_id: clientId ?? null });
  msg(error);
  return (data ?? []) as PortalReport[];
}

export async function pdfUrl(rep: Pick<PortalReport, 'pdf_path' | 'file_name'>, download = false): Promise<string> {
  const { data, error } = await need().storage.from(PDF_BUCKET).createSignedUrl(rep.pdf_path, 600, download ? { download: rep.file_name || true } : undefined);
  msg(error);
  return data!.signedUrl;
}

export async function pdfBlob(rep: Pick<PortalReport, 'pdf_path'>): Promise<Blob> {
  const { data, error } = await need().storage.from(PDF_BUCKET).download(rep.pdf_path);
  msg(error);
  return data!;
}

// ---------------------------------------------------------------- gestão (equipe)

export async function listAccess(clientId: string): Promise<ClientAccess[]> {
  const { data, error } = await need().from('client_users').select('*').eq('client_id', clientId).order('created_at');
  msg(error);
  return (data ?? []) as ClientAccess[];
}

export async function inviteContact(clientId: string, email: string, nome: string, enviar: boolean, link = false) {
  return post<{ ok: boolean; emailed: boolean; email_configurado: boolean; link: string | null }>(
    '/api/portal/invite', { client_id: clientId, email, nome, enviar, link }, true);
}

export async function setAccessActive(a: ClientAccess, ativo: boolean) {
  msg((await need().from('client_users').update({ ativo }).eq('user_id', a.user_id).eq('client_id', a.client_id)).error);
}

export async function removeAccess(a: ClientAccess) {
  msg((await need().from('client_users').delete().eq('user_id', a.user_id).eq('client_id', a.client_id)).error);
}

export async function getPublication(reportId: string): Promise<Publication | null> {
  const sb = sbClient();
  if (!sb) return null;
  const { data } = await sb.from('report_pdfs').select('*').eq('report_id', reportId).maybeSingle();
  return (data as Publication) ?? null;
}

/**
 * Publica o relatório aprovado na área do cliente: gera o PDF (o mesmo do botão Baixar),
 * guarda uma cópia fixa e avisa os contatos do cliente por e-mail.
 */
export async function publishReport(reportId: string, opts: { notify?: boolean } = {}): Promise<{ avisados: number; emailConfigurado: boolean }> {
  const sb = need();
  const existing = await getPublication(reportId);
  if (!existing) {
    const { blob, fileName, report } = await generateReportPdf(reportId);
    if (report.status !== 'aprovado') throw new Error('Somente relatórios aprovados vão para a área do cliente.');
    if (!report.client_id) throw new Error('Relatório sem cliente.');
    const path = `${report.client_id}/${report.id}.pdf`;
    const up = await sb.storage.from(PDF_BUCKET).upload(path, blob, { contentType: 'application/pdf', upsert: false });
    if (up.error && !/exists|duplicate/i.test(up.error.message)) throw new Error(up.error.message);
    msg((await sb.from('report_pdfs').insert({ report_id: report.id, path, file_name: fileName, bytes: blob.size, client_id: report.client_id })).error);
  }
  if (opts.notify === false) return { avisados: 0, emailConfigurado: true };
  try {
    const j = await post<{ enviados: number; email_configurado?: boolean; ja_avisado?: boolean }>('/api/portal/notify', { report_id: reportId }, true);
    return { avisados: j.enviados, emailConfigurado: j.email_configurado !== false };
  } catch {
    return { avisados: 0, emailConfigurado: true };
  }
}
