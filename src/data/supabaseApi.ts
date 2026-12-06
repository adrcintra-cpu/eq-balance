/**
 * Implementação Supabase. Usa apenas a chave pública (anon) — toda a
 * segurança está nas políticas RLS e triggers das migrations.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AiUsage, Client, CompanySettings, Equipment, Photo, PlaneMeasure, Profile, Report, Role, VisionComponent, VisionFeedback } from '../types';
import { ApprovedLockError, type DataApi } from './api';
import { DEFAULT_SETTINGS } from './defaults';
import { uid } from '../lib/format';

const PHOTO_BUCKET = 'report-photos';
const BRAND_BUCKET = 'branding';
const VISION_BUCKET = 'vision-kb';

type Row = Record<string, any>;

const REPORT_COLS = [
  'id', 'numero', 'revisao', 'parent_id', 'op', 'client_id', 'equipment_id', 'data', 'operador',
  'equipamento_ident', 'grupo', 'tipo_rotor', 'descricao_servico', 'rpm_trabalho', 'rpm_ensaio', 'peso_kg',
  'potencia_cv', 'grau_g', 'tipo_balanceamento', 'observacoes', 'recomendacoes', 'norma', 'resp_execucao',
  'resp_conferencia', 'data_aprovacao', 'status', 'arquivado', 'demonstrativo',
  'tol_regra', 'tol_p1_pct', 'tol_homologada', 'u_residual',
  'fabricante', 'modelo', 'numero_serie', 'descricao_componente', 'identificacao_ia',
] as const;

const SELECT_REPORT = '*, report_measurements(*), rotor_geometries(*), report_photos(*)';

function rowToReport(r: Row): Report {
  const m = (plano: string): PlaneMeasure => {
    const x = (r.report_measurements ?? []).find((y: Row) => y.plano === plano) ?? {};
    return {
      inicial: x.inicial ?? null, ang_inicial: x.ang_inicial ?? null, final: x.final ?? null,
      ang_final: x.ang_final ?? null, tolerancia: x.tolerancia ?? null,
      tolerancia_calc: x.tolerancia_calc ?? null, tolerancia_manual: !!x.tolerancia_manual,
      justificativa: x.justificativa ?? '', ajustado_por: x.ajustado_por ?? null, ajustado_em: x.ajustado_em ?? null,
    };
  };
  const g = (Array.isArray(r.rotor_geometries) ? r.rotor_geometries[0] : r.rotor_geometries) ?? {};
  const photos: Photo[] = (r.report_photos ?? [])
    .map((p: Row) => ({ id: p.id, path: p.storage_path, legenda: p.legenda ?? '', ordem: p.ordem, principal: p.principal, width: p.width ?? 0, height: p.height ?? 0 }))
    .sort((a: Photo, b: Photo) => a.ordem - b.ordem);
  const out: Row = {};
  REPORT_COLS.forEach((c) => (out[c] = r[c]));
  return {
    ...(out as Report),
    numero: r.numero ?? '',
    fabricante: r.fabricante ?? '', modelo: r.modelo ?? '', numero_serie: r.numero_serie ?? '',
    descricao_componente: r.descricao_componente ?? '', identificacao_ia: r.identificacao_ia ?? null,
    geometria: g.configuracao ?? 'entre_mancais',
    dist_a: g.dist_a ?? null, dist_b: g.dist_b ?? null, dist_c: g.dist_c ?? null,
    raio_p1: g.raio_p1 ?? null, raio_p2: g.raio_p2 ?? null,
    p1: m('P1'), p2: m('P2'), photos,
    created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at,
  };
}

function fail(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (error.message?.includes('APROVADO_BLOQUEADO')) throw new ApprovedLockError();
  throw new Error(error.message);
}

export function createSupabaseApi(url: string, key: string): DataApi {
  const sb: SupabaseClient = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  const signedCache = new Map<string, { url: string; exp: number }>();

  async function profileFor(userId: string): Promise<Profile | null> {
    const { data } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
    return (data as Profile) ?? null;
  }

  async function signed(bucket: string, path: string) {
    const k = bucket + path;
    const c = signedCache.get(k);
    if (c && c.exp > Date.now()) return c.url;
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
    if (error || !data) return '';
    signedCache.set(k, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
    return data.signedUrl;
  }

  const api: DataApi = {
    mode: 'supabase',
    raw: sb,

    async getSessionProfile() {
      const { data } = await sb.auth.getSession();
      return data.session ? profileFor(data.session.user.id) : null;
    },
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha inválidos.' : error.message);
      const p = await profileFor(data.user.id);
      if (!p) throw new Error('Perfil não encontrado.');
      if (!p.ativo) {
        await sb.auth.signOut();
        throw new Error('Seu acesso ainda não foi liberado (ou foi bloqueado). Peça ao administrador para liberar em Configurações → Usuários.');
      }
      return p;
    },
    async signOut() {
      await sb.auth.signOut();
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(async (_e, session) => cb(session ? await profileFor(session.user.id) : null));
      return () => data.subscription.unsubscribe();
    },

    async listClients() {
      const { data, error } = await sb.from('clients').select('*').order('razao_social');
      fail(error);
      return data as Client[];
    },
    async getClient(id) {
      const { data, error } = await sb.from('clients').select('*').eq('id', id).maybeSingle();
      fail(error);
      return data as Client | null;
    },
    async saveClient(c) {
      const { data, error } = await sb.from('clients').upsert(c).select().single();
      if (error?.code === '23505') throw new Error('CNPJ/CPF já cadastrado em outro cliente.');
      fail(error);
      return data as Client;
    },
    async deleteClient(id) {
      const { error } = await sb.from('clients').delete().eq('id', id);
      if (error?.code === '23503') throw new Error('Cliente possui relatórios e não pode ser excluído.');
      fail(error);
    },

    async listEquipments(clientId) {
      let q = sb.from('equipments').select('*').order('identificacao');
      if (clientId) q = q.eq('client_id', clientId);
      const { data, error } = await q;
      fail(error);
      return data as Equipment[];
    },
    async saveEquipment(e) {
      const { data, error } = await sb.from('equipments').upsert(e).select().single();
      fail(error);
      return data as Equipment;
    },
    async deleteEquipment(id) {
      const { error } = await sb.from('equipments').delete().eq('id', id);
      if (error?.code === '23503') throw new Error('Equipamento possui relatórios e não pode ser excluído.');
      fail(error);
    },

    async listReports(f = {}) {
      let q = sb.from('reports').select(SELECT_REPORT + ', clients(razao_social, nome_fantasia)').eq('arquivado', !!f.archived).order('data', { ascending: false });
      if (f.status) q = q.eq('status', f.status);
      if (f.clientId) q = q.eq('client_id', f.clientId);
      if (f.from) q = q.gte('data', f.from);
      if (f.to) q = q.lte('data', f.to + 'T23:59:59');
      const { data, error } = await q;
      fail(error);
      let rows = data as Row[];
      const s = f.q?.trim().toLowerCase();
      if (s) {
        rows = rows.filter((r) =>
          [r.numero, r.equipamento_ident, r.op, r.clients?.razao_social, r.clients?.nome_fantasia].some((v: string) => v?.toLowerCase().includes(s)),
        );
      }
      return rows.map(rowToReport);
    },
    async getReport(id) {
      const { data, error } = await sb.from('reports').select(SELECT_REPORT).eq('id', id).maybeSingle();
      fail(error);
      return data ? rowToReport(data) : null;
    },
    async saveReport(r) {
      const row: Row = {};
      REPORT_COLS.forEach((c) => (row[c] = (r as any)[c]));
      if (!row.numero) delete row.numero; // trigger gera o número
      // aprovação é gravada por último: com status "aprovado" o banco bloqueia as tabelas filhas
      const finalStatus = r.status;
      const twoStep = finalStatus === 'aprovado';
      if (twoStep) row.status = 'aguardando';
      const { data, error } = await sb.from('reports').upsert(row).select('id').single();
      fail(error);
      const id = (data as Row).id as string;
      const meas = (['P1', 'P2'] as const).map((plano) => ({ report_id: id, plano, ...(plano === 'P1' ? r.p1 : r.p2) }));
      fail((await sb.from('report_measurements').upsert(meas, { onConflict: 'report_id,plano' })).error);
      fail((await sb.from('rotor_geometries').upsert({
        report_id: id, configuracao: r.geometria, dist_a: r.dist_a, dist_b: r.dist_b, dist_c: r.dist_c, raio_p1: r.raio_p1, raio_p2: r.raio_p2,
      }, { onConflict: 'report_id' })).error);
      // fotos: substitui o conjunto
      const keep = r.photos.map((p) => p.id);
      const del = sb.from('report_photos').delete().eq('report_id', id);
      fail((await (keep.length ? del.not('id', 'in', `(${keep.join(',')})`) : del)).error);
      if (r.photos.length) {
        fail((await sb.from('report_photos').upsert(r.photos.map((p) => ({
          id: p.id, report_id: id, storage_path: p.path, legenda: p.legenda, ordem: p.ordem, principal: p.principal, width: p.width, height: p.height,
        })))).error);
      }
      if (twoStep) fail((await sb.from('reports').update({ status: finalStatus }).eq('id', id)).error);
      return (await api.getReport(id))!;
    },
    async setArchived(id, archived) {
      fail((await sb.from('reports').update({ arquivado: archived }).eq('id', id)).error);
    },
    async deleteReport(id) {
      fail((await sb.from('reports').delete().eq('id', id)).error);
    },
    async createRevision(id) {
      const { data, error } = await sb.rpc('create_report_revision', { p_report_id: id });
      fail(error);
      return (await api.getReport(data as string))!;
    },
    async duplicateReport(id) {
      const src = await api.getReport(id);
      if (!src) throw new Error('Relatório não encontrado.');
      const now = new Date().toISOString();
      return api.saveReport({
        ...src, id: uid(), numero: '', revisao: 0, parent_id: null, status: 'rascunho', data: now, data_aprovacao: null,
        photos: [], demonstrativo: false,
        p1: { ...src.p1, inicial: null, ang_inicial: null, final: null, ang_final: null },
        p2: { ...src.p2, inicial: null, ang_inicial: null, final: null, ang_final: null },
      });
    },
    async listRevisions(id) {
      const { data, error } = await sb.rpc('report_revision_chain', { p_report_id: id });
      fail(error);
      return (data ?? []) as { id: string; revisao: number; created_at: string; status: string }[];
    },

    async uploadPhoto(reportId, photoId, blob) {
      const path = `${reportId}/${photoId}.jpg`;
      const { error } = await sb.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      fail(error);
      return path;
    },
    async photoUrl(p) {
      return signed(PHOTO_BUCKET, p.path);
    },
    async deletePhotoFile(path) {
      // arquivo só é removido se nenhum relatório (ou revisão) ainda o referencia
      const { count } = await sb.from('report_photos').select('id', { count: 'exact', head: true }).eq('storage_path', path);
      if (!count) await sb.storage.from(PHOTO_BUCKET).remove([path]);
    },

    async getSettings() {
      const { data, error } = await sb.from('company_settings').select('*').eq('id', 1).maybeSingle();
      fail(error);
      return { ...DEFAULT_SETTINGS, ...(data ?? {}) } as CompanySettings;
    },
    async saveSettings(s) {
      const { data, error } = await sb.from('company_settings').update(s).eq('id', 1).select().single();
      fail(error);
      return { ...DEFAULT_SETTINGS, ...data } as CompanySettings;
    },
    async uploadBranding(kind, file) {
      const ext = file.type.includes('svg') ? 'svg' : file.type.includes('png') ? 'png' : 'jpg';
      const path = `${kind}-${uid()}.${ext}`;
      fail((await sb.storage.from(BRAND_BUCKET).upload(path, file, { contentType: file.type })).error);
      return path;
    },
    async brandingUrl(ref) {
      if (!ref) return null;
      if (ref.startsWith('data:') || ref.startsWith('/')) return ref;
      return signed(BRAND_BUCKET, ref);
    },

    async listProfiles() {
      const { data, error } = await sb.from('profiles').select('*').order('nome');
      fail(error);
      return data as Profile[];
    },
    async setRole(id, role: Role) {
      fail((await sb.from('profiles').update({ role }).eq('id', id)).error);
    },
    async setReportStatus(id, status, extra = {}) {
      fail((await sb.from('reports').update({ status, ...extra }).eq('id', id)).error);
    },
    async setActive(id, ativo) {
      fail((await sb.from('profiles').update({ ativo }).eq('id', id)).error);
    },

    // ---------- EQ Vision ----------
    async getAccessToken() {
      const { data } = await sb.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async listVisionComponents(includeInactive) {
      let q = sb.from('vision_components').select('*').order('nome');
      if (!includeInactive) q = q.eq('ativo', true);
      const { data, error } = await q;
      fail(error);
      return data as VisionComponent[];
    },
    async saveVisionComponent(c) {
      const { data, error } = await sb.from('vision_components').upsert(c).select().single();
      fail(error);
      return data as VisionComponent;
    },
    async deleteVisionComponent(id) {
      fail((await sb.from('vision_components').delete().eq('id', id)).error);
    },
    async uploadVisionRef(componentId, blob) {
      const path = `${componentId}/${uid()}.jpg`;
      fail((await sb.storage.from(VISION_BUCKET).upload(path, blob, { contentType: 'image/jpeg' })).error);
      return path;
    },
    async visionRefUrl(path) {
      return signed(VISION_BUCKET, path);
    },
    async saveVisionFeedback(f) {
      fail((await sb.from('vision_feedback').insert(f)).error);
    },
    async listVisionFeedback() {
      const { data, error } = await sb.from('vision_feedback').select('*').order('created_at', { ascending: false }).limit(200);
      fail(error);
      return data as VisionFeedback[];
    },
    async updateVisionFeedback(id, patch) {
      fail((await sb.from('vision_feedback').update(patch).eq('id', id)).error);
    },
    async listAiUsage() {
      const { data, error } = await sb.from('ai_usage').select('*').order('created_at', { ascending: false }).limit(500);
      fail(error);
      return data as AiUsage[];
    },
    async logAiUsageLocal() {
      /* em produção o servidor registra o consumo */
    },
  };
  return api;
}
