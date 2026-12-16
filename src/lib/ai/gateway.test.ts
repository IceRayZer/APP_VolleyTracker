import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AIError } from './errors';
import { computeMode, createGateway, parseJsonLoose, type GatewayDeps } from './gateway';
import type { AIProvider, AIRequest, ProviderId } from './types';

type Step = string | AIError;

function fakeProvider(id: ProviderId, steps: Step[]): AIProvider & { calls: AIRequest[] } {
  const calls: AIRequest[] = [];
  return {
    id,
    label: id,
    calls,
    async generate({ request }) {
      calls.push(request);
      const next = steps.shift();
      if (next === undefined) throw new Error('plus de réponses prévues');
      if (next instanceof AIError) throw next;
      return next;
    },
    async listModels() {
      return [];
    },
  };
}

function deps(providers: AIProvider[], over: Partial<GatewayDeps> = {}): GatewayDeps {
  return {
    providers,
    getKey: () => 'cle-de-test',
    keyState: () => 'ready',
    isOnline: () => true,
    modelFor: (p) => `${p}-modele`,
    log: () => {},
    sleep: async () => {},
    now: () => 1_000_000,
    random: () => 0.5,
    ...over,
  };
}

const req: AIRequest = { task: 'coach', messages: [{ role: 'user', text: 'Bonjour' }] };

describe('porte d’entrée IA : texte', () => {
  it('répond avec le premier fournisseur', async () => {
    const g = createGateway(deps([fakeProvider('gemini', ['Salut']), fakeProvider('groq', [])]));
    const r = await g.generateText(req);
    expect(r).toMatchObject({ text: 'Salut', provider: 'gemini', model: 'gemini-modele' });
  });

  it('réessaie après une panne passagère, en espaçant', async () => {
    const sleep = vi.fn(async () => {});
    const gem = fakeProvider('gemini', [new AIError('server', { status: 503 }), 'OK']);
    const g = createGateway(deps([gem], { sleep }));
    await expect(g.generateText(req)).resolves.toMatchObject({ text: 'OK' });
    expect(sleep).toHaveBeenCalledWith(1000, undefined);
  });

  it('bascule vers Groq quand Gemini a épuisé son quota du jour', async () => {
    const gem = fakeProvider('gemini', [new AIError('quota', { status: 429, retryAfterMs: 3_600_000 })]);
    const grq = fakeProvider('groq', ['Réponse de secours']);
    const g = createGateway(deps([gem, grq]));
    const r = await g.generateText(req);
    expect(r.provider).toBe('groq');
    expect(gem.calls).toHaveLength(1);
    expect(g.cooldowns.get().gemini).toBe(1_000_000 + 3_600_000);
  });

  it('saute un fournisseur en pause tant que la pause dure', async () => {
    const gem = fakeProvider('gemini', [new AIError('quota', { retryAfterMs: 60_000 })]);
    const grq = fakeProvider('groq', ['un', 'deux']);
    const g = createGateway(deps([gem, grq]));
    await g.generateText(req);
    await g.generateText(req);
    expect(gem.calls).toHaveLength(1);
    expect(grq.calls).toHaveLength(2);
  });

  it('abandonne après 3 essais puis passe au suivant', async () => {
    const t = new AIError('timeout');
    const gem = fakeProvider('gemini', [t, t, t]);
    const grq = fakeProvider('groq', ['ok']);
    const g = createGateway(deps([gem, grq]));
    await expect(g.generateText(req)).resolves.toMatchObject({ provider: 'groq' });
    expect(gem.calls).toHaveLength(3);
  });

  it('ne réessaie pas une clé refusée', async () => {
    const gem = fakeProvider('gemini', [new AIError('auth', { status: 403 })]);
    const g = createGateway(deps([gem]));
    await expect(g.generateText(req)).rejects.toMatchObject({ kind: 'auth' });
    expect(gem.calls).toHaveLength(1);
  });

  it('signale le hors-ligne sans appeler personne', async () => {
    const gem = fakeProvider('gemini', []);
    const g = createGateway(deps([gem], { isOnline: () => false }));
    await expect(g.generateText(req)).rejects.toMatchObject({ kind: 'offline' });
    expect(gem.calls).toHaveLength(0);
  });

  it('distingue « pas de clé » et « clé verrouillée »', async () => {
    const none = createGateway(deps([fakeProvider('gemini', [])], { getKey: () => null, keyState: () => 'absent' }));
    await expect(none.generateText(req)).rejects.toMatchObject({ kind: 'no-key' });
    const locked = createGateway(deps([fakeProvider('gemini', [])], { getKey: () => null, keyState: () => 'locked' }));
    await expect(locked.generateText(req)).rejects.toMatchObject({ kind: 'locked' });
  });
});

