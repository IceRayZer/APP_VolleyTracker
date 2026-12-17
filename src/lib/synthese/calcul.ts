import { addDays, dayNumber, isoDay, weekStart } from '../data/dates';
import type { Note, Seance, Segment } from '../data/schemas';
import { computeTrends, TREND_RULES, type Preuve, type Trends, type TrendRow } from '../data/trends';
import { POLARITE, SUJET_LABELS, type Locuteur, type Sujet } from '../data/vocab';

/**
 * La Synthèse, partie calculée : tout ce qui est chiffré vient d'ici, de la même façon à chaque
 * fois, à partir des étiquettes de tes notes. Chaque point garde ses preuves (la phrase exacte,
 * la date, la note). L'IA n'ajoute que la rédaction (voir redaction.ts), jamais de chiffre.
 */

/** Notes nécessaires avant de parler de priorité. */
export const MIN_NOTES_ANALYSEES = 3;
/** « Ce qu'on te dit » et la santé regardent les 4 dernières semaines. */
export const FENETRE_LONGUE = 28;

export function notesUtiles(notes: readonly Note[]): Note[] {
  return notes.filter((n) => n.deletedAt === undefined);
}

export function preuveDe(note: Note, segment: number, s: Segment): Preuve {
  return { noteId: note.id, segment, day: note.day, etiquette: s.etiquette, citation: s.citation };
}

function age(day: string, today: string): number {
  return dayNumber(today) - dayNumber(day);
}

// --- Priorité ---------------------------------------------------------------------------------

/** Le sujet comme sujet de phrase : « Ta réception », « Tes déplacements ». */
export const LE_SUJET: Record<Sujet, { nom: string; pluriel: boolean }> = {
  service: { nom: 'Ton service', pluriel: false },
  reception: { nom: 'Ta réception', pluriel: false },
  passe: { nom: 'Ta passe', pluriel: false },
  attaque: { nom: 'Ton attaque', pluriel: false },
  contre: { nom: 'Ton contre', pluriel: false },
  defense: { nom: 'Ta défense', pluriel: false },
  placement: { nom: 'Ton placement', pluriel: false },
  deplacements: { nom: 'Tes déplacements', pluriel: true },
  physique: { nom: 'Ton physique', pluriel: false },
  prevention: { nom: 'La prévention et la récup', pluriel: false },
  mental: { nom: 'Ton mental', pluriel: false },
  communication: { nom: 'Ta communication', pluriel: false },
  regles: { nom: 'Les règles', pluriel: true },
  autre: { nom: 'Ce sujet', pluriel: false },
};

/** Mentions et difficultés d'un sujet sur les 14 derniers jours, comptées une fois chacune. */
export function comptesBruts(notes: readonly Note[], sujet: Sujet, today: string): { mentions: number; difficultes: number } {
  let mentions = 0;
  let difficultes = 0;
  for (const n of notesUtiles(notes)) {
    const a = age(n.day, today);
    if (a < 0 || a >= TREND_RULES.windowDays || !n.analysis) continue;
    for (const s of n.analysis.segments) {
      if (s.sujet !== sujet || POLARITE[s.etiquette] === 0) continue;
      mentions += 1;
      if (POLARITE[s.etiquette] < 0) difficultes += 1;
    }
  }
  return { mentions, difficultes };
}

/** « Ta réception revient 7 fois en 2 semaines, dont 5 comme une difficulté. C'est ta priorité n°1. » */
export function phrasePriorite(row: TrendRow, bruts: { mentions: number; difficultes: number }): string {
  const { nom, pluriel } = LE_SUJET[row.sujet];
  const tendance =
    row.tendance === 'recule' ? ', et ça recule par rapport aux 2 semaines d’avant' : row.tendance === 'progresse' ? ', même si ça va déjà mieux qu’avant' : '';
  return `${nom} revien${pluriel ? 'nent' : 't'} ${bruts.mentions} fois en 2 semaines, dont ${bruts.difficultes} comme une difficulté${tendance}. C’est ta priorité n°1.`;
}

// --- Ce qu'on te dit --------------------------------------------------------------------------

