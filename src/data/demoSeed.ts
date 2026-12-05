import type { Client, Equipment, Report } from '../types';
import { DEFAULT_SETTINGS, applyAutoTolerances, emptyPlane, newReport } from './defaults';

/**
 * Relatório demonstrativo baseado no protocolo de balanceamento anexado
 * (Sillman / Fancoil 28). DADOS DEMONSTRATIVOS. As tolerâncias são as
 * calculadas automaticamente pelo sistema (não foram ajustadas para
 * coincidir com os 1,4 g registrados no protocolo original).
 */
export function demoSeed(): { clients: Client[]; equipments: Equipment[]; reports: Report[] } {
  const now = new Date();
  const iso = now.toISOString();
  const client: Client = {
    id: 'demo-client-sillman',
    razao_social: 'Sillman (demonstrativo)',
    nome_fantasia: 'Sillman',
    cnpj: '',
    responsavel: '',
    telefone: '',
    whatsapp: '',
    email: '',
    endereco: '',
    observacoes: 'Cliente demonstrativo criado a partir do protocolo anexado.',
    created_at: iso,
    updated_at: iso,
  };
  const eq: Equipment = {
    id: 'demo-eq-fancoil28',
    client_id: client.id,
    identificacao: 'Fancoil 28',
    grupo: 'Exaustor',
    tipo_rotor: 'Rotor / Eixo e Polia',
    descricao: '',
    created_at: iso,
  };
  const r = newReport(DEFAULT_SETTINGS, 'Fabricio', null);
  const base: Report = {
    ...r,
    id: 'demo-report-1',
    numero: 'EQ-DEMO-0001',
    op: '08056',
    client_id: client.id,
    equipment_id: eq.id,
    data: new Date(2026, 10, 3, 10, 0).toISOString(),
    equipamento_ident: 'Fancoil 28',
    grupo: 'Exaustor',
    tipo_rotor: 'Rotor / Eixo e Polia',
    descricao_servico: 'Balanceamento dinâmico em dois planos do conjunto rotor, eixo e polia.',
    rpm_trabalho: 3600,
    rpm_ensaio: 320,
    peso_kg: 30,
    potencia_cv: 30,
    grau_g: 6.3,
    raio_p1: 200,
    raio_p2: 200,
    tipo_balanceamento: 'dinamico',
    geometria: 'balanco_duplo',
    dist_a: 260,
    dist_b: 50,
    dist_c: 240,
    p1: { ...emptyPlane(), inicial: 45, ang_inicial: 32, final: 0.9, ang_final: 16 },
    p2: { ...emptyPlane(), inicial: 55, ang_inicial: 220, final: 0.7, ang_final: 273 },
    status: 'aprovado',
    resp_execucao: 'Fabricio',
    resp_conferencia: '',
    data_aprovacao: new Date(2026, 10, 3).toISOString(),
    demonstrativo: true,
  };
  return { clients: [client], equipments: [eq], reports: [applyAutoTolerances(base, DEFAULT_SETTINGS)] };
}
