// Testes da importação de clientes: planilha, validação, duplicados e leitura de documentos por IA (provedor simulado).
import { describe, it, expect } from 'vitest';
import { parseCSV, decodeText, detectHeader, guessMapping, rowsToFields, fixDocumentDigits } from '../../src/clients/importParse';
import { checkRows, initialActions, newDraft, fillEmpty, normalizeFields } from '../../src/clients/importReview';
import { isValidCNPJ, isValidCPF } from '../../src/lib/format';
import { sanitizeClientExtract, CLIENT_EXTRACT_SCHEMA } from '../../src/clients/extractSchema';
import { handleClientExtract } from './extract';

describe('documentos', () => {
  it('CNPJ e CPF pelos dígitos verificadores', () => {
    expect(isValidCNPJ('11.222.333/0001-81')).toBe(true);
    expect(isValidCNPJ('11.222.333/0001-82')).toBe(false);
    expect(isValidCNPJ('00.000.000/0000-00')).toBe(false);
    expect(isValidCPF('529.982.247-25')).toBe(true);
    expect(isValidCPF('529.982.247-26')).toBe(false);
  });
  it('recupera zeros à esquerda perdidos no Excel', () => {
    expect(fixDocumentDigits('1222333000181')).toBe('01222333000181');
  });
});

describe('planilha', () => {
  const csv = 'Lista de clientes 2026;;;\nRazão Social;CNPJ;Fone;E-mail;Endereço;Número;Cidade;UF\n"Indústria Alfa; Ltda";11222333000181;19 33334444;COMPRAS@ALFA.COM;Rua A;10;Limeira;SP\nBeta SA;11.222.333/0001-82;;x@;;;;\n;;;;;;;\n';
  const grid = parseCSV(csv);
  it('CSV com ; e aspas, ignora linhas vazias', () => {
    expect(grid.length).toBe(4);
    expect(grid[2][0]).toBe('Indústria Alfa; Ltda');
  });
  it('acha o cabeçalho e mapeia sinônimos', () => {
    const h = detectHeader(grid);
    expect(h).toBe(1);
    expect(guessMapping(grid[h]).join(',')).toBe('razao_social,cnpj,telefone,email,endereco,end_numero,end_cidade,end_uf');
  });
  it('monta campos e endereço', () => {
    const f = rowsToFields(grid, 1, guessMapping(grid[1]));
    expect(f[0].endereco).toBe('Rua A, 10 – Limeira/SP');
    const n = normalizeFields(f[0]);
    expect(n.cnpj).toBe('11.222.333/0001-81');
    expect(n.telefone).toBe('(19) 3333-4444');
    expect(n.email).toBe('compras@alfa.com');
  });
  it('Windows-1252 (CSV salvo pelo Excel em português)', () => {
    const bytes = new Uint8Array([0x52, 0x61, 0x7a, 0xe3, 0x6f]); // "Razão" em latin1
    expect(decodeText(bytes.buffer)).toBe('Razão');
  });
});

describe('prévia', () => {
  const existing: any[] = [{ id: 'c1', razao_social: 'Gama Ltda', nome_fantasia: '', cnpj: '11.222.333/0001-81', responsavel: '', telefone: '(19) 1111-2222', whatsapp: '', email: '', endereco: '', observacoes: '' }];
  const rows = initialActions([
    newDraft({ razao_social: 'Gama Ltda', cnpj: '11222333000181', email: 'a@gama.com' }, 'l1'),
    newDraft({ razao_social: 'Delta', cnpj: '529.982.247-25' }, 'l2'),
    newDraft({ razao_social: 'Delta', cnpj: '52998224725' }, 'l3'),
    newDraft({ razao_social: '', cnpj: '' , telefone: '19 99999 8888'}, 'l4'),
    newDraft({ razao_social: 'Épsilon', cnpj: '11.222.333/0001-82' }, 'l5'),
  ], existing);
  const ck = checkRows(rows, existing);
  it('duplicado de cadastro existente começa ignorado', () => {
    expect(rows[0].action).toBe('ignorar');
    expect(ck.get(rows[0].key)!.dupExisting!.id).toBe('c1');
  });
  it('repetido no lote: só o primeiro entra', () => {
    expect(rows[1].action).toBe('importar');
    expect(rows[2].action).toBe('ignorar');
  });
  it('erros bloqueiam (sem razão social, CNPJ inválido)', () => {
    expect(rows[3].action).toBe('ignorar');
    expect(ck.get(rows[4].key)!.errors[0]).toBe('CNPJ inválido');
  });
  it('completar existente só preenche campos vazios', () => {
    const p = fillEmpty(existing[0], normalizeFields({ razao_social: 'Outro Nome', telefone: '(19) 0000-0000', email: 'a@gama.com' }));
    expect(p.razao_social).toBe('Gama Ltda');
    expect(p.telefone).toBe('(19) 1111-2222');
    expect(p.email).toBe('a@gama.com');
  });
});

describe('leitura de documentos (IA)', () => {
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
  const pad = (b: string) => b + '='.repeat((4 - (b.length % 4)) % 4);
  it('esquema estrito e sanitização', () => {
    expect(CLIENT_EXTRACT_SCHEMA.required.length).toBe(6);
    const o = sanitizeClientExtract({ documento_legivel: true, clientes: [{ razao_social: ' X ', cnpj: null, extra: 1 }, {}], confianca_qualitativa: 'zzz' });
    expect(o.clientes.length).toBe(1);
    expect(o.clientes[0].razao_social).toBe('X');
    expect('extra' in o.clientes[0]).toBe(false);
    expect(o.confianca_qualitativa).toBe('baixa');
  });
  it('envia PDF como arquivo à OpenAI e devolve clientes', async () => {
    let sent: any;
    (globalThis as any).fetch = async (u: string, i: any) => { sent = JSON.parse(i.body);
      return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ documento_legivel: true, tipo_documento: 'Cartão CNPJ', clientes: [{ razao_social: 'Alfa Ltda', nome_fantasia: null, cnpj: '11.222.333/0001-81', responsavel: null, telefone: null, whatsapp: null, email: null, endereco: 'Rua A', observacoes: 'ATIVA' }], confianca_qualitativa: 'alta', campos_pendentes: [], observacao: null }) } }], usage: {} }) }; };
    const r: any = await handleClientExtract({ method: 'POST', headers: {}, body: { file: { data: pad(PDF), media_type: 'application/pdf', filename: 'cartao.pdf' } } }, (k) => ({ VISION_API_KEY: 'k' } as any)[k], { allowDemo: true });
    expect(r.status).toBe(200);
    expect(sent.messages[1].content[0].type).toBe('file');
    expect(sent.messages[1].content[0].file.file_data.startsWith('data:application/pdf;base64,')).toBe(true);
    expect(sent.response_format.json_schema.name).toBe('extracao_clientes');
    expect(r.body.result.clientes[0].razao_social).toBe('Alfa Ltda');
  });
  it('recusa arquivo disfarçado', async () => {
    const r: any = await handleClientExtract({ method: 'POST', headers: {}, body: { file: { data: pad(PDF), media_type: 'image/jpeg', filename: 'x.jpg' } } }, (k) => ({ VISION_API_KEY: 'k' } as any)[k], { allowDemo: true });
    expect(r.status).toBe(400);
  });
});