export interface DitParLesAutres {
  sujet: Sujet;
  /** Qui l'a dit (coach, coéquipier, autre). */
  locuteurs: Locuteur[];
  /** Au moins deux personnes différentes disent la même chose. */
  plusieurs: boolean;
  /** Tu l'as noté toi-même comme une difficulté sur la même période. */
  tuLeDisAussi: boolean;
  preuves: Preuve[];
}

const RETOURS: Segment['etiquette'][] = ['conseil', 'reproche', 'a-travailler', 'lacune', 'negatif', 'positif'];

export function ceQuOnTeDit(notes: readonly Note[], today: string): DitParLesAutres[] {
  const groupes = new Map<Sujet, { locuteurs: Set<Locuteur>; preuves: Preuve[] }>();
  const moiNegatif = new Set<Sujet>();
  for (const note of notesUtiles(notes)) {
    const a = age(note.day, today);
    if (a < 0 || a >= FENETRE_LONGUE || !note.analysis) continue;
    note.analysis.segments.forEach((s, i) => {
      if (s.locuteur === 'moi') {
        if (POLARITE[s.etiquette] < 0) moiNegatif.add(s.sujet);
        return;
      }
      if (!RETOURS.includes(s.etiquette)) return;
      const g = groupes.get(s.sujet) ?? { locuteurs: new Set(), preuves: [] };
      g.locuteurs.add(s.locuteur);
      g.preuves.push(preuveDe(note, i, s));
      groupes.set(s.sujet, g);
    });
  }
  return [...groupes.entries()]
    .map(([sujet, g]) => ({
      sujet,
      locuteurs: [...g.locuteurs],
      plusieurs: g.locuteurs.size >= 2,
      tuLeDisAussi: moiNegatif.has(sujet),
      preuves: g.preuves.sort((x, y) => y.day.localeCompare(x.day)),
    }))
    .sort((a, b) => Number(b.plusieurs) - Number(a.plusieurs) || b.preuves.length - a.preuves.length);
}

// --- Physique et santé ------------------------------------------------------------------------

export interface Douleur {
  zone: string;
  fois: number;
  intensiteMax: number;
  derniere: string;
  /** Revient au moins deux fois : à surveiller. */
  revient: boolean;
  /** Forte ou qui revient souvent : conseiller un professionnel de santé. */
  voirUnPro: boolean;
  notes: string[];
}

export interface Sante {
  douleurs: Douleur[];
  fatigue: { actuelle: number | null; avant: number | null };
  /** Séances (notes d'entraînement, de match ou de séance perso, et séances faites) par semaine. */
  charge: { cetteSemaine: number; moyenneAvant: number; lourde: boolean };
}

