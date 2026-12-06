import type { AiUsage, Client, CompanySettings, Equipment, Photo, Profile, Report, Role, VisionComponent, VisionFeedback } from '../types';

export interface ReportFilter {
  q?: string;
  status?: string;
  from?: string;
  to?: string;
  archived?: boolean;
  clientId?: string;
}

/** Contrato único: implementado pelo modo demonstrativo e pelo Supabase. */
export interface DataApi {
  mode: 'demo' | 'supabase';
  /** cliente Supabase compartilhado (área do cliente); ausente no modo demonstrativo */
  raw?: unknown;

  // autenticação
  getSessionProfile(): Promise<Profile | null>;
  signIn(email: string, password: string): Promise<Profile>;
  signOut(): Promise<void>;
  onAuthChange(cb: (p: Profile | null) => void): () => void;

  // clientes
  listClients(): Promise<Client[]>;
  getClient(id: string): Promise<Client | null>;
  saveClient(c: Partial<Client> & { razao_social: string }): Promise<Client>;
  deleteClient(id: string): Promise<void>;

  // equipamentos
  listEquipments(clientId?: string): Promise<Equipment[]>;
  saveEquipment(e: Partial<Equipment> & { client_id: string; identificacao: string }): Promise<Equipment>;
  deleteEquipment(id: string): Promise<void>;

  // relatórios
  listReports(f?: ReportFilter): Promise<Report[]>;
  getReport(id: string): Promise<Report | null>;
  /** Cria (gerando número) ou atualiza. Recusa alterações em relatório aprovado. */
  saveReport(r: Report): Promise<Report>;
  setArchived(id: string, archived: boolean): Promise<void>;
  deleteReport(id: string): Promise<void>;
  /** Copia um relatório aprovado como nova revisão (rascunho), preservando o original. */
  createRevision(id: string): Promise<Report>;
  duplicateReport(id: string): Promise<Report>;
  listRevisions(id: string): Promise<{ id: string; revisao: number; created_at: string; status: string }[]>;

  // fotos
  uploadPhoto(reportId: string, photoId: string, blob: Blob): Promise<string>;
  photoUrl(p: Photo): Promise<string>;
  deletePhotoFile(path: string): Promise<void>;

  // configurações
  getSettings(): Promise<CompanySettings>;
  saveSettings(s: CompanySettings): Promise<CompanySettings>;
  uploadBranding(kind: 'logo' | 'timbrado', file: Blob): Promise<string>;
  brandingUrl(ref: string | null): Promise<string | null>;

  // usuários
  listProfiles(): Promise<Profile[]>;
  setRole(id: string, role: Role): Promise<void>;
  setActive(id: string, ativo: boolean): Promise<void>;
  /** aprovação/reprovação pela seção Aprovações (somente administrador; o banco confere) */
  setReportStatus(id: string, status: Report['status'], extra?: Partial<Pick<Report, 'data_aprovacao' | 'resp_conferencia'>>): Promise<void>;

  // EQ Vision
  /** token para o endpoint do servidor (null no modo demonstrativo) */
  getAccessToken(): Promise<string | null>;
  listVisionComponents(includeInactive?: boolean): Promise<VisionComponent[]>;
  saveVisionComponent(c: Partial<VisionComponent> & { nome: string }): Promise<VisionComponent>;
  deleteVisionComponent(id: string): Promise<void>;
  uploadVisionRef(componentId: string, blob: Blob): Promise<string>;
  visionRefUrl(path: string): Promise<string>;
  saveVisionFeedback(f: Omit<VisionFeedback, 'id' | 'created_at' | 'created_by' | 'validado'>): Promise<void>;
  listVisionFeedback(): Promise<VisionFeedback[]>;
  updateVisionFeedback(id: string, patch: Partial<Pick<VisionFeedback, 'nome_confirmado' | 'categoria' | 'tipo_rotor' | 'observacao' | 'validado' | 'component_id'>>): Promise<void>;
  listAiUsage(): Promise<AiUsage[]>;
  /** modo demonstrativo: registra localmente o consumo devolvido pelo servidor */
  logAiUsageLocal(u: Omit<AiUsage, 'id' | 'created_at' | 'user_id'>): Promise<void>;
}

export class ApprovedLockError extends Error {
  constructor() {
    super('Relatório aprovado não pode ser alterado. Crie uma nova revisão.');
  }
}
