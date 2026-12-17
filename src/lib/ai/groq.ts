import { AIError } from './errors';
import { fetchFailure, httpError, parseDuration, readErrorBody } from './http';
import type { AIProvider } from './types';

/** Groq (API compatible OpenAI) : moteur de secours, avec sa propre clé gratuite. */

export const GROQ_BASE = 'https://api.groq.com/openai/v1';
const BASE = GROQ_BASE;

export async function groqError(res: Response): Promise<AIError> {
  const body = (await readErrorBody(res)) as { error?: { message?: string; code?: string } } | null;
  const detail = body?.error?.message?.slice(0, 200);
  if (res.status === 429) {
    const retryAfterMs = parseDuration(res.headers.get('retry-after'));
    return httpError('groq', 429, {
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      ...(detail ? { detail } : {}),
    });
  }
  if (body?.error?.code === 'model_not_found' || body?.error?.code === 'model_decommissioned') {
    return httpError('groq', res.status, { kind: 'model-not-found', ...(detail ? { detail } : {}) });
  }
  return httpError('groq', res.status, detail ? { detail } : {});
}

export const groq: AIProvider = {
  id: 'groq',
  label: 'Groq',

  async generate({ key, model, request, signal }) {
    const messages = [
      ...(request.system ? [{ role: 'system', content: request.system }] : []),
      ...request.messages.map((m) => ({
        role: m.role === 'model' ? 'assistant' : 'user',
        content: m.text,
      })),
    ];
    const body: Record<string, unknown> = { model, messages };
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (request.maxOutputTokens !== undefined) body.max_completion_tokens = request.maxOutputTokens;
    if (request.json) {
      body.response_format = {
        type: 'json_schema',
        json_schema: { name: request.json.name, schema: request.json.schema },
      };
    }
    let res: Response;
    try {
      res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      throw fetchFailure(err, 'groq', signal);
    }
    if (!res.ok) throw await groqError(res);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>;
    };
    const text = data.choices?.[0]?.message?.content ?? '';
    if (data.choices?.[0]?.finish_reason === 'content_filter') {
      throw new AIError('blocked', { provider: 'groq' });
    }
    if (!text) throw new AIError('invalid-output', { provider: 'groq', detail: 'réponse vide' });
    return text;
  },

  async listModels({ key, signal }) {
    let res: Response;
    try {
      res = await fetch(`${BASE}/models`, { headers: { authorization: `Bearer ${key}` }, signal });
    } catch (err) {
      throw fetchFailure(err, 'groq', signal);
    }
    if (!res.ok) throw await groqError(res);
    const data = (await res.json()) as { data?: Array<{ id?: string; active?: boolean }> };
    return (data.data ?? []).filter((m) => m.active !== false).map((m) => m.id ?? '').filter(Boolean);
  },
};