function zoneNormale(z: string): string {
  return z
    .trim()
    .toLowerCase()
    .replace(/^(l'|l’|le |la |les |au |à la |aux )/, '')
    .replace(/\s+/g, ' ');
}

function moyenne(xs: number[]): number | null {
  return xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null;
}

/** Jours où tu as joué ou fait une séance : une note avec un type de séance, ou une séance faite. */
export function joursDeSeance(notes: readonly Note[], seances: readonly Seance[]): Set<string> {
  const jours = new Set<string>();
  for (const n of notesUtiles(notes)) if (n.contexte?.seance || n.kind === 'match' || n.kind === 'bilan') jours.add(n.day);
  for (const s of seances) if (s.deletedAt === undefined && s.statut === 'faite') jours.add(s.faiteLe ? isoDay(s.faiteLe) : s.date);
  return jours;
}

export function sante(notes: readonly Note[], seances: readonly Seance[], today: string): Sante {
  const zones = new Map<string, Douleur>();
  const fatigueAct: number[] = [];
  const fatigueAvant: number[] = [];
  for (const n of notesUtiles(notes)) {
    const a = age(n.day, today);
    if (a < 0) continue;
    const d = n.contexte?.douleur;
    if (d && d.intensite > 0 && a < FENETRE_LONGUE) {
      const k = zoneNormale(d.zone);
      const z = zones.get(k) ?? { zone: k, fois: 0, intensiteMax: 0, derniere: n.day, revient: false, voirUnPro: false, notes: [] };
      z.fois += 1;
      z.intensiteMax = Math.max(z.intensiteMax, d.intensite);
      if (n.day > z.derniere) z.derniere = n.day;
      z.notes.push(n.id);
      zones.set(k, z);
    }
    if (n.contexte?.fatigue !== undefined) {
      if (a < TREND_RULES.windowDays) fatigueAct.push(n.contexte.fatigue);
      else if (a < TREND_RULES.windowDays * 2) fatigueAvant.push(n.contexte.fatigue);
    }
  }
  const douleurs = [...zones.values()]
    .map((z) => ({ ...z, revient: z.fois >= 2, voirUnPro: z.intensiteMax >= 7 || z.fois >= 3 }))
    .sort((a, b) => b.fois - a.fois || b.intensiteMax - a.intensiteMax);

  const jours = joursDeSeance(notes, seances);
  const lundi = weekStart(today);
  const parSemaine = (debut: string) => [...jours].filter((j) => j >= debut && j <= addDays(debut, 6)).length;
  const cetteSemaine = parSemaine(lundi);
  const avant = [1, 2, 3].map((k) => parSemaine(addDays(lundi, -7 * k)));
  const moyenneAvant = Math.round((avant.reduce((s, x) => s + x, 0) / 3) * 10) / 10;
  return {
    douleurs,
    fatigue: { actuelle: moyenne(fatigueAct), avant: moyenne(fatigueAvant) },
    charge: { cetteSemaine, moyenneAvant, lourde: cetteSemaine >= 3 && cetteSemaine >= moyenneAvant * 1.5 },
  };
}

// --- Mental -----------------------------------------------------------------------------------

export interface PointMental {
  day: string;
  confiance?: number;
  humeur?: number;
}

export interface Mental {
  /** Une valeur par jour (moyenne du jour), du plus ancien au plus récent, sur 8 semaines. */
  serie: PointMental[];
  confiance: { actuelle: number | null; avant: number | null };
  humeur: { actuelle: number | null; avant: number | null };
  /** Ce que tu notes sur le mental comme difficulté : situations de stress qui reviennent. */
  difficultes: Preuve[];
}

export function mental(notes: readonly Note[], today: string): Mental {
  const parJour = new Map<string, { c: number[]; h: number[] }>();
  const c = { act: [] as number[], avant: [] as number[] };
  const h = { act: [] as number[], avant: [] as number[] };
  const difficultes: Preuve[] = [];
  for (const n of notesUtiles(notes)) {
    const a = age(n.day, today);
    if (a < 0 || a >= 56) continue;
    const ctx = n.contexte;
    if (ctx?.confiance !== undefined || ctx?.humeur !== undefined) {
      const j = parJour.get(n.day) ?? { c: [], h: [] };
      if (ctx.confiance !== undefined) j.c.push(ctx.confiance);
      if (ctx.humeur !== undefined) j.h.push(ctx.humeur);
      parJour.set(n.day, j);
      const fen = a < TREND_RULES.windowDays ? 'act' : a < TREND_RULES.windowDays * 2 ? 'avant' : null;
      if (fen && ctx.confiance !== undefined) c[fen].push(ctx.confiance);
      if (fen && ctx.humeur !== undefined) h[fen].push(ctx.humeur);
    }
    if (a < FENETRE_LONGUE) {
      n.analysis?.segments.forEach((s, i) => {
        if (s.sujet === 'mental' && POLARITE[s.etiquette] < 0) difficultes.push(preuveDe(n, i, s));
      });
    }
  }
  const serie = [...parJour.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, j]) => ({
      day,
      ...(j.c.length ? { confiance: moyenne(j.c)! } : {}),
      ...(j.h.length ? { humeur: moyenne(j.h)! } : {}),
    }));
  return {
    serie,
    confiance: { actuelle: moyenne(c.act), avant: moyenne(c.avant) },
    humeur: { actuelle: moyenne(h.act), avant: moyenne(h.avant) },
    difficultes: difficultes.sort((x, y) => y.day.localeCompare(x.day)).slice(0, 5),
  };
}

// --- Récaps -----------------------------------------------------------------------------------

