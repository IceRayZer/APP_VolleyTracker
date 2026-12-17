import { toBase64 } from '../crypto/vault';
import { sansBoucles } from '../dictation/repetitions';
import { AIError } from './errors';
import { GEMINI_BASE, geminiError } from './gemini';
import { GROQ_BASE, groqError } from './groq';
import { fetchFailure } from './http';
import type { ProviderId } from './types';

/**
 * Transcription d'un enregistrement gardé sur l'appareil (note vocale faite sans réseau ou sans clé).
 *
 * 1. Gemini 3.5 Transcribe, le même moteur que la dictée en direct, avec le vocabulaire volley ;
 * 2. si ce modèle n'est pas accessible avec la clé : un modèle Gemini classique, à qui l'on demande
 *    une transcription fidèle ;
 * 3. sinon Groq (Whisper large v3 turbo), avec sa propre clé gratuite.
 *
 * Les essais espacés et la reprise plus tard sont gérés par la file d'attente : ici, une erreur
 * typée (AIError) suffit.
 */

export const TRANSCRIBE_MODELS = {
  gemini: 'gemini-3.5-transcribe',
  groq: 'whisper-large-v3-turbo',
} as const;

/** Taille maximale envoyée « en ligne » à Gemini (la requête entière plafonne vers 20 Mo en base64). */
export const GEMINI_INLINE_MAX_BYTES = 14 * 1024 * 1024;
/** Limite de Groq en gratuit. */
export const GROQ_MAX_BYTES = 25 * 1024 * 1024;

