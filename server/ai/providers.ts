/**
 * Provedores de IA multimodal. Chamados exclusivamente no servidor.
 * VISION_PROVIDER = openai (padrão) | anthropic
 * Todas as chamadas usam JSON Schema estrito (Structured Outputs / ferramenta forçada).
 */

export interface ProviderConfig {
  provider: 'anthropic' | 'openai';
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export type Part =
  | { type: 'image'; media_type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }
  | { type: 'pdf'; data: string; filename: string };

export interface ProviderRequest {
  system: string;
  instruction: string;
  parts: Part[];
  schema: object;
  schemaName: string;
  maxTokens?: number;
}

export interface ProviderOutput {
  raw: unknown;
  input_tokens: number | null;
  output_tokens: number | null;
}

export class ProviderError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export function defaultModel(provider: string): string {
  return provider === 'anthropic' ? 'claude-sonnet-5-5' : 'gpt-5.6';
}

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.error?.message ?? `HTTP ${res.status}`;
      throw new ProviderError(`Provedor de IA: ${msg}`, res.status === 429 ? 429 : 502);
    }
    return json;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new ProviderError('Tempo esgotado na análise da IA.', 504);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export async function callProvider(cfg: ProviderConfig, req: ProviderRequest): Promise<ProviderOutput> {
  const maxTokens = req.maxTokens ?? 8000;

  if (cfg.provider === 'openai') {
    const content = [
      ...req.parts.map((p) =>
        p.type === 'image'
          ? { type: 'image_url', image_url: { url: `data:${p.media_type};base64,${p.data}`, detail: 'high' } }
          : { type: 'file', file: { filename: p.filename, file_data: `data:application/pdf;base64,${p.data}` } },
      ),
      { type: 'text', text: req.instruction },
    ];
    const json = await post(
      'https://api.openai.com/v1/chat/completions',
      { authorization: `Bearer ${cfg.apiKey}` },
      {
        model: cfg.model,
        max_completion_tokens: maxTokens,
        response_format: { type: 'json_schema', json_schema: { name: req.schemaName, strict: true, schema: req.schema } },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content },
        ],
      },
      cfg.timeoutMs,
    );
    const msg = json?.choices?.[0]?.message;
    if (msg?.refusal) throw new ProviderError(`A IA recusou a análise: ${msg.refusal}`);
    if (json?.choices?.[0]?.finish_reason === 'length') throw new ProviderError('Resposta da IA incompleta (limite de tokens).');
    let raw: unknown = null;
    try { raw = JSON.parse(msg?.content); } catch { throw new ProviderError('Resposta da IA em formato inválido.'); }
    return { raw, input_tokens: json?.usage?.prompt_tokens ?? null, output_tokens: json?.usage?.completion_tokens ?? null };
  }

  // Anthropic Messages API com ferramenta forçada → JSON estruturado
  const content = [
    ...req.parts.map((p) =>
      p.type === 'image'
        ? { type: 'image', source: { type: 'base64', media_type: p.media_type, data: p.data } }
        : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data } },
    ),
    { type: 'text', text: req.instruction },
  ];
  const json = await post(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    {
      model: cfg.model,
      max_tokens: maxTokens,
      system: req.system,
      tools: [{ name: req.schemaName, description: 'Registra a resposta estruturada.', input_schema: req.schema }],
      tool_choice: { type: 'tool', name: req.schemaName },
      messages: [{ role: 'user', content }],
    },
    cfg.timeoutMs,
  );
  const block = (json?.content ?? []).find((b: any) => b.type === 'tool_use');
  if (!block) throw new ProviderError('A IA não retornou dados estruturados.');
  return { raw: block.input, input_tokens: json?.usage?.input_tokens ?? null, output_tokens: json?.usage?.output_tokens ?? null };
}