export interface Recap {
  du: string;
  au: string;
  notes: number;
  seances: number;
  matchs: { joues: number; victoires: number; defaites: number };
  /** Sujets les plus réussis et les plus difficiles de la période, avec leur nombre de mentions. */
  reussites: Array<{ sujet: Sujet; fois: number }>;
  difficultes: Array<{ sujet: Sujet; fois: number }>;
  /** Score par sujet sur la période, et sur la période d'avant de même longueur. */
  evolution: Array<{ sujet: Sujet; avant: number | null; apres: number | null; mentions: number }>;
  /** Ce qui ressort à la fin de la période (priorité n°1 calculée ce jour-là). */
  prioriteSuivante: Sujet | null;
}

function scoresSur(notes: readonly Note[], du: string, au: string): Map<Sujet, { pos: number; neg: number; mentions: number }> {
  const m = new Map<Sujet, { pos: number; neg: number; mentions: number }>();
  for (const n of notesUtiles(notes)) {
    if (n.day < du || n.day > au || !n.analysis) continue;
    for (const s of n.analysis.segments) {
      const p = POLARITE[s.etiquette];
      if (p === 0) continue;
      const acc = m.get(s.sujet) ?? { pos: 0, neg: 0, mentions: 0 };
      acc.mentions += 1;
      if (p > 0) acc.pos += 1;
      else acc.neg += 1;
      m.set(s.sujet, acc);
    }
  }
  return m;
}

const score = (a: { pos: number; neg: number } | undefined) => (a && a.pos + a.neg ? Math.round(((a.pos - a.neg) / (a.pos + a.neg)) * 100) / 100 : null);

/** Récap d'une période ; `today` borne la fin (le mois en cours s'arrête à aujourd'hui). */
export function recap(notes: readonly Note[], seances: readonly Seance[], du: string, au: string, today: string = au): Recap {
  const dans = notesUtiles(notes).filter((n) => n.day >= du && n.day <= au);
  const jours = [...joursDeSeance(notes, seances)].filter((j) => j >= du && j <= au);
  const matchs = dans.filter((n) => n.kind === 'match');
  const actuel = scoresSur(notes, du, au);
  const longueur = dayNumber(au) - dayNumber(du) + 1;
  const precedent = scoresSur(notes, addDays(du, -longueur), addDays(du, -1));
  const entrees = [...actuel.entries()].filter(([s]) => s !== 'autre');
  const fin = new Date((Math.min(dayNumber(au), dayNumber(today)) * 86_400_000) + 12 * 3_600_000);
  return {
    du,
    au,
    notes: dans.length,
    seances: jours.length,
    matchs: {
      joues: matchs.length,
      victoires: matchs.filter((n) => n.match?.resultat === 'victoire').length,
      defaites: matchs.filter((n) => n.match?.resultat === 'defaite').length,
    },
    reussites: entrees
      .filter(([, a]) => a.pos > 0)
      .sort(([, a], [, b]) => b.pos - a.pos)
      .slice(0, 3)
      .map(([sujet, a]) => ({ sujet, fois: a.pos })),
    difficultes: entrees
      .filter(([, a]) => a.neg > 0)
      .sort(([, a], [, b]) => b.neg - a.neg)
      .slice(0, 3)
      .map(([sujet, a]) => ({ sujet, fois: a.neg })),
    evolution: entrees
      .map(([sujet, a]) => ({ sujet, avant: score(precedent.get(sujet)), apres: score(a), mentions: a.mentions }))
      .sort((x, y) => y.mentions - x.mentions),
    prioriteSuivante: computeTrends(notes, { now: fin.getTime() }).priorite,
  };
}

export function bornesSemaine(day: string): [string, string] {
  const lundi = weekStart(day);
  return [lundi, addDays(lundi, 6)];
}

