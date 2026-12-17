import { describe, expect, it } from 'vitest';
import { noteSchema, type Note, type Segment } from '../data/schemas';
import { filterNotes, matchesQuery, parseQuery, questionsOf, sujetOfTerm } from './search';

const T = 1_800_000_000_000;
let n = 0;
function note(day: string, text: string, segments: Segment[] = [], extra: Partial<Note> = {}): Note {
  n += 1;
  return noteSchema.parse({
    id: `n_test${String(n).padStart(4, '0')}`,
    createdAt: T + n,
    updatedAt: T + n,
    day,
    text,
    sujets: [...new Set(segments.map((s) => s.sujet))],
    ...(segments.length
      ? { analysis: { at: T, provider: 'gemini', model: 'm', promptVersion: 1, segments } }
      : {}),
    ...extra,
  });
}
const seg = (etiquette: Segment['etiquette'], sujet: Segment['sujet'], citation: string, locuteur: Segment['locuteur'] = 'moi'): Segment => ({
  etiquette,
  sujet,
  citation,
  locuteur,
});

const NOTES = [
  note('2026-12-15', 'Le coach m’a dit de monter les mains plus tôt au contre.', [
    seg('conseil', 'contre', 'Le coach m’a dit de monter les mains plus tôt au contre', 'coach'),
  ]),
  note('2026-12-12', 'J’ai bien contré deux fois, super sensation.', [seg('positif', 'contre', 'J’ai bien contré deux fois')]),
  note('2026-12-01', 'Mes manchettes partent dans tous les sens. Comment mieux orienter ?', [
    seg('a-travailler', 'reception', 'Mes manchettes partent dans tous les sens'),
    seg('question', 'reception', 'Comment mieux orienter ?'),
  ]),
  note('2026-12-16', 'Séance muscu : squats et gainage.'),
];

describe('recherche dans le journal', () => {
  it('reconnaît les mots du volley et leurs synonymes', () => {
    expect(sujetOfTerm('bloc')).toBe('contre');
    expect(sujetOfTerm('manchettes')).toBe('reception');
    expect(sujetOfTerm('smash')).toBe('attaque');
    expect(sujetOfTerm('dossier')).toBeNull();
  });

  it('« tout ce qu’on m’a dit sur mon bloc » : les conseils reçus sur le contre', () => {
    const q = parseQuery('Tout ce qu’on m’a dit sur mon bloc');
    expect(q).toMatchObject({ heard: true, sujets: ['contre'], terms: ['bloc'] });
    const hits = NOTES.filter((x) => matchesQuery(x, q));
    expect(hits.map((x) => x.text)).toEqual(['Le coach m’a dit de monter les mains plus tôt au contre.']);
  });

  it('mots-clés sans accents ni majuscules, tous requis', () => {
    expect(NOTES.filter((x) => matchesQuery(x, parseQuery('SEANCE muscu'))).length).toBe(1);
    expect(NOTES.filter((x) => matchesQuery(x, parseQuery('manchette orienter'))).length).toBe(1);
    expect(NOTES.filter((x) => matchesQuery(x, parseQuery('manchette passeur'))).length).toBe(0);
  });

  it('filtres par étiquette, sujet et période, plus récent d’abord', () => {
    const base = { filtre: 'tout', sujet: 'tous', periode: 'tout', query: '', today: '2026-12-17' } as const;
    expect(filterNotes(NOTES, base).map((x) => x.day)).toEqual(['2026-12-16', '2026-12-15', '2026-12-12', '2026-12-01']);
    expect(filterNotes(NOTES, { ...base, filtre: 'positif' })).toHaveLength(1);
    expect(filterNotes(NOTES, { ...base, filtre: 'a-travailler' })[0]?.day).toBe('2026-12-01');
    expect(filterNotes(NOTES, { ...base, filtre: 'conseils' })[0]?.day).toBe('2026-12-15');
    expect(filterNotes(NOTES, { ...base, sujet: 'contre' })).toHaveLength(2);
    expect(filterNotes(NOTES, { ...base, periode: '7j' })).toHaveLength(3);
    const deleted = { ...NOTES[0]!, deletedAt: T + 99 };
    expect(filterNotes([deleted], base)).toHaveLength(0);
  });

  it('« Mes questions » : ouvertes d’un côté, résolues de l’autre', () => {
    const resolvedNote = note('2026-12-10', 'Faut-il sauter au service ?', [
      { ...seg('question', 'service', 'Faut-il sauter au service ?'), resolueLe: T },
    ]);
    const { open, resolved } = questionsOf([...NOTES, resolvedNote]);
    expect(open.map((q) => q.segment.citation)).toEqual(['Comment mieux orienter ?']);
    expect(resolved.map((q) => q.segment.citation)).toEqual(['Faut-il sauter au service ?']);
  });
});