describe('porte d’entrée IA : réponses structurées', () => {
  const schema = z.object({ reponse: z.string(), cartes: z.array(z.string()).max(5) });

  it('accepte un JSON valide, même entouré de balises', async () => {
    const gem = fakeProvider('gemini', ['```json\n{"reponse":"ok","cartes":["a"]}\n```']);
    const g = createGateway(deps([gem]));
    const r = await g.generateStructured(req, schema);
    expect(r.ok && r.data).toEqual({ reponse: 'ok', cartes: ['a'] });
    expect(gem.calls[0]?.json?.schema).toMatchObject({ type: 'object' });
  });

  it('redemande une fois quand le format est faux', async () => {
    const gem = fakeProvider('gemini', ['Voici ma réponse en texte', '{"reponse":"ok","cartes":[]}']);
    const g = createGateway(deps([gem]));
    const r = await g.generateStructured(req, schema);
    expect(r.ok).toBe(true);
    expect(gem.calls).toHaveLength(2);
    expect(gem.calls[1]?.messages.at(-1)?.text).toContain('ne respecte pas le format');
  });

  it('passe au secours puis rend le texte simple si rien ne va', async () => {
    const gem = fakeProvider('gemini', ['pas du json', 'toujours pas']);
    const grq = fakeProvider('groq', ['{"reponse":1}', 'Réponse en texte simple']);
    const g = createGateway(deps([gem, grq]));
    const r = await g.generateStructured(req, schema);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe('invalid-output');
      expect(r.text).toBe('Réponse en texte simple');
    }
  });

  it('ne plante jamais : une erreur revient comme résultat', async () => {
    const g = createGateway(deps([fakeProvider('gemini', [])], { isOnline: () => false }));
    const r = await g.generateStructured(req, schema);
    expect(r).toMatchObject({ ok: false });
  });
});

describe('mode de l’IA', () => {
  const base = { online: true, cooldowns: {}, now: 0 };
  it('complet avec une clé Gemini prête', () => {
    expect(computeMode({ ...base, keys: { gemini: 'ready', groq: 'absent' } }).level).toBe('complet');
  });
  it('secours quand Gemini est en pause et Groq prêt', () => {
    const m = computeMode({ ...base, cooldowns: { gemini: 10 }, keys: { gemini: 'ready', groq: 'ready' } });
    expect(m.level).toBe('secours');
  });
  it('dégradé hors ligne, sans clé, verrouillé ou à court de quota', () => {
    expect(computeMode({ ...base, online: false, keys: { gemini: 'ready', groq: 'ready' } }).reason).toBe('offline');
    expect(computeMode({ ...base, keys: { gemini: 'absent', groq: 'absent' } }).reason).toBe('no-key');
    expect(computeMode({ ...base, keys: { gemini: 'locked', groq: 'absent' } }).reason).toBe('locked');
    expect(computeMode({ ...base, cooldowns: { gemini: 10 }, keys: { gemini: 'ready', groq: 'absent' } }).reason).toBe('quota');
  });
});

describe('parseJsonLoose', () => {
  it('lit du JSON nu ou entre balises', () => {
    expect(parseJsonLoose('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonLoose('```\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});
