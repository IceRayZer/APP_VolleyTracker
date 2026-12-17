import { afterEach, describe, expect, it, vi } from 'vitest';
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
  emit(results: Array<[string, boolean, number?]>, resultIndex = 0) {
    const list = results.map(([t, f, c]) => Object.assign([{ transcript: t, ...(c === undefined ? {} : { confidence: c }) }], { isFinal: f }));
    this.onresult?.({ resultIndex, results: Object.assign(list, { length: list.length }) as never });
  }
}

function run(continuous = true) {
  FakeRecognition.count = 0;
  const events: string[] = [];
  const h: DictationHandlers = {
    onInterim: (t) => events.push(`interim:${t}`),
    onFinal: (t) => events.push(`final:${t}`),
    onState: (s) => events.push(`state:${s}`),
    onError: (e) => events.push(`error:${e.kind}`),
  };
  return { events, h, engine: createWebSpeechEngine({ ctor: () => FakeRecognition, continuous: () => continuous }) };
}

afterEach(() => {
  vi.useRealTimers();
});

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

  it('Android : faux définitifs et phrase en double, écrite une seule fois à la fin de la phrase', async () => {
    const t = run(false);
    await t.engine.start(t.h);
    const r = FakeRecognition.last!;
    expect(r.continuous).toBe(false);
    r.emit([['mes', true, 0]]);
    r.emit([['mes services', true, 0]]);
    r.emit([['mes services passaient bien', true, 0.92], ['mes services passaient bien', true, 0.92]]);
    r.onend?.();
    const finals = t.events.filter((e) => e.startsWith('final:'));
    expect(finals).toEqual(['final:mes services passaient bien']);
    expect(t.events).toContain('interim:mes services');
    expect(FakeRecognition.count).toBe(2); // la phrase suivante relance une reconnaissance
  });

  it('iPhone : chaque résultat reprend tout le texte, la phrase n’est écrite qu’une fois', async () => {
    const t = run();
    const session = await t.engine.start(t.h);
    const r = FakeRecognition.last!;
    const a = 'je voudrais travailler ma réception';
    r.emit([[a, false]]);
    r.emit([[a, false], [`${a} et mon service`, false]]);
    r.emit([[a, false], [`${a} et mon service`, false], [`${a} et mon service en match`, false]]);
    expect(t.events.filter((e) => e.startsWith('interim:')).at(-1)).toBe(`interim:${a} et mon service en match`);
    await session.stop();
    expect(t.events.filter((e) => e.startsWith('final:'))).toEqual([`final:${a} et mon service en match`]);
  });

  it('arrêt lent (iPhone) : les derniers mots sont écrits une fois, rien ne revient après', async () => {
    vi.useFakeTimers();
    const t = run();
    const session = await t.engine.start(t.h);
    const r = FakeRecognition.last!;
    r.stop = () => {}; // le navigateur tarde à finir
    r.emit([['ma question au coach', false]]);
    const arret = session.stop();
    await vi.advanceTimersByTimeAsync(3000);
    await arret;
    // Écrits avant que le Coach lise et vide le champ, pas après.
    expect(t.events.filter((e) => e.startsWith('final:'))).toEqual(['final:ma question au coach']);
    r.emit([['ma question au coach', false]]);
    r.onend?.();
    expect(t.events.filter((e) => e.startsWith('final:'))).toEqual(['final:ma question au coach']);
    expect(t.events.at(-1)).toBe('state:idle');
    expect(FakeRecognition.count).toBe(1);
  });

  it('signale un micro refusé', async () => {
    const t = run();
    await t.engine.start(t.h);
    FakeRecognition.last!.onerror?.({ error: 'not-allowed' });
    expect(t.events).toContain('error:permission');
  });
});
