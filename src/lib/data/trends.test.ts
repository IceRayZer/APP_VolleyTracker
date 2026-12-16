import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import type { Note, Segment } from './schemas';
import { computeTrends } from './trends';

const NOW = new Date(2026, 11, 16, 20, 0).getTime();
const TODAY = '2026-12-16';
let n = 0;

function note(daysAgo: number, segments: Array<Partial<Segment> & Pick<Segment, 'etiquette' | 'sujet'>>, extra: Partial<Note> = {}): Note {
  n++;
  return {
    id: `n_test${n}`,
    createdAt: 1,
    updatedAt: 1,
    kind: 'bilan',
    day: addDays(TODAY, -daysAgo),
    text: '',
    edited: false,
    pipeline: { transcription: 'faite', analyse: 'faite' },
    sujets: [],
    tags: [],
    links: { fiches: [], chantiers: [] },
    analysis: {
      at: 1,
      provider: 'gemini',
      model: 'm',
      promptVersion: 1,
      segments: segments.map((s) => ({ locuteur: 'moi', citation: `${s.etiquette} ${s.sujet}`, ...s })),
    },
    ...extra,
  };
}

const neg = (sujet: Segment['sujet'], locuteur: Segment['locuteur'] = 'moi') => ({ etiquette: 'lacune' as const, sujet, locuteur });
const pos = (sujet: Segment['sujet']) => ({ etiquette: 'positif' as const, sujet });

describe('tendances de la Synthèse', () => {
  it('compare les 14 derniers jours aux 14 d’avant', () => {
    const notes = [
      // Avant : réception très difficile.
      note(20, [neg('reception'), neg('reception'), neg('reception')]),
      note(16, [neg('reception'), pos('reception')]),
      // Maintenant : plutôt réussie.
      note(3, [pos('reception'), pos('reception'), neg('reception')]),
      note(0, [pos('reception')]),
    ];
    const t = computeTrends(notes, { now: NOW });
    const row = t.rows.find((r) => r.sujet === 'reception')!;
    expect(t.from).toBe('2026-12-03');
    expect(t.to).toBe(TODAY);
    expect(row.previous).toEqual({ mentions: 5, positifs: 1, negatifs: 4, score: -0.6 });
    expect(row.current).toEqual({ mentions: 4, positifs: 3, negatifs: 1, score: 0.5 });
    expect(row.tendance).toBe('progresse');
    expect(t.forces).toEqual(['reception']);
    expect(t.priorite).toBeNull();
    // Preuves : les plus récentes d'abord.
    expect(row.preuves[0]?.day).toBe(TODAY);
  });

  it('une remarque du coach compte double, et la priorité n°1 est le sujet le plus en difficulté', () => {
    const notes = [
      note(2, [neg('service'), pos('service'), pos('service')]),
      note(1, [neg('service', 'coach')]),
      note(1, [neg('passe'), neg('passe'), neg('passe'), pos('passe')]),
    ];
    const t = computeTrends(notes, { now: NOW });
    const service = t.rows.find((r) => r.sujet === 'service')!;
    expect(service.current).toMatchObject({ mentions: 4, positifs: 2, negatifs: 3, score: -0.2 });
    expect(service.tendance).toBe('nouveau');
    expect(t.aTravailler).toEqual(['passe', 'service']);
    expect(t.priorite).toBe('passe');
  });

  it('pas de tendance sous 3 mentions, ni pour les notes supprimées, futures ou sans analyse', () => {
    const notes = [
      note(1, [neg('contre'), neg('contre')]),
      note(1, [neg('contre'), neg('contre')], { deletedAt: 5 }),
      note(-2, [neg('contre')]),
      { ...note(1, [neg('contre')]), analysis: undefined },
      note(40, [neg('contre'), neg('contre'), neg('contre')]),
    ];
    const t = computeTrends(notes, { now: NOW });
    const contre = t.rows.find((r) => r.sujet === 'contre')!;
    expect(contre.current.mentions).toBe(2);
    expect(contre.previous.mentions).toBe(0);
    expect(contre.tendance).toBe('pas-assez');
    expect(t.priorite).toBeNull();
  });

  it('conseils, questions et affirmations ne comptent pas ; « autre » n’est jamais une priorité', () => {
    const notes = [
      note(1, [
        { etiquette: 'conseil', sujet: 'defense' },
        { etiquette: 'question', sujet: 'defense' },
        neg('autre'),
        neg('autre'),
        neg('autre'),
      ]),
    ];
    const t = computeTrends(notes, { now: NOW });
    expect(t.rows.find((r) => r.sujet === 'defense')).toBeUndefined();
    expect(t.rows.find((r) => r.sujet === 'autre')?.current.score).toBe(-1);
    expect(t.aTravailler).toEqual([]);
  });

  it('recule et stable', () => {
    const notes = [
      note(18, [pos('attaque'), pos('attaque'), pos('attaque')]),
      note(2, [pos('attaque'), neg('attaque'), neg('attaque')]),
      note(18, [pos('mental'), pos('mental'), neg('mental')]),
      note(2, [pos('mental'), pos('mental'), neg('mental')]),
    ];
    const t = computeTrends(notes, { now: NOW });
    expect(t.rows.find((r) => r.sujet === 'attaque')?.tendance).toBe('recule');
    expect(t.rows.find((r) => r.sujet === 'mental')?.tendance).toBe('stable');
  });
});
