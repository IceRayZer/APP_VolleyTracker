import { addDays, dayNumber, isoDay } from './dates';
import type { Note } from './schemas';
import { POLARITE, SUJETS, type Etiquette, type Sujet } from './vocab';

/**
 * Règles de calcul des tendances de la Synthèse.
 *
 * L'IA rédige la Synthèse, mais les chiffres viennent d'ici : ils sont calculés de la même façon à
 * chaque fois, à partir des étiquettes posées sur tes notes, et chaque point renvoie à ses preuves.
 *
 * - Fenêtres : les 14 derniers jours (jour de la séance, aujourd'hui compris) face aux 14 d'avant.
 * - Chaque morceau de note étiqueté compte +1 (positif) ou −1 (négatif, lacune, à travailler,
 *   reproche) ; conseils, questions et affirmations ne comptent pas. Une remarque du coach compte double.
 * - Score d'un sujet = (positifs − négatifs) / (positifs + négatifs), de −1 à +1.
 * - Il faut au moins 3 mentions dans la fenêtre pour parler de tendance ; sinon « pas assez de notes ».
 * - Tendance : « progresse » si le score monte d'au moins 0,25, « recule » s'il baisse d'au moins 0,25,
 *   « stable » entre les deux, « nouveau » si le sujet n'avait pas assez de mentions avant.
 * - Forces : score d'au moins 0,5. Points à travailler : score négatif, le plus bas d'abord
 *   (à égalité, un sujet qui recule passe devant). La priorité n°1 est le premier point à travailler.
 * - Le sujet « autre » n'est jamais une force ni une priorité.
 */

export const TREND_RULES = {
  windowDays: 14,
  minMentions: 3,
  coachWeight: 2,
  delta: 0.25,
  forceScore: 0.5,
} as const;

export type Tendance = 'progresse' | 'recule' | 'stable' | 'nouveau' | 'pas-assez';

export interface WindowStats {
  /** Mentions comptées (+1 ou −1), sans pondération. */
  mentions: number;
  positifs: number;
  negatifs: number;
  /** De −1 à +1, null sans mention. */
  score: number | null;
}

export interface Preuve {
  noteId: string;
  segment: number;
  day: string;
  etiquette: Etiquette;
  citation: string;
}

export interface TrendRow {
  sujet: Sujet;
  current: WindowStats;
  previous: WindowStats;
  tendance: Tendance;
  /** Les 5 preuves les plus récentes de la fenêtre actuelle. */
  preuves: Preuve[];
}

export interface Trends {
  /** Du jour… au jour… de la fenêtre actuelle. */
  from: string;
  to: string;
  rows: TrendRow[];
  forces: Sujet[];
  aTravailler: Sujet[];
  priorite: Sujet | null;
}

interface Acc {
  mentions: number;
  pos: number;
  neg: number;
}

const empty = (): Acc => ({ mentions: 0, pos: 0, neg: 0 });

function stats(a: Acc): WindowStats {
  const total = a.pos + a.neg;
  return {
    mentions: a.mentions,
    positifs: a.pos,
    negatifs: a.neg,
    score: total === 0 ? null : Math.round(((a.pos - a.neg) / total) * 1000) / 1000,
  };
}

export function computeTrends(notes: readonly Note[], opts: { now?: number } = {}): Trends {
  const today = isoDay(opts.now ?? Date.now());
  const todayN = dayNumber(today);
  const { windowDays, minMentions, coachWeight, delta, forceScore } = TREND_RULES;

  const current = new Map<Sujet, Acc>();
  const previous = new Map<Sujet, Acc>();
  const preuves = new Map<Sujet, Preuve[]>();

  for (const note of notes) {
    if (note.deletedAt !== undefined || !note.analysis) continue;
    const age = todayN - dayNumber(note.day);
    if (age < 0 || age >= windowDays * 2) continue;
    const bucket = age < windowDays ? current : previous;
    note.analysis.segments.forEach((seg, index) => {
      const polarity = POLARITE[seg.etiquette];
      if (polarity === 0) return;
      const weight = seg.locuteur === 'coach' ? coachWeight : 1;
      const acc = bucket.get(seg.sujet) ?? empty();
      acc.mentions += 1;
      if (polarity > 0) acc.pos += weight;
      else acc.neg += weight;
      bucket.set(seg.sujet, acc);
      if (bucket === current) {
        const list = preuves.get(seg.sujet) ?? [];
        list.push({ noteId: note.id, segment: index, day: note.day, etiquette: seg.etiquette, citation: seg.citation });
        preuves.set(seg.sujet, list);
      }
    });
  }

  const rows: TrendRow[] = [];
  for (const sujet of SUJETS) {
    const cur = stats(current.get(sujet) ?? empty());
    const prev = stats(previous.get(sujet) ?? empty());
    if (cur.mentions === 0 && prev.mentions === 0) continue;
    let tendance: Tendance;
    if (cur.mentions < minMentions) tendance = 'pas-assez';
    else if (prev.mentions < minMentions) tendance = 'nouveau';
    else {
      const d = (cur.score ?? 0) - (prev.score ?? 0);
      tendance = d >= delta - 1e-9 ? 'progresse' : d <= -delta + 1e-9 ? 'recule' : 'stable';
    }
    const list = (preuves.get(sujet) ?? []).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
    rows.push({ sujet, current: cur, previous: prev, tendance, preuves: list.slice(0, 5) });
  }

  const solid = rows.filter((r) => r.sujet !== 'autre' && r.current.mentions >= minMentions);
  const forces = solid
    .filter((r) => (r.current.score ?? 0) >= forceScore)
    .sort((a, b) => (b.current.score ?? 0) - (a.current.score ?? 0) || b.current.mentions - a.current.mentions)
    .map((r) => r.sujet);
  const aTravailler = solid
    .filter((r) => (r.current.score ?? 0) < 0)
    .sort(
      (a, b) =>
        (a.current.score ?? 0) - (b.current.score ?? 0) ||
        Number(b.tendance === 'recule') - Number(a.tendance === 'recule') ||
        b.current.mentions - a.current.mentions,
    )
    .map((r) => r.sujet);

  return {
    from: addDays(today, -(windowDays - 1)),
    to: today,
    rows,
    forces,
    aTravailler,
    priorite: aTravailler[0] ?? null,
  };
}
