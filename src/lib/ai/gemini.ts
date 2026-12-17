import { AIError } from './errors';
import { fetchFailure, httpError, msUntilPacificMidnight, parseDuration, readErrorBody } from './http';
import type { AIProvider } from './types';

/** Google Gemini, appelé directement depuis le navigateur avec la clé gratuite de l'utilisateur. */

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const BASE = GEMINI_BASE;

interface GeminiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{
      '@type'?: string;
      reason?: string;
      retryDelay?: string;
      violations?: Array<{ quotaId?: string }>;
    }>;
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

const BLOCKED_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

export async function geminiError(res: Response): Promise<AIError> {
  const body = (await readErrorBody(res)) as GeminiErrorBody | null;
  const details = body?.error?.details ?? [];
  const detail = body?.error?.message?.slice(0, 200);
  const reasons = details.map((d) => d.reason).filter(Boolean);
  if (res.status === 400 && reasons.some((r) => r === 'API_KEY_INVALID' || r === 'API_KEY_EXPIRED')) {
    return httpError('gemini', res.status, { kind: 'auth', ...(detail ? { detail } : {}) });
  }
  if (res.status === 429) {
    const retryDelay = parseDuration(details.find((d) => d.retryDelay)?.retryDelay);
    const daily = details.some((d) => d.violations?.some((v) => /PerDay/i.test(v.quotaId ?? '')));
    const retryAfterMs = daily ? Math.max(retryDelay ?? 0, msUntilPacificMidnight()) : retryDelay;
    return httpError('gemini', 429, {
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      ...(detail ? { detail } : {}),
    });
  }
  return httpError('gemini', res.status, detail ? { detail } : {});
}

export const gemini: AIProvider = {
  id: 'gemini',
  label: 'Google Gemini',

  async generate({ key, model, request, signal }) {
    const generationConfig: Record<string, unknown> = {};
    if (request.temperature !== undefined) generationConfig.temperature = request.temperature;
    if (request.maxOutputTokens !== undefined) generationConfig.maxOutputTokens = request.maxOutputTokens;
    if (request.json) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseJsonSchema = request.json.schema;
    }
    const body = {
      ...(request.system ? { systemInstruction: { parts: [{ text: request.system }] } } : {}),
      contents: request.messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
      generationConfig,
    };
    let res: Response;
    try {
      res = await fetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      throw fetchFailure(err, 'gemini', signal);
    }
    if (!res.ok) throw await geminiError(res);
    const data = (await res.json()) as GeminiResponse;
    if (data.promptFeedback?.blockReason) {
      throw new AIError('blocked', { provider: 'gemini', detail: data.promptFeedback.blockReason });
    }
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason && BLOCKED_REASONS.has(candidate.finishReason)) {
      throw new AIError('blocked', { provider: 'gemini', detail: candidate.finishReason });
    }
    const text = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('');
    if (!text) throw new AIError('invalid-output', { provider: 'gemini', detail: 'réponse vide' });
    return text;
  },

  async listModels({ key, signal }) {
    let res: Response;
    try {
      res = await fetch(`${BASE}/models?pageSize=1000`, {
        headers: { 'x-goog-api-key': key },
        signal,
      });
    } catch (err) {
      throw fetchFailure(err, 'gemini', signal);
    }
    if (!res.ok) throw await geminiError(res);
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    return (data.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter(Boolean);
  },
};
