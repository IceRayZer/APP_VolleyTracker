import { describe, expect, it } from 'vitest';
import type { DictationHandlers } from './types';
import { createWebSpeechEngine, type RecognitionLike } from './web-speech';

class FakeRecognition implements RecognitionLike {
  static last: FakeRecognition | null = null;
  static count = 0;
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  unspokenPunctuation = false;
  onresult: RecognitionLike['onresult'] = null;
  onerror: RecognitionLike['onerror'] = null;
  onend: RecognitionLike['onend'] = null;
  onstart: RecognitionLike['onstart'] = null;
  constructor() {
    FakeRecognition.last = this;
    FakeRecognition.count += 1;
  }
  start() {
    this.onstart?.();
  }
  stop() {
    this.onend?.();
  }
  abort() {}
  emit(results: Array<[string, boolean]>, resultIndex = 0) {
    const list = results.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f }));
    this.onresult?.({ resultIndex, results: Object.assign(list, { length: list.length }) as never });
  }
}

function run() {
  FakeRecognition.count = 0;
  const events: string[] = [];
  const h: DictationHandlers = {
    onInterim: (t) => events.push(`interim:${t}`),
    onFinal: (t) => events.push(`final:${t}`),
    onState: (s) => events.push(`state:${s}`),
    onError: (e) => events.push(`error:${e.kind}`),
  };
  return { events, h, engine: createWebSpeechEngine({ ctor: () => FakeRecognition }) };
}

describe('dictée du navigateur', () => {
  it('configure le français, le texte provisoire et la ponctuation si disponible', async () => {
    const t = run();
    await t.engine.start(t.h);
    const r = FakeRecognition.last!;
    expect(r).toMatchObject({ lang: 'fr-FR', interimResults: true, unspokenPunctuation: true });
    expect(t.events).toContain('state:listening');
  });

  it('remonte le provisoire puis le définitif, sans doublon', async () => {
    const t = run();
    await t.engine.start(t.h);
    const r = FakeRecognition.last!;
    r.emit([['je rate mes', false]]);
    r.emit([['je rate mes manchettes', true]]);
    r.emit([['je rate mes manchettes', true], ['le service', false]], 0);
    expect(t.events.filter((e) => !e.startsWith('state'))).toEqual([
      'interim:je rate mes',
      'final:je rate mes manchettes',
      'interim:',
      'interim:le service',
    ]);
  });

  it('relance la reconnaissance quand elle s’arrête toute seule', async () => {
    const t = run();
    await t.engine.start(t.h);
    FakeRecognition.last!.onend?.();
    expect(FakeRecognition.count).toBe(2);
  });

  it('garde les mots provisoires à l’arrêt', async () => {
    const t = run();
    const session = await t.engine.start(t.h);
    FakeRecognition.last!.emit([['fin de phrase', false]]);
    await session.stop();
    expect(t.events).toContain('final:fin de phrase');
    expect(t.events.at(-1)).toBe('state:idle');
  });

  it('signale un micro refusé', async () => {
    const t = run();
    await t.engine.start(t.h);
    FakeRecognition.last!.onerror?.({ error: 'not-allowed' });
    expect(t.events).toContain('error:permission');
  });
});
