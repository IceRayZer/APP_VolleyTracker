import { describe, expect, it } from 'vitest';
import { AIError } from '../ai/errors';
import type { StructuredResult } from '../ai/gateway';
import { noteSchema, type Note } from '../data/schemas';
import {
  alignSegments,
  analyseNote,
  ANALYSE_PROMPT_VERSION,
  buildAnalyseRequest,
  keepResolved,
  sujetsOf,
  type AIAnalysis,
} from './analyse';

const T = 1_800_000_000_000;
const TEXT =
  'Bonne séance ce soir, mes services flottants passaient bien. Par contre je rate encore mes manchettes quand le ballon arrive fort. ' +
  'Le coach m’a dit de plier davantage les genoux. Est-ce que je dois reculer en réception ?';

function note(extra: Partial<Note> = {}): Note {
  return noteSchema.parse({ id: 'n_test0001', createdAt: T, updatedAt: T, day: '2026-12-15', text: TEXT, ...extra });
}

const SEGMENTS: AIAnalysis['segments'] = [
  { citation: 'mes services flottants passaient bien', etiquette: 'positif', sujet: 'service', locuteur: 'moi' },
  // Accents et ponctuation retouchés par l'IA : on retrouve quand même le passage.
  { citation: 'Le coach m a dit de plier davantage les genoux', etiquette: 'conseil', sujet: 'reception', locuteur: 'coach' },
  { citation: 'je rate encore mes manchettes quand le ballon arrive fort', etiquette: 'a-travailler', sujet: 'reception', locuteur: 'moi' },
  // Inventé : écarté.
  { citation: 'je suis le meilleur attaquant du club', etiquette: 'positif', sujet: 'attaque', locuteur: 'moi' },
  { citation: 'Est-ce que je dois reculer en réception ?', etiquette: 'question', sujet: 'placement', locuteur: 'moi' },
  // Doublon : écarté.
  { citation: 'mes services flottants passaient bien', etiquette: 'positif', sujet: 'service', locuteur: 'moi' },
];

describe('analyse des notes', () => {
  it('recale les citations sur le texte exact, dans l’ordre de la note, sans invention ni doublon', () => {
    const out = alignSegments(TEXT, SEGMENTS);
    expect(out.map((s) => s.citation)).toEqual([
      'mes services flottants passaient bien.',
      'je rate encore mes manchettes quand le ballon arrive fort.',
      'Le coach m’a dit de plier davantage les genoux.',
      'Est-ce que je dois reculer en réception ?',
    ]);
    expect(out[2]).toMatchObject({ etiquette: 'conseil', locuteur: 'coach' });
  });

  it('accepte un mot changé au milieu d’une longue citation, si le début et la fin collent', () => {
    const out = alignSegments(TEXT, [
      { citation: 'je rate toujours mes manchettes quand le ballon arrive fort', etiquette: 'lacune', sujet: 'reception', locuteur: 'moi' },
    ]);
    expect(out[0]?.citation).toBe('je rate encore mes manchettes quand le ballon arrive fort.');
  });

  it('sujets de la note : sans doublon, « autre » seulement s’il est seul', () => {
    const segs = alignSegments(TEXT, SEGMENTS);
    expect(sujetsOf(segs)).toEqual(['service', 'reception', 'placement']);
    expect(sujetsOf([{ etiquette: 'affirmation', sujet: 'autre', locuteur: 'moi', citation: 'x' }])).toEqual(['autre']);
  });

  it('une question résolue le reste après une nouvelle analyse', () => {
    const before = [{ etiquette: 'question' as const, sujet: 'placement' as const, locuteur: 'moi' as const, citation: 'Est-ce que je dois reculer ?', resolueLe: T }];
    const after = keepResolved(before, [{ etiquette: 'question', sujet: 'reception', locuteur: 'moi', citation: 'est-ce que je dois reculer' }]);
    expect(after[0]?.resolueLe).toBe(T);
  });

  it('la demande décrit la note, le match et le jour', () => {
    const req = buildAnalyseRequest(
      note({ kind: 'match', match: { adversaire: 'Les Requins', score: '25-20, 18-25, 15-12', resultat: 'victoire', poste: 'passeur' } }),
    );
    expect(req.task).toBe('analyse');
    const text = req.messages[0]?.text ?? '';
    expect(text).toContain('note de match');
    expect(text).toContain('contre Les Requins');
    expect(text).toContain('poste joué : Passeur');
    expect(text).toContain('2026-12-15');
    expect(text).toContain(TEXT);
  });

  it('pose l’analyse avec le modèle, la version des consignes et le résumé', async () => {
    const gateway = {
      generateStructured: async <T,>(): Promise<StructuredResult<T>> =>
        ({
          ok: true,
          data: { resume: 'Tu progresses au service.', segments: SEGMENTS } as T,
          meta: { text: '', provider: 'gemini', model: 'gemini-3.1-flash-lite', ms: 10 },
        }) as StructuredResult<T>,
    };
    const analysis = await analyseNote(note(), gateway, { now: T + 5 });
    expect(analysis).toMatchObject({
      at: T + 5,
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      promptVersion: ANALYSE_PROMPT_VERSION,
      resume: 'Tu progresses au service.',
    });
    expect(analysis.segments).toHaveLength(4);
  });

  it('erreur de l’IA transmise telle quelle ; citations toutes inventées = réponse invalide', async () => {
    const failing = {
      generateStructured: async <T,>(): Promise<StructuredResult<T>> => ({ ok: false, error: new AIError('quota', { retryAfterMs: 5000 }) }),
    };
    await expect(analyseNote(note(), failing)).rejects.toMatchObject({ kind: 'quota', retryAfterMs: 5000 });
    const inventing = {
      generateStructured: async <T,>(): Promise<StructuredResult<T>> =>
        ({
          ok: true,
          data: { resume: '', segments: [SEGMENTS[3]] } as T,
          meta: { text: '', provider: 'groq', model: 'x', ms: 1 },
        }) as StructuredResult<T>,
    };
    await expect(analyseNote(note(), inventing)).rejects.toMatchObject({ kind: 'invalid-output' });
  });
});
