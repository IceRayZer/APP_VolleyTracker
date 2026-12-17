import { describe, expect, it, vi } from 'vitest';
import { classifyClose, createGeminiLiveEngine, type GeminiLiveDeps, type SocketLike } from './gemini-live';
import type { DictationHandlers } from './types';

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  binaryType = 'blob';
  readyState = 0;
  sent: unknown[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  // Côté « serveur »
  openNow() {
    this.readyState = 1;
    this.onopen?.({});
  }
  push(msg: unknown) {
    this.onmessage?.({ data: new TextEncoder().encode(JSON.stringify(msg)).buffer });
  }
  drop(code: number, reason: string) {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  audioCount() {
    return this.sent.filter((m) => (m as { realtimeInput?: { audio?: unknown } }).realtimeInput?.audio).length;
  }
}

function setup(over: Partial<GeminiLiveDeps> = {}) {
  FakeSocket.all = [];
  let emit: (pcm: ArrayBuffer) => void = () => {};
  const micStop = vi.fn(async () => {});
  const deps: GeminiLiveDeps = {
    getKey: () => 'AIzaCle',
    keyLocked: () => false,
    isOnline: () => true,
    model: () => 'gemini-3.5-transcribe-live',
    mode: () => 'SMART',
    vocabulary: ['manchette', 'libéro'],
    mic: async (onChunk) => {
      emit = onChunk;
      return { contextRate: 16000, stop: micStop };
    },
    socket: (url) => new FakeSocket(url),
    ...over,
  };
  const events: string[] = [];
  const handlers: DictationHandlers = {
    onInterim: (t) => events.push(`interim:${t}`),
    onFinal: (t, c) => events.push(`final${c ? '+' : ''}:${t}`),
    onState: (s) => events.push(`state:${s}`),
    onError: (e) => events.push(`error:${e.kind}`),
  };
  const engine = createGeminiLiveEngine(deps);
  return { engine, handlers, events, micStop, emit: (n = 1) => { for (let i = 0; i < n; i++) emit(new Int16Array(1600).buffer); } };
}

describe('dictée Gemini en direct', () => {
  it('envoie la configuration (français, mode Smart, vocabulaire) puis le son mis en attente', async () => {
    const t = setup();
    await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    expect(ws.url).toContain('BidiGenerateContent?key=AIzaCle');
    t.emit(3); // le micro parle avant que la connexion soit prête
    ws.openNow();
    expect(ws.sent[0]).toMatchObject({
      setup: {
        model: 'models/gemini-3.5-transcribe-live',
        inputAudioTranscription: { mode: 'SMART', languageCodes: ['fr-FR'], customVocabulary: ['manchette', 'libéro'] },
      },
    });
    expect(ws.audioCount()).toBe(0);
    ws.push({ setupComplete: {} });
    expect(ws.audioCount()).toBe(3);
    expect(t.events).toContain('state:listening');
    t.emit(2);
    expect(ws.audioCount()).toBe(5);
    expect(ws.sent[1]).toMatchObject({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000' } } });
  });

  it('affiche les mots provisoires puis le texte définitif, et repart à zéro au tour suivant', async () => {
    const t = setup();
    await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    ws.openNow();
    ws.push({ setupComplete: {} });
    ws.push({ serverContent: { interimInputTranscription: { text: 'je rate' } } });
    ws.push({ serverContent: { interimInputTranscription: { text: 'je rate mes manchettes' } } });
    ws.push({ serverContent: { inputTranscription: { text: 'Je rate mes manchettes,' } } });
    ws.push({ serverContent: { interimInputTranscription: { text: 'Je rate mes manchettes, quand' } } });
    ws.push({ serverContent: { inputTranscription: { text: ' quand le service flotte.' } } });
    ws.push({ serverContent: { turnComplete: true } });
    ws.push({ serverContent: { inputTranscription: { text: 'Deuxième phrase.' } } });
    expect(t.events.filter((e) => !e.startsWith('state'))).toEqual([
      'interim:je rate',
      'interim:je rate mes manchettes',
      'final:Je rate mes manchettes,',
      'interim:quand',
      'final+: quand le service flotte.',
      'final:Deuxième phrase.',
    ]);
  });

  it('à l’arrêt : coupe le micro, signale la fin du son et garde les mots encore provisoires', async () => {
    const t = setup();
    const session = await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    ws.openNow();
    ws.push({ setupComplete: {} });
    ws.push({ serverContent: { interimInputTranscription: { text: 'dernier mot' } } });
    const stopping = session.stop();
    await vi.waitFor(() => expect(ws.sent.some((m) => (m as { realtimeInput?: { audioStreamEnd?: boolean } }).realtimeInput?.audioStreamEnd)).toBe(true));
    ws.push({ serverContent: { turnComplete: true } });
    await stopping;
    expect(t.micStop).toHaveBeenCalled();
    expect(t.events).toContain('final:dernier mot');
    expect(t.events.at(-1)).toBe('state:idle');
    expect(ws.readyState).toBe(3);
  });

  it('après l’arrêt, un message en retard n’écrit plus rien (le Coach a déjà vidé le champ)', async () => {
    const t = setup();
    const session = await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    ws.openNow();
    ws.push({ setupComplete: {} });
    ws.push({ serverContent: { inputTranscription: { text: 'Comment mieux recevoir ?' } } });
    const stopping = session.stop();
    await vi.waitFor(() => expect(ws.sent.some((m) => (m as { realtimeInput?: { audioStreamEnd?: boolean } }).realtimeInput?.audioStreamEnd)).toBe(true));
    ws.push({ serverContent: { turnComplete: true } });
    await stopping;
    ws.push({ serverContent: { inputTranscription: { text: 'Comment mieux recevoir ?' } } });
    ws.push({ serverContent: { interimInputTranscription: { text: 'Comment' } } });
    expect(t.events.filter((e) => !e.startsWith('state'))).toEqual(['final:Comment mieux recevoir ?']);
  });

  it('refuse sans réseau, sans clé ou avec une clé verrouillée', async () => {
    await expect(setup({ isOnline: () => false }).engine.start(setup().handlers)).rejects.toMatchObject({ kind: 'offline' });
    await expect(setup({ getKey: () => null }).engine.start(setup().handlers)).rejects.toMatchObject({ kind: 'no-key' });
    await expect(setup({ getKey: () => null, keyLocked: () => true }).engine.start(setup().handlers)).rejects.toMatchObject({ kind: 'locked' });
  });

  it('se reconnecte après une coupure réseau, sans perdre les mots provisoires', async () => {
    const timers: Array<() => void> = [];
    const t = setup({ setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: () => {} });
    await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    ws.openNow();
    ws.push({ setupComplete: {} });
    ws.push({ serverContent: { interimInputTranscription: { text: 'coupé en plein' } } });
    ws.drop(1006, '');
    expect(t.events).toContain('final:coupé en plein');
    expect(t.events).toContain('state:reconnecting');
    t.emit(2); // le son continue d'arriver pendant la reconnexion
    timers.forEach((fn) => fn());
    const ws2 = FakeSocket.all.at(-1)!;
    expect(ws2).not.toBe(ws);
    ws2.openNow();
    ws2.push({ setupComplete: {} });
    expect(ws2.audioCount()).toBe(2);
  });

  it('s’arrête avec un message clair si la clé ou le quota bloquent', async () => {
    const t = setup();
    await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    ws.openNow();
    ws.drop(1008, 'Quota exceeded for quota metric');
    await vi.waitFor(() => expect(t.events).toContain('state:idle'));
    expect(t.events).toContain('error:quota');
  });

  it('relève la session avant la limite de 10 minutes', async () => {
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const t = setup({ setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {} });
    await t.engine.start(t.handlers);
    const ws = FakeSocket.all[0]!;
    ws.openNow();
    ws.push({ setupComplete: {} });
    const rotate = timers.find((x) => x.ms === 9 * 60 * 1000);
    expect(rotate).toBeDefined();
    rotate!.fn();
    const ws2 = FakeSocket.all.at(-1)!;
    ws2.openNow();
    ws2.push({ setupComplete: {} });
    t.emit(1);
    expect(ws2.audioCount()).toBe(1);
    expect(ws.sent.some((m) => (m as { realtimeInput?: { audioStreamEnd?: boolean } }).realtimeInput?.audioStreamEnd)).toBe(true);
  });
});

describe('classifyClose', () => {
  it('reconnaît les causes de fermeture', () => {
    expect(classifyClose(1000, '')).toBeNull();
    expect(classifyClose(1008, 'API key not valid')?.kind).toBe('auth');
    expect(classifyClose(1011, 'RESOURCE_EXHAUSTED')?.kind).toBe('quota');
    expect(classifyClose(1008, 'models/x is not found for API version v1beta')?.kind).toBe('model');
    expect(classifyClose(1006, '')?.kind).toBe('network');
  });
});
