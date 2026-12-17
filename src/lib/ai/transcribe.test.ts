import { describe, expect, it, vi } from 'vitest';
import { createTranscriber, readGeminiTranscript, serviceMimeType, TRANSCRIBE_MODELS, whisperPrompt, type TranscribeDeps } from './transcribe';

const audio = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm;codecs=opus' });
const req = { audio, mimeType: 'audio/webm;codecs=opus', mode: 'SMART' as const, vocabulary: ['manchette', 'passeur'] };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function deps(over: Partial<TranscribeDeps> & { keys?: { gemini?: string; groq?: string } } = {}) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const responses: Response[] = [];
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new TypeError('Failed to fetch');
    return next;
  });
  const keys = over.keys ?? { gemini: 'G', groq: 'Q' };
  const d: TranscribeDeps = {
    getKey: (p) => keys[p] ?? null,
    keyState: (p) => (keys[p] ? 'ready' : 'absent'),
    isOnline: () => true,
    fallbackModel: () => 'gemini-3.1-flash-lite',
    log: () => {},
    fetch: fetchMock as unknown as typeof fetch,
    ...over,
  };
  return { transcribe: createTranscriber(d), calls, responses };
}

const geminiOk = (text: string) => json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] });

describe('transcription d’un audio gardé', () => {
  it('Gemini 3.5 Transcribe : audio en ligne, français, mode et vocabulaire volley', async () => {
    const { transcribe, calls, responses } = deps();
    responses.push(geminiOk('Je rate mes manchettes.'));
    const out = await transcribe(req);
    expect(out).toEqual({ text: 'Je rate mes manchettes.', provider: 'gemini', model: TRANSCRIBE_MODELS.gemini, engine: 'gemini-transcribe' });
    expect(calls[0]?.url).toContain('/models/gemini-3.5-transcribe:generateContent');
    const body = JSON.parse(String(calls[0]?.init.body));
    expect(body.contents[0].parts[0].inlineData).toEqual({ mimeType: 'audio/webm', data: 'AQIDBA==' });
    expect(body.generationConfig.audioTranscriptionConfig).toEqual({
      languageCodes: ['fr-FR'],
      mode: 'SMART',
      customVocabulary: ['manchette', 'passeur'],
    });
    expect((calls[0]?.init.headers as Record<string, string>)['x-goog-api-key']).toBe('G');
  });

  it('modèle de transcription inaccessible : repli sur le modèle Gemini classique', async () => {
    const { transcribe, calls, responses } = deps();
    responses.push(json({ error: { code: 404, message: 'not found' } }, 404), geminiOk('Bonne séance.'));
    const out = await transcribe(req);
    expect(out).toMatchObject({ text: 'Bonne séance.', engine: 'gemini', model: 'gemini-3.1-flash-lite' });
    expect(calls[1]?.url).toContain('/models/gemini-3.1-flash-lite:generateContent');
  });

  it('quota Gemini : Groq Whisper prend le relais', async () => {
    const { transcribe, calls, responses } = deps();
    responses.push(json({ error: { code: 429, message: 'quota' } }, 429), json({ text: ' Super   séance ' }));
    const out = await transcribe(req);
    expect(out).toEqual({ text: 'Super séance', provider: 'groq', model: 'whisper-large-v3-turbo', engine: 'groq-whisper' });
    expect(calls[1]?.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    const form = calls[1]?.init.body as FormData;
    expect(form.get('model')).toBe('whisper-large-v3-turbo');
    expect(form.get('language')).toBe('fr');
    expect((form.get('file') as File).name).toBe('note.webm');
  });

  it('les deux échouent : l’erreur de Gemini est rendue', async () => {
    const { transcribe, responses } = deps();
    responses.push(json({ error: { code: 429, message: 'quota' } }, 429), json({ error: { message: 'boom' } }, 500));
    await expect(transcribe(req)).rejects.toMatchObject({ kind: 'quota', provider: 'gemini' });
  });

  it('sans réseau ou sans clé : erreur claire, aucun appel', async () => {
    const offline = deps({ isOnline: () => false });
    await expect(offline.transcribe(req)).rejects.toMatchObject({ kind: 'offline' });
    const nokey = deps({ keys: {} });
    await expect(nokey.transcribe(req)).rejects.toMatchObject({ kind: 'no-key' });
    expect(offline.calls.length + nokey.calls.length).toBe(0);
  });

  it('formats et réponses', () => {
    expect(serviceMimeType('audio/mp4')).toBe('audio/m4a');
    expect(serviceMimeType('audio/ogg;codecs=opus')).toBe('audio/ogg');
    expect(
      readGeminiTranscript({
        candidates: [{ content: { parts: [{ audioTranscription: { words: [{ word: 'Je' }, { word: 'sers.' }] } }] } }],
      }),
    ).toBe('Je sers.');
    expect(whisperPrompt(['manchette']).length).toBeLessThan(700);
  });
});
