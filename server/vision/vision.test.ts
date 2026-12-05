// Testes do EQ Vision: formato da resposta, backend com provedor simulado, leitura de placa e regras de conferência.
import { describe, it, expect } from 'vitest';
import { handleVisionAnalyze, validateImages } from './handler';
import { plateToCV, plateToRPM, sanitizeModelOutput, VISION_JSON_SCHEMA } from '../../src/vision/schema';
import { buildReview, applyReview } from '../../src/vision/apply';

const JPG = Buffer.from([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xd9]).toString('base64');
const PNGB = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]).toString('base64');
const env = (o: Record<string,string>) => (k: string) => o[k];
const IMG = [{ data: JPG, media_type: 'image/jpeg', kind: 'placa' }];

// exemplo enviado pela Equilíbrio, com placa em kW e raio "inventado" para testar as travas
const exemplo = {
  identificado: true, nome_componente: 'Rotor centrífugo', categoria: 'Ventilação industrial', grupo: 'Exaustor', tipo_rotor: 'Centrífugo',
  descricao_tecnica: 'Rotor metálico composto por múltiplas pás.', aplicacao_provavel: 'Movimentação de ar industrial', material_aparente: 'Metálico',
  fabricante: 'WEG', modelo: null, numero_serie: null, potencia_cv: null, rotacao_rpm: 1765, peso_kg: null, raio_p1_mm: 200, raio_p2_mm: null,
  tipo_balanceamento_sugerido: 'dinamico', geometria_sugerida: 'invalida', confianca_qualitativa: 'alta',
  evidencias_visuais: ['Placa indica 22 kW', 'Pás curvas'], identificacoes_alternativas: ['Rotor Limit Load — perfil pouco visível'],
  campos_pendentes: ['Peso do rotor'], recomendacao: 'Confirmar os dados técnicos do componente.', EXTRA: 1,
};

describe('formato da resposta', () => {
  it('esquema exige exatamente os 23 campos do exemplo', () => {
    expect(VISION_JSON_SCHEMA.required.length).toBe(23);
    expect(Object.keys(VISION_JSON_SCHEMA.properties).length).toBe(23);
  });
  it('sanitização: campos extras e enums inválidos descartados, números implausíveis viram null', () => {
    const o: any = sanitizeModelOutput({ ...exemplo, peso_kg: -3, rotacao_rpm: '1765' });
    expect('EXTRA' in o).toBe(false);
    expect(o.geometria_sugerida).toBe(null);
    expect(o.peso_kg).toBe(null);
    expect(o.rotacao_rpm).toBe(null);
    expect(o.categoria).toBe('Ventilação industrial');
  });
});

describe('validação de imagens', () => {
  it('aceita JPEG/PNG reais; recusa conteúdo falso e excesso', () => {
    expect('images' in validateImages({ images: [IMG[0], { data: PNGB, media_type: 'image/png', kind: 'frontal' }] })).toBe(true);
    expect('error' in validateImages({ images: [{ data: PNGB, media_type: 'image/jpeg', kind: 'frontal' }] })).toBe(true);
    expect('error' in validateImages({ images: Array(6).fill(IMG[0]) })).toBe(true);
  });
});

