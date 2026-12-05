/**
 * POST /api/clients/extract — lê um documento (PDF ou imagem) e devolve os dados
 * cadastrais dos clientes encontrados, no formato ClientExtractOutput.
 * Nada é gravado aqui: o operador confere a prévia antes de cadastrar.
 */
import { CLIENT_EXTRACT_SCHEMA, sanitizeClientExtract, type ClientExtractRequest, type ClientExtractResponse } from '../../src/clients/extractSchema.js';
import { callProvider, ProviderError } from '../ai/providers.js';
import { bytesOfBase64, err, isBase64, isImageMime, isResult, prepareAi, signatureMatches, type Env, type HandlerInput, type HandlerOptions, type HandlerResult } from '../ai/common.js';

const MAX_BYTES = 3.2 * 1024 * 1024; // corpo da requisição na Vercel: 4,5 MB (base64)

const SYSTEM = `Você extrai dados cadastrais de clientes (empresas) a partir de documentos para a Equilíbrio Preditiva.
Documentos típicos: cartão CNPJ (Comprovante de Inscrição e de Situação Cadastral), ficha cadastral, cartão de visita, pedido de compra, nota fiscal, lista de clientes.

Regras:
- Copie apenas o que estiver escrito no documento. Não invente, não complete e não deduza dados ausentes. Use null.
- Um item em "clientes" para cada empresa diferente encontrada. Em nota fiscal ou pedido, o cliente é o DESTINATÁRIO/comprador, não o emitente; se não for possível distinguir, explique em "observacao".
- "cnpj" no formato 00.000.000/0000-00 (ou CPF 000.000.000-00 se for pessoa física).
- "endereco" em uma linha: logradouro, número, complemento, bairro, cidade/UF, CEP.
- "telefone" e "whatsapp" com DDD, como aparecem. Só preencha "whatsapp" se o documento indicar WhatsApp.
- "observacoes": situação cadastral, atividade principal (CNAE) ou outro dado útil presente no documento.
- "documento_legivel": false se o documento estiver ilegível ou não contiver dados cadastrais.
- "campos_pendentes": dados importantes ausentes ou duvidosos que o operador deve conferir.
Responda em português do Brasil.`;

export async function handleClientExtract(input: HandlerInput, env: Env, opts: HandlerOptions = {}): Promise<HandlerResult> {
  const ctx = await prepareAi(input, env, opts, 'clientes', Number(env('CLIENT_IMPORT_RATE_LIMIT_PER_HOUR') ?? 100));
  if (isResult(ctx)) return ctx;

  const f = (input.body as ClientExtractRequest)?.file;
  if (!f || typeof f.data !== 'string' || (!isImageMime(f.media_type) && f.media_type !== 'application/pdf')) {
    return err(400, 'ARQUIVO_INVALIDO', 'Envie um PDF ou uma imagem (JPEG, PNG ou WebP).');
  }
  if (!isBase64(f.data)) return err(400, 'ARQUIVO_INVALIDO', 'Arquivo corrompido.');
  if (bytesOfBase64(f.data) > MAX_BYTES) return err(400, 'ARQUIVO_GRANDE', 'Arquivo acima de 3 MB. Divida o PDF ou reduza a imagem.');
  if (!signatureMatches(f.data, f.media_type)) return err(400, 'ARQUIVO_INVALIDO', 'O conteúdo não corresponde ao tipo do arquivo.');
  const filename = String(f.filename ?? 'documento').replace(/[^\w.\- ]/g, '_').slice(0, 120);

  const t0 = Date.now();
  try {
    const out = await callProvider(ctx.cfg, {
      system: SYSTEM,
      instruction: `Documento: ${filename}. Extraia os dados cadastrais no formato JSON definido.`,
      parts: [f.media_type === 'application/pdf' ? { type: 'pdf', data: f.data, filename } : { type: 'image', media_type: f.media_type, data: f.data }],
      schema: CLIENT_EXTRACT_SCHEMA,
      schemaName: 'extracao_clientes',
      maxTokens: 16000,
    });
    const result = sanitizeClientExtract(out.raw);
    await ctx.log('ok', 1, out.input_tokens, out.output_tokens);
    const body: ClientExtractResponse = {
      result,
      usage: { provider: ctx.cfg.provider, model: ctx.cfg.model, input_tokens: out.input_tokens, output_tokens: out.output_tokens, latency_ms: Date.now() - t0 },
    };
    return { status: 200, body };
  } catch (e) {
    const message = (e as Error).message;
    await ctx.log('erro', 1, null, null, message);
    return err(e instanceof ProviderError ? e.status : 500, 'IA_FALHOU', `${message} Você pode cadastrar manualmente ou usar uma planilha.`);
  }
}