export interface TranscribeDeps {
  getKey(provider: ProviderId): string | null;
  keyState(provider: ProviderId): 'absent' | 'ready' | 'locked';
  isOnline(): boolean;
  /** Modèle Gemini de repli (celui de l'analyse des notes). */
  fallbackModel(): string;
  log(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void;
  fetch?: typeof fetch;
}

export interface TranscribeRequest {
  audio: Blob;
  mimeType: string;
  mode: 'SMART' | 'VERBATIM';
  vocabulary: string[];
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface TranscribeResult {
  text: string;
  provider: ProviderId;
  model: string;
  engine: 'gemini-transcribe' | 'gemini' | 'groq-whisper';
}

/** Type MIME accepté par les services : sans paramètre « codecs », m4a pour l'AAC de l'iPhone. */
export function serviceMimeType(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() || 'audio/webm';
  if (base === 'audio/mp4' || base === 'audio/x-m4a') return 'audio/m4a';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  return base;
}

/** Extension de fichier attendue par Groq selon le format. */
export function fileExtension(mimeType: string): string {
  const base = serviceMimeType(mimeType);
  const map: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/m4a': 'm4a',
    'audio/aac': 'm4a',
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/flac': 'flac',
  };
  return map[base] ?? 'webm';
}

/** Consigne courte pour Whisper (limitée à 224 jetons) : contexte et mots du volley. */
export function whisperPrompt(vocabulary: string[]): string {
  let out = 'Note vocale d’un joueur de volley-ball après l’entraînement. Vocabulaire : ';
  for (const word of vocabulary) {
    if (out.length + word.length + 2 > 600) break;
    out += `${word}, `;
  }
  return `${out.replace(/, $/, '')}.`;
}

interface GeminiTranscribeResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
        audioTranscription?: { text?: string; words?: Array<{ word?: string }> };
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

/** Texte rendu par Gemini : parties texte, ou mots de la transcription structurée. */
export function readGeminiTranscript(data: GeminiTranscribeResponse): string {
  if (data.promptFeedback?.blockReason) {
    throw new AIError('blocked', { provider: 'gemini', detail: data.promptFeedback.blockReason });
  }
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const pieces: string[] = [];
  for (const p of parts) {
    if (p.thought) continue;
    if (typeof p.text === 'string') pieces.push(p.text);
    else if (p.audioTranscription?.text) pieces.push(p.audioTranscription.text);
    else if (p.audioTranscription?.words) {
      pieces.push(p.audioTranscription.words.map((w) => w.word ?? '').join(' '));
    }
  }
  return pieces.join(' ').replace(/\s+/g, ' ').trim();
}

function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export function createTranscriber(deps: TranscribeDeps) {
  const doFetch = (...args: Parameters<typeof fetch>) => (deps.fetch ?? fetch)(...args);

  async function gemini(req: TranscribeRequest, key: string, b64: string): Promise<TranscribeResult> {
    const mimeType = serviceMimeType(req.mimeType);
    const call = async (model: string, body: unknown): Promise<string> => {
      const signal = withTimeout(req.signal, req.timeoutMs ?? 120_000);
      let res: Response;
      try {
        res = await doFetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        throw fetchFailure(err, 'gemini', signal);
      }
      if (!res.ok) throw await geminiError(res);
      return readGeminiTranscript((await res.json()) as GeminiTranscribeResponse);
    };

    const audioPart = { inlineData: { mimeType, data: b64 } };
    try {
      const text = await call(TRANSCRIBE_MODELS.gemini, {
        contents: [{ role: 'user', parts: [audioPart] }],
        generationConfig: {
          audioTranscriptionConfig: {
            languageCodes: ['fr-FR'],
            mode: req.mode,
            customVocabulary: req.vocabulary.slice(0, 1000),
          },
        },
      });
      return { text: sansBoucles(text), provider: 'gemini', model: TRANSCRIBE_MODELS.gemini, engine: 'gemini-transcribe' };
    } catch (err) {
      if (!(err instanceof AIError) || !['model-not-found', 'bad-request'].includes(err.kind)) throw err;
      deps.log('warn', `Transcription : ${TRANSCRIBE_MODELS.gemini} indisponible, je passe par un modèle classique`, err.message);
    }
    const model = deps.fallbackModel();
    const text = await call(model, {
      systemInstruction: {
        parts: [
          {
            text:
              'Tu transcris fidèlement des notes vocales en français d’un joueur de volley-ball. ' +
              'Écris exactement ce qui est dit, avec la ponctuation et les majuscules, sans résumer, ' +
              'sans commentaire et sans rien ajouter. Si l’audio est vide, réponds par une chaîne vide. ' +
              `Vocabulaire possible : ${req.vocabulary.slice(0, 120).join(', ')}.`,
          },
        ],
      },
      contents: [{ role: 'user', parts: [audioPart, { text: 'Transcris cet enregistrement.' }] }],
      generationConfig: { temperature: 0 },
    });
    return { text: sansBoucles(text), provider: 'gemini', model, engine: 'gemini' };
  }

  async function groq(req: TranscribeRequest, key: string): Promise<TranscribeResult> {
    const signal = withTimeout(req.signal, req.timeoutMs ?? 120_000);
    const form = new FormData();
    const ext = fileExtension(req.mimeType);
    form.append('file', new File([req.audio], `note.${ext}`, { type: serviceMimeType(req.mimeType) }));
    form.append('model', TRANSCRIBE_MODELS.groq);
    form.append('language', 'fr');
    form.append('prompt', whisperPrompt(req.vocabulary));
    form.append('response_format', 'json');
    form.append('temperature', '0');
    let res: Response;
    try {
      res = await doFetch(`${GROQ_BASE}/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}` },
        body: form,
        signal,
      });
    } catch (err) {
      throw fetchFailure(err, 'groq', signal);
    }
    if (!res.ok) throw await groqError(res);
    const data = (await res.json()) as { text?: string };
    return {
      text: sansBoucles((data.text ?? '').replace(/\s+/g, ' ').trim()),
      provider: 'groq',
      model: TRANSCRIBE_MODELS.groq,
      engine: 'groq-whisper',
    };
  }

  return async function transcribe(req: TranscribeRequest): Promise<TranscribeResult> {
    if (!deps.isOnline()) throw new AIError('offline');
    const geminiKey = deps.getKey('gemini');
    const groqKey = deps.getKey('groq');
    if (!geminiKey && !groqKey) {
      const locked = deps.keyState('gemini') === 'locked' || deps.keyState('groq') === 'locked';
      throw new AIError(locked ? 'locked' : 'no-key');
    }
    let lastError: AIError | undefined;
    if (geminiKey && req.audio.size <= GEMINI_INLINE_MAX_BYTES) {
      try {
        const b64 = toBase64(new Uint8Array(await req.audio.arrayBuffer()));
        return await gemini(req, geminiKey, b64);
      } catch (err) {
        const e = err instanceof AIError ? err : new AIError('network', { provider: 'gemini' });
        if (e.kind === 'aborted') throw e;
        deps.log('warn', `Transcription Gemini échouée : ${e.kind}`, e.message);
        lastError = e;
      }
    }
    if (groqKey && req.audio.size <= GROQ_MAX_BYTES) {
      try {
        return await groq(req, groqKey);
      } catch (err) {
        const e = err instanceof AIError ? err : new AIError('network', { provider: 'groq' });
        if (e.kind === 'aborted') throw e;
        deps.log('warn', `Transcription Groq échouée : ${e.kind}`, e.message);
        // L'erreur de Gemini reste la plus parlante si les deux échouent.
        lastError = lastError ?? e;
      }
    }
    throw lastError ?? new AIError('bad-request', { detail: 'enregistrement trop long pour être transcrit' });
  };
}
