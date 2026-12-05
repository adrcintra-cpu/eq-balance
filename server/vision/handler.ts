/**
 * POST /api/vision/analyze — análise de imagens pelo EQ Vision.
 *
 * Independente de framework: usado pela função da Vercel (api/vision/analyze.ts)
 * e pelo servidor de desenvolvimento do Vite (vite.config.ts).
 * Autenticação, limite por hora e registro de consumo: server/ai/common.ts.
 * As imagens não são gravadas pelo endpoint (o armazenamento é o bucket privado do relatório).
 */
import {
  PHOTO_KINDS, VISION_JSON_SCHEMA, sanitizeModelOutput,
  type VisionImageInput, type VisionKnowledgeItem, type VisionRequest, type VisionResponse, type VisionValidatedExample,
} from '../../src/vision/schema.js';
import { SYSTEM_PROMPT, USER_INSTRUCTION, buildContext } from './prompt.js';
import { callProvider, ProviderError } from '../ai/providers.js';
import { bytesOfBase64, err, isBase64, isImageMime, isResult, prepareAi, signatureMatches, type Env, type HandlerInput, type HandlerOptions, type HandlerResult } from '../ai/common.js';

export type { Env, HandlerInput, HandlerOptions, HandlerResult };

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // limite por imagem dos provedores
const MAX_TOTAL_BYTES = 3.2 * 1024 * 1024; // cabe no limite de 4,5 MB do corpo na Vercel (base64)

export function validateImages(body: unknown): { images: VisionImageInput[] } | { error: string } {
  const imgs = (body as VisionRequest)?.images;
  if (!Array.isArray(imgs) || imgs.length === 0) return { error: 'Envie ao menos uma fotografia.' };
  if (imgs.length > MAX_IMAGES) return { error: `Máximo de ${MAX_IMAGES} fotografias por análise.` };
  let total = 0;
  const out: VisionImageInput[] = [];
  for (const [i, im] of imgs.entries()) {
    if (!im || typeof im.data !== 'string' || !isImageMime(im.media_type)) return { error: `Fotografia ${i + 1}: formato não suportado (use JPEG, PNG ou WebP).` };
    if (!isBase64(im.data)) return { error: `Fotografia ${i + 1}: arquivo corrompido.` };
    const size = bytesOfBase64(im.data);
    if (size > MAX_IMAGE_BYTES) return { error: `Fotografia ${i + 1}: acima de 5 MB.` };
    if (!signatureMatches(im.data, im.media_type)) return { error: `Fotografia ${i + 1}: conteúdo não corresponde a uma imagem válida.` };
    total += size;
    out.push({ data: im.data, media_type: im.media_type, kind: (PHOTO_KINDS as readonly string[]).includes(im.kind) ? im.kind : 'outra' });
  }
  if (total > MAX_TOTAL_BYTES) return { error: 'Fotografias muito grandes para envio. Reduza a quantidade ou a resolução.' };
  return { images: out };
}

export async function handleVisionAnalyze(input: HandlerInput, env: Env, opts: HandlerOptions = {}): Promise<HandlerResult> {
  const ctx = await prepareAi(input, env, opts, 'eq_vision', Number(env('VISION_RATE_LIMIT_PER_HOUR') ?? 30));
  if (isResult(ctx)) return ctx;

  const v = validateImages(input.body);
  if ('error' in v) return err(400, 'IMAGEM_INVALIDA', v.error);

  // ---------- base de conhecimento ----------
  let kb: VisionKnowledgeItem[] = [];
  let examples: VisionValidatedExample[] = [];
  if (ctx.sb) {
    const [{ data: comps }, { data: fb }] = await Promise.all([
      ctx.sb.from('vision_components').select('id,nome,aliases,categoria,descricao,caracteristicas,balanceamento_usual').eq('ativo', true).order('nome').limit(60),
      ctx.sb.from('vision_feedback').select('nome_confirmado,categoria,tipo_rotor,observacao').eq('validado', true).order('created_at', { ascending: false }).limit(25),
    ]);
    kb = (comps ?? []) as VisionKnowledgeItem[];
    examples = (fb ?? []) as VisionValidatedExample[];
  } else {
    const b = input.body as VisionRequest;
    kb = Array.isArray(b.demo_knowledge) ? b.demo_knowledge.slice(0, 60) : [];
    examples = Array.isArray(b.demo_examples) ? b.demo_examples.slice(0, 25) : [];
  }

  const t0 = Date.now();
  try {
    const context = buildContext(kb, examples);
    const out = await callProvider(ctx.cfg, {
      system: SYSTEM_PROMPT + (context ? `\n\n${context}` : ''),
      instruction: USER_INSTRUCTION(v.images.map((i) => i.kind)),
      parts: v.images.map((i) => ({ type: 'image', media_type: i.media_type, data: i.data })),
      schema: VISION_JSON_SCHEMA,
      schemaName: 'eq_vision_identificacao',
    });
    const result = sanitizeModelOutput(out.raw);
    await ctx.log('ok', v.images.length, out.input_tokens, out.output_tokens);
    const body: VisionResponse = {
      result,
      usage: { provider: ctx.cfg.provider, model: ctx.cfg.model, input_tokens: out.input_tokens, output_tokens: out.output_tokens, latency_ms: Date.now() - t0, images: v.images.length },
    };
    return { status: 200, body };
  } catch (e) {
    const message = (e as Error).message;
    await ctx.log('erro', v.images.length, null, null, message);
    return err(e instanceof ProviderError ? e.status : 500, 'IA_FALHOU', `${message} Você pode prosseguir com o preenchimento manual.`);
  }
}
