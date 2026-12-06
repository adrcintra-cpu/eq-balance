/**
 * MODO DEMONSTRATIVO — tudo fica salvo no navegador.
 * Registros em localStorage; fotos e imagens em IndexedDB.
 */
import type { AiUsage, Client, CompanySettings, Equipment, Photo, Profile, Report, Role, VisionComponent, VisionFeedback } from '../types';
import { SEED_KNOWLEDGE } from '../vision/seedKnowledge';
import { ApprovedLockError, type DataApi, type ReportFilter } from './api';
import { DEFAULT_SETTINGS, normalizeReport } from './defaults';
import { demoSeed } from './demoSeed';
import { formatReportNumber, uid } from '../lib/format';

const K = {
  clients: 'eqb.clients',
  equipments: 'eqb.equipments',
  reports: 'eqb.reports',
  revisions: 'eqb.revisions',
  settings: 'eqb.settings',
  session: 'eqb.session',
  profiles: 'eqb.profiles',
  seeded: 'eqb.seeded.v1',
  seededV2: 'eqb.seeded.v2',
  vision: 'eqb.vision.components',
  feedback: 'eqb.vision.feedback',
  usage: 'eqb.ai.usage',
};

const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

// ---------- IndexedDB (blobs) ----------
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('eqb-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbPut(key: string, blob: Blob) {
  const db = await idb();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put(blob, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function idbGet(key: string): Promise<Blob | null> {
  const db = await idb();
  return new Promise((res, rej) => {
    const r = db.transaction('files').objectStore('files').get(key);
    r.onsuccess = () => res((r.result as Blob) ?? null);
    r.onerror = () => rej(r.error);
  });
}
async function idbDel(key: string) {
  const db = await idb();
  db.transaction('files', 'readwrite').objectStore('files').delete(key);
}
const urlCache = new Map<string, string>();

// ---------- seed ----------
function ensureSeed() {
  // configurações gravadas antes da tolerância automática: volta a regra ao padrão (50/50, não homologada)
  if (!localStorage.getItem('eqb.settings.v2')) {
    const st = read<Partial<CompanySettings>>(K.settings, {});
    delete st.regra_tolerancia; delete st.tol_p1_pct; delete st.regra_homologada;
    write(K.settings, st);
    localStorage.setItem('eqb.settings.v2', '1');
  }
  if (localStorage.getItem(K.seeded)) {
    // v2: relatório demonstrativo passa a usar tolerâncias calculadas automaticamente
    if (!localStorage.getItem(K.seededV2)) {
      const demo = demoSeed().reports[0];
      write(K.reports, read<Report[]>(K.reports, []).map((r) => (r.id === demo.id ? demo : r)));
      localStorage.setItem(K.seededV2, '1');
    }
    return;
  }
  const s = demoSeed();
  write(K.clients, s.clients);
  write(K.equipments, s.equipments);
  write(K.reports, s.reports);
  write(K.profiles, [
    { id: 'demo-admin', nome: 'Administrador (demo)', email: 'admin@demo', role: 'admin', ativo: true },
    { id: 'demo-operador', nome: 'Fabricio', email: 'operador@demo', role: 'operator', ativo: true },
  ] satisfies Profile[]);
  localStorage.setItem(K.seeded, '1');
  localStorage.setItem(K.seededV2, '1');
}

const listeners = new Set<(p: Profile | null) => void>();
const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 60));

function ensureVisionSeed() {
  if (localStorage.getItem(K.vision)) return;
  const now = new Date().toISOString();
  write(K.vision, SEED_KNOWLEDGE.map((k, i) => ({ ...k, id: `kb-${i + 1}`, fotos: [], ativo: true, created_at: now, updated_at: now })));
}