describe('endpoint (OpenAI padrão)', () => {
  it('sem chave → 503 com saída manual', async () => {
    const r: any = await handleVisionAnalyze({ method: 'POST', headers: {}, body: {} }, env({}), { allowDemo: true });
    expect(r.status).toBe(503);
  });
  it('envia Structured Outputs estrito e devolve o formato da Equilíbrio', async () => {
    let sent: any = null;
    (globalThis as any).fetch = async (url: string, init: any) => { sent = { url, headers: init.headers, body: JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(exemplo) } }], usage: { prompt_tokens: 2100, completion_tokens: 380 } }) }; };
    const r: any = await handleVisionAnalyze({ method: 'POST', headers: {}, body: { images: IMG } }, env({ VISION_API_KEY: 'segredo' }), { allowDemo: true });
    expect(r.status).toBe(200);
    expect(sent.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(sent.body.model).toBe('gpt-5.6');
    expect(sent.headers.authorization).toBe('Bearer segredo');
    expect(sent.body.response_format.json_schema.strict).toBe(true);
    expect(sent.body.messages[1].content[0].type).toBe('image_url');
    expect(Object.keys(r.body.result).join(',')).toBe(VISION_JSON_SCHEMA.required.join(','));
    expect(r.body.result.nome_componente).toBe('Rotor centrífugo');
    expect(JSON.stringify(r.body).includes('segredo')).toBe(false);
  });
  it('recusa e resposta truncada viram erro com saída manual', async () => {
    (globalThis as any).fetch = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { refusal: 'não posso' } }] }) });
    const r: any = await handleVisionAnalyze({ method: 'POST', headers: {}, body: { images: IMG } }, env({ VISION_API_KEY: 'k' }), { allowDemo: true });
    expect(r.status).toBe(502);
    expect(r.body.error.message.includes('manual')).toBe(true);
  });
  it('Anthropic continua disponível por configuração', async () => {
    let url = '';
    (globalThis as any).fetch = async (u: string) => { url = u; return { ok: true, status: 200, json: async () => ({ content: [{ type: 'tool_use', input: exemplo }], usage: {} }) }; };
    const r: any = await handleVisionAnalyze({ method: 'POST', headers: {}, body: { images: IMG } }, env({ VISION_API_KEY: 'k', VISION_PROVIDER: 'anthropic' }), { allowDemo: true });
    expect(r.status).toBe(200);
    expect(url).toBe('https://api.anthropic.com/v1/messages');
  });
  it('limite por hora', async () => {
    const r: any = await handleVisionAnalyze({ method: 'POST', headers: {}, body: { images: IMG } }, env({ VISION_API_KEY: 'k', VISION_RATE_LIMIT_PER_HOUR: '1' }), { allowDemo: true });
    expect(r.status).toBe(429);
  });
});

describe('placa', () => {
  it('converte unidades sem estimar', () => {
    expect(plateToCV('Placa indica 22 kW')).toBe(29.91);
    expect(plateToCV('30 cv')).toBe(30);
    expect(plateToCV('motor grande')).toBe(null);
    expect(plateToRPM('1.765 rpm')).toBe(1765);
  });
});

describe('conferência', () => {
  const res = sanitizeModelOutput(exemplo);
  const base: any = { equipamento_ident: '', grupo: 'Ventilador', tipo_rotor: '', descricao_componente: '', fabricante: '', modelo: '', numero_serie: '',
    potencia_cv: null, rpm_trabalho: null, peso_kg: null, raio_p1: null, raio_p2: null, tipo_balanceamento: 'dinamico', geometria: 'entre_mancais', dist_a: null, p1: { inicial: null }, photos: [] };
  const f = buildReview(res, base);
  const by = (k: string) => f.find((x) => x.key === k);
  it('vazio → usar; já preenchido → manter', () => {
    expect(by('equipamento_ident')!.action).toBe('aplicar');
    expect(by('grupo')!.action).toBe('manter');
  });
  it('rotação e raio (entradas do cálculo) exigem confirmação; sem sugestão não aparecem', () => {
    expect(by('rpm_trabalho')!.action).toBe('descartar');
    expect(by('raio_p1')!.action).toBe('descartar');
    expect(by('raio_p1')!.critical).toBe(true);
    expect(by('peso_kg')).toBe(undefined);
  });
  it('potência em kW convertida pelo sistema a partir da evidência', () => {
    expect(by('potencia_cv')!.value).toBe('29,91');
    expect(by('potencia_cv')!.action).toBe('aplicar');
  });
  it('aplica só o autorizado e registra auditoria', () => {
    const edited = f.map((x) => (x.key === 'raio_p1' ? { ...x, action: 'aplicar' as const } : x.key === 'fabricante' ? { ...x, value: 'WEG S.A.' } : x));
    const out = applyReview(base, edited, res, { modelo: 'gpt-5.6', categoria: 'Ventilação industrial', confirmadoPor: 'Ana' });
    expect(out.equipamento_ident).toBe('Rotor centrífugo');
    expect(out.grupo).toBe('Ventilador');
    expect(out.rpm_trabalho).toBe(null);
    expect(out.raio_p1).toBe(200);
    expect(out.potencia_cv).toBe(29.91);
    expect(out.identificacao_ia!.campos.fabricante.acao).toBe('editado');
    expect(out.identificacao_ia!.campos.raio_p1.acao).toBe('confirmado');
    expect(out.identificacao_ia!.confirmar[0]).toBe('Peso do rotor');
  });
});