export function bornesMois(day: string): [string, string] {
  const [y, m] = day.split('-').map(Number) as [number, number];
  const fin = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${y}-${String(m).padStart(2, '0')}-01`, `${y}-${String(m).padStart(2, '0')}-${String(fin).padStart(2, '0')}`];
}

/** Les 5 lignes du récap de la semaine (ou du mois), sans IA. */
export function lignesRecapSemaine(r: Recap, periode: 'semaine' | 'mois' = 'semaine'): string[] {
  const lignes = [
    `${r.notes} note${r.notes > 1 ? 's' : ''} et ${r.seances} jour${r.seances > 1 ? 's' : ''} de volley ou de séance${
      r.matchs.joues ? `, dont ${r.matchs.joues} match${r.matchs.joues > 1 ? 's' : ''} (${r.matchs.victoires} gagné${r.matchs.victoires > 1 ? 's' : ''})` : ''
    }.`,
  ];
  if (r.reussites.length) lignes.push(`Ce qui a marché : ${r.reussites.map((x) => `${SUJET_LABELS[x.sujet].toLowerCase()} (${x.fois})`).join(', ')}.`);
  if (r.difficultes.length) lignes.push(`Ce qui a coincé : ${r.difficultes.map((x) => `${SUJET_LABELS[x.sujet].toLowerCase()} (${x.fois})`).join(', ')}.`);
  const bouge = r.evolution.filter((e) => e.avant !== null && e.apres !== null && Math.abs(e.apres - e.avant) >= TREND_RULES.delta && e.mentions >= 2);
  if (bouge.length) {
    lignes.push(
      `Ce qui a bougé : ${bouge
        .slice(0, 3)
        .map((e) => `${SUJET_LABELS[e.sujet].toLowerCase()} ${e.apres! > e.avant! ? 'en mieux' : 'en moins bien'}`)
        .join(', ')}.`,
    );
  }
  lignes.push(
    r.prioriteSuivante
      ? `Priorité pour ${periode === 'semaine' ? 'la semaine' : 'le mois'} qui vient : ${SUJET_LABELS[r.prioriteSuivante].toLowerCase()}.`
      : 'Pas encore de priorité nette : continue à noter tes séances.',
  );
  return lignes.slice(0, 5);
}

// --- Saison -----------------------------------------------------------------------------------

export interface CaseSaison {
  mois: string;
  score: number | null;
  mentions: number;
}

/** La frise de la saison : un score par sujet et par mois (sujets les plus cités d'abord). */
export function frise(notes: readonly Note[], today: string, nbMois = 6): { mois: string[]; lignes: Array<{ sujet: Sujet; cases: CaseSaison[] }> } {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const mois: string[] = [];
  for (let k = nbMois - 1; k >= 0; k -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    mois.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const parMois = mois.map((mo) => scoresSur(notes, `${mo}-01`, bornesMois(`${mo}-01`)[1]));
  const total = new Map<Sujet, number>();
  parMois.forEach((pm) => pm.forEach((a, s) => total.set(s, (total.get(s) ?? 0) + a.mentions)));
  const sujets = [...total.entries()]
    .filter(([s]) => s !== 'autre')
    .sort((a, b) => b[1] - a[1])
    .map(([s]) => s);
  return {
    mois,
    lignes: sujets.map((sujet) => ({
      sujet,
      cases: mois.map((mo, i) => ({ mois: mo, score: score(parMois[i]!.get(sujet)), mentions: parMois[i]!.get(sujet)?.mentions ?? 0 })),
    })),
  };
}

// --- Tout ensemble ----------------------------------------------------------------------------

export interface SyntheseCalculee {
  today: string;
  /** La phrase de la priorité n°1, sans IA. */
  phrasePriorite: string | null;
  analysees: number;
  enAttente: number;
  trends: Trends;
  dits: DitParLesAutres[];
  sante: Sante;
  mental: Mental;
  semaine: Recap;
}

export function calculerSynthese(notes: readonly Note[], seances: readonly Seance[], now = Date.now()): SyntheseCalculee {
  const today = isoDay(now);
  const utiles = notesUtiles(notes);
  const [du, au] = bornesSemaine(today);
  const trends = computeTrends(utiles, { now });
  const rowPriorite = trends.rows.find((r) => r.sujet === trends.priorite);
  return {
    today,
    phrasePriorite: rowPriorite ? phrasePriorite(rowPriorite, comptesBruts(utiles, rowPriorite.sujet, today)) : null,
    analysees: utiles.filter((n) => n.analysis).length,
    enAttente: utiles.filter((n) => !n.analysis && n.pipeline.analyse !== 'sans-objet').length,
    trends,
    dits: ceQuOnTeDit(utiles, today),
    sante: sante(utiles, seances, today),
    mental: mental(utiles, today),
    semaine: recap(utiles, seances, du, au, today),
  };
}