export function createDemoApi(): DataApi {
  ensureSeed();
  ensureVisionSeed();
  const profiles = () => read<Profile[]>(K.profiles, []);
  const reports = () => read<Report[]>(K.reports, []).map(normalizeReport);
  const settings = (): CompanySettings => {
    const stored = read<Partial<CompanySettings>>(K.settings, {});
    return { ...DEFAULT_SETTINGS, ...stored };
  };

  const api: DataApi = {
    mode: 'demo',

    async getSessionProfile() {
      const id = localStorage.getItem(K.session);
      return delay(profiles().find((p) => p.id === id) ?? null);
    },
    async signIn(email) {
      const p = profiles().find((x) => x.email === email) ?? profiles()[0];
      localStorage.setItem(K.session, p.id);
      listeners.forEach((l) => l(p));
      return p;
    },
    async signOut() {
      localStorage.removeItem(K.session);
      listeners.forEach((l) => l(null));
    },
    onAuthChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },

    async listClients() {
      return delay(read<Client[]>(K.clients, []).sort((a, b) => a.razao_social.localeCompare(b.razao_social)));
    },
    async getClient(id) {
      return delay(read<Client[]>(K.clients, []).find((c) => c.id === id) ?? null);
    },
    async saveClient(c) {
      const all = read<Client[]>(K.clients, []);
      const doc = (c.cnpj ?? '').replace(/\D/g, '');
      if (doc && all.some((x) => x.id !== c.id && x.cnpj.replace(/\D/g, '') === doc)) throw new Error('CNPJ/CPF já cadastrado em outro cliente.');
      const now = new Date().toISOString();
      const i = c.id ? all.findIndex((x) => x.id === c.id) : -1;
      const blank = {
        nome_fantasia: '', cnpj: '', responsavel: '', telefone: '', whatsapp: '',
        email: '', endereco: '', observacoes: '', created_at: now,
      };
      const full: Client = { ...blank, ...(i >= 0 ? all[i] : {}), ...c, id: c.id ?? uid(), updated_at: now } as Client;
      if (i >= 0) all[i] = full; else all.push(full);
      write(K.clients, all);
      return full;
    },
    async deleteClient(id) {
      if (reports().some((r) => r.client_id === id)) throw new Error('Cliente possui relatórios e não pode ser excluído.');
      write(K.clients, read<Client[]>(K.clients, []).filter((c) => c.id !== id));
      write(K.equipments, read<Equipment[]>(K.equipments, []).filter((e) => e.client_id !== id));
    },

    async listEquipments(clientId) {
      const all = read<Equipment[]>(K.equipments, []);
      return delay((clientId ? all.filter((e) => e.client_id === clientId) : all).sort((a, b) => a.identificacao.localeCompare(b.identificacao)));
    },
    async saveEquipment(e) {
      const all = read<Equipment[]>(K.equipments, []);
      const i = e.id ? all.findIndex((x) => x.id === e.id) : -1;
      const full: Equipment = {
        grupo: '', tipo_rotor: '', descricao: '', created_at: new Date().toISOString(),
        ...(i >= 0 ? all[i] : {}), ...e, id: e.id ?? uid(),
      } as Equipment;
      if (i >= 0) all[i] = full; else all.push(full);
      write(K.equipments, all);
      return full;
    },
    async deleteEquipment(id) {
      if (reports().some((r) => r.equipment_id === id)) throw new Error('Equipamento possui relatórios e não pode ser excluído.');
      write(K.equipments, read<Equipment[]>(K.equipments, []).filter((e) => e.id !== id));
    },

    async listReports(f = {}) {
      const clients = read<Client[]>(K.clients, []);
      const q = f.q?.trim().toLowerCase();
      let list = reports();
      list = list.filter((r) => (f.archived ? r.arquivado : !r.arquivado));
      if (f.status) list = list.filter((r) => r.status === f.status);
      if (f.clientId) list = list.filter((r) => r.client_id === f.clientId);
      if (f.from) list = list.filter((r) => r.data >= f.from!);
      if (f.to) list = list.filter((r) => r.data <= f.to! + 'T23:59:59');
      if (q) {
        list = list.filter((r) => {
          const c = clients.find((x) => x.id === r.client_id);
          return [r.numero, r.equipamento_ident, r.op, c?.razao_social, c?.nome_fantasia]
            .some((v) => v?.toLowerCase().includes(q));
        });
      }
      return delay(list.sort((a, b) => b.data.localeCompare(a.data)));
    },
    async getReport(id) {
      return delay(reports().find((r) => r.id === id) ?? null);
    },
    async saveReport(r) {
      const all = reports();
      const i = all.findIndex((x) => x.id === r.id);
      if (i >= 0 && all[i].status === 'aprovado') throw new ApprovedLockError();
      const now = new Date().toISOString();
      const next: Report = { ...r, updated_at: now };
      if (!next.numero) {
        const s = settings();
        next.numero = formatReportNumber(s.numero_prefixo, s.numero_proximo, s.numero_digitos);
        write(K.settings, { ...s, numero_proximo: s.numero_proximo + 1 });
      }
      if (i >= 0) all[i] = next; else all.push(next);
      write(K.reports, all);
      return next;
    },
    async setArchived(id, archived) {
      write(K.reports, reports().map((r) => (r.id === id ? { ...r, arquivado: archived } : r)));
    },
    async setReportStatus(id, status, extra = {}) {
      write(K.reports, reports().map((r) => (r.id === id ? { ...r, status, ...extra } : r)));
    },
    async deleteReport(id) {
      const r = reports().find((x) => x.id === id);
      if (r?.status === 'aprovado') throw new ApprovedLockError();
      write(K.reports, reports().filter((x) => x.id !== id));
    },
    async createRevision(id) {
      const src = reports().find((r) => r.id === id);
      if (!src) throw new Error('Relatório não encontrado.');
      const revs = read<Record<string, unknown>[]>(K.revisions, []);
      revs.push({ id: uid(), report_id: src.id, revisao: src.revisao, snapshot: src, created_at: new Date().toISOString() });
      write(K.revisions, revs);
      const now = new Date().toISOString();
      const copy: Report = {
        ...structuredClone(src), id: uid(), revisao: src.revisao + 1, parent_id: src.id,
        status: 'rascunho', data_aprovacao: null, created_at: now, updated_at: now, demonstrativo: src.demonstrativo,
        photos: src.photos.map((p) => ({ ...p })), // mesmos arquivos (imutáveis)
      };
      const all = reports();
      all.push(copy);
      write(K.reports, all);
      return copy;
    },
    async duplicateReport(id) {
      const src = reports().find((r) => r.id === id);
      if (!src) throw new Error('Relatório não encontrado.');
      const now = new Date().toISOString();
      const copy: Report = {
        ...structuredClone(src), id: uid(), numero: '', revisao: 0, parent_id: null, status: 'rascunho',
        data: now, data_aprovacao: null, created_at: now, updated_at: now, photos: [], demonstrativo: false,
        p1: { ...src.p1, inicial: null, ang_inicial: null, final: null, ang_final: null },
        p2: { ...src.p2, inicial: null, ang_inicial: null, final: null, ang_final: null },
      };
      return api.saveReport(copy);
    },
    async listRevisions(id) {
      const all = reports();
      const chain: Report[] = [];
      let cur = all.find((r) => r.id === id);
      while (cur?.parent_id) {
        cur = all.find((r) => r.id === cur!.parent_id);
        if (cur) chain.push(cur);
      }
      const children = all.filter((r) => r.parent_id === id);
      return [...chain, ...children].map((r) => ({ id: r.id, revisao: r.revisao, created_at: r.created_at, status: r.status }));
    },

    async uploadPhoto(reportId, photoId, blob) {
      const key = `${reportId}/${photoId}.jpg`;
      await idbPut(key, blob);
      return key;
    },
    async photoUrl(p) {
      if (urlCache.has(p.path)) return urlCache.get(p.path)!;
      const b = await idbGet(p.path);
      if (!b) return '';
      const u = URL.createObjectURL(b);
      urlCache.set(p.path, u);
      return u;
    },
    async deletePhotoFile(path) {
      // arquivos podem estar referenciados por revisões; só remove se nenhum relatório usa
      if (reports().some((r) => r.photos.some((p) => p.path === path))) return;
      await idbDel(path);
    },

    async getSettings() {
      return delay(settings());
    },
    async saveSettings(s) {
      write(K.settings, s);
      return s;
    },
    async uploadBranding(kind, file) {
      const key = `branding/${kind}-${uid()}`;
      await idbPut(key, file);
      return key;
    },
    async brandingUrl(ref) {
      if (!ref) return null;
      return api.photoUrl({ path: ref } as Photo);
    },

    async listProfiles() {
      return delay(profiles());
    },
    async setRole(id: string, role: Role) {
      write(K.profiles, profiles().map((p) => (p.id === id ? { ...p, role } : p)));
    },
    async setActive(id: string, ativo: boolean) {
      write(K.profiles, profiles().map((p) => (p.id === id ? { ...p, ativo } : p)));
    },

    // ---------- EQ Vision ----------
    async getAccessToken() {
      return null;
    },
    async listVisionComponents(includeInactive) {
      const all = read<VisionComponent[]>(K.vision, []);
      return delay((includeInactive ? all : all.filter((c) => c.ativo)).sort((a, b) => a.nome.localeCompare(b.nome)));
    },
    async saveVisionComponent(c) {
      const all = read<VisionComponent[]>(K.vision, []);
      const now = new Date().toISOString();
      const i = c.id ? all.findIndex((x) => x.id === c.id) : -1;
      const blank = { aliases: [], categoria: 'Outro componente rotativo', descricao: '', caracteristicas: '', balanceamento_usual: '', fotos: [], ativo: true, created_at: now };
      const full = { ...blank, ...(i >= 0 ? all[i] : {}), ...c, id: c.id ?? uid(), updated_at: now } as VisionComponent;
      if (i >= 0) all[i] = full; else all.push(full);
      write(K.vision, all);
      return full;
    },
    async deleteVisionComponent(id) {
      write(K.vision, read<VisionComponent[]>(K.vision, []).filter((c) => c.id !== id));
    },
    async uploadVisionRef(componentId, blob) {
      const key = `vision-kb/${componentId}/${uid()}.jpg`;
      await idbPut(key, blob);
      return key;
    },
    async visionRefUrl(path) {
      return api.photoUrl({ path } as Photo);
    },
    async saveVisionFeedback(f) {
      const all = read<VisionFeedback[]>(K.feedback, []);
      all.unshift({ ...f, id: uid(), validado: false, created_by: localStorage.getItem(K.session), created_at: new Date().toISOString() });
      write(K.feedback, all.slice(0, 500));
    },
    async listVisionFeedback() {
      return delay(read<VisionFeedback[]>(K.feedback, []));
    },
    async updateVisionFeedback(id, patch) {
      write(K.feedback, read<VisionFeedback[]>(K.feedback, []).map((f) => (f.id === id ? { ...f, ...patch } : f)));
    },
    async listAiUsage() {
      return delay(read<AiUsage[]>(K.usage, []));
    },
    async logAiUsageLocal(u) {
      const all = read<AiUsage[]>(K.usage, []);
      all.unshift({ ...u, id: uid(), user_id: localStorage.getItem(K.session), created_at: new Date().toISOString() });
      write(K.usage, all.slice(0, 500));
    },
  };
  return api;
}

export type { ReportFilter };
