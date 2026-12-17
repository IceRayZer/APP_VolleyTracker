import { addDays, dayNumber, isoDay } from '../data/dates';
import type { Chantier, Note, Seance } from '../data/schemas';
import type { Trends } from '../data/trends';
import { POLARITE, SUJET_LABELS, type Sujet } from '../data/vocab';

/**
 * Chantiers : un point faible à la fois, avec un critère de réussite clair. Ils naissent de la
 * Synthèse (« En faire mon chantier »), du Coach ou de toi, et se ferment quand ton journal ne
 * parle plus de difficulté sur ce sujet et que tu confirmes que c'est réglé.
 *
 * Règles de la boucle :
 * - progression = difficultés notées sur ce sujet ces 14 derniers jours, face aux 14 d'avant,
 *   et exercices faits pour ce chantier ;
 * - au bout de 14 jours, si plus aucune difficulté n'est notée depuis 14 jours, l'app demande
 *   « Tu notes encore des soucis en … ? » ; « Oui, encore » repose la question 7 jours plus tard,
 *   « Non, c'est réglé » ferme le chantier.
 */

export const JOURS_AVANT_VERIFICATION = 14;
export const JOURS_ENTRE_DEUX_QUESTIONS = 7;
export const MAX_CHANTIERS_ACTIFS = 3;

/** Critère de réussite proposé par défaut, concret et vérifiable à l'entraînement. */
export const CRITERES: Record<Sujet, string> = {
  service: '8 services sur 10 dans le terrain, deux entraînements de suite.',
  reception: '7 réceptions sur 10 jouables pour la passe, à l’entraînement.',
  passe: '10 passes hautes de suite contre un mur, sans faute de main.',
  attaque: 'Ton élan en entier (pas d’appel + frappe) sans toucher le filet, 5 fois de suite.',
  contre: 'Saut au bon moment, mains au-dessus du filet, 5 contres de suite sans toucher le filet.',
  defense: 'Tu restes bas et tu remontes 7 ballons sur 10 en défense.',
  placement: 'Tu connais ta place à chaque rotation sans qu’on te la rappelle.',
  deplacements: 'Tu arrives arrêté et équilibré avant chaque touche de balle.',
  physique: 'Tu finis l’entraînement sans baisse de forme sur la fin.',
  prevention: 'Plus aucune douleur notée pendant 3 semaines.',
  mental: 'Après une faute, tu passes au point suivant en une respiration.',
  communication: 'Tu annonces « J’ai ! » sur chaque ballon que tu prends.',
  regles: 'Tu sais expliquer les fautes de rotation, de filet et de pied.',
  autre: 'Le point ne revient plus comme une difficulté dans ton journal pendant 2 semaines.',
};

export function chantiersActifs(chantiers: readonly Chantier[]): Chantier[] {
  return chantiers
    .filter((c) => c.deletedAt === undefined && c.statut === 'actif')
    .sort((a, b) => a.priorite - b.priorite || a.createdAt - b.createdAt);
}

/** Sujets que la Synthèse classe « à travailler » et qui n'ont pas encore de chantier ouvert. */
export function propositions(trends: Pick<Trends, 'aTravailler'>, chantiers: readonly Chantier[]): Sujet[] {
  const ouverts = new Set(chantiers.filter((c) => c.deletedAt === undefined && c.statut !== 'resolu').map((c) => c.sujet));
  return trends.aTravailler.filter((s) => s !== 'autre' && !ouverts.has(s)).slice(0, 3);
}

/** Priorité d'un nouveau chantier : juste après les chantiers actifs. */
export function prioriteSuivante(chantiers: readonly Chantier[]): number {
  const actifs = chantiersActifs(chantiers);
  return Math.min(9, (actifs.at(-1)?.priorite ?? 0) + 1);
}

export interface NouveauChantier {
  titre: string;
  sujet: Sujet;
  description?: string;
  statut: 'actif';
  priorite: number;
  critere: string;
  origine: Chantier['origine'];
  preuves: Array<{ noteId: string; segment?: number }>;
  fiches: string[];
}

export function nouveauChantier(
  sujet: Sujet,
  opts: { origine: Chantier['origine']; chantiers: readonly Chantier[]; description?: string; preuves?: Array<{ noteId: string; segment?: number }> },
): NouveauChantier {
  return {
    titre: SUJET_LABELS[sujet],
    sujet,
    ...(opts.description ? { description: opts.description } : {}),
    statut: 'actif',
    priorite: prioriteSuivante(opts.chantiers),
    critere: CRITERES[sujet],
    origine: opts.origine,
    preuves: (opts.preuves ?? []).slice(0, 5),
    fiches: [],
  };
}

/** Passe un chantier en priorité n°1 ; les autres actifs gardent leur ordre derrière. */
export function nouvellesPriorites(chantiers: readonly Chantier[], premierId: string): Map<string, number> {
  const actifs = chantiersActifs(chantiers);
  const ordre = [...actifs.filter((c) => c.id === premierId), ...actifs.filter((c) => c.id !== premierId)];
  return new Map(ordre.map((c, i) => [c.id, Math.min(9, i + 1)]));
}

export interface EtatChantier {
  depuisJours: number;
  exercicesFaits: number;
  difficultesRecentes: number;
  difficultesAvant: number;
  reussitesRecentes: number;
  derniereDifficulte?: string;
  /** L'app doit demander « Tu notes encore des soucis en … ? ». */
  aVerifier: boolean;
}

export function etatChantier(c: Chantier, notes: readonly Note[], seances: readonly Seance[], today: string): EtatChantier {
  const t = dayNumber(today);
  let difficultesRecentes = 0;
  let difficultesAvant = 0;
  let reussitesRecentes = 0;
  let derniereDifficulte: string | undefined;
  for (const n of notes) {
    if (n.deletedAt !== undefined || !n.analysis) continue;
    const age = t - dayNumber(n.day);
    if (age < 0) continue;
    for (const seg of n.analysis.segments) {
      if (seg.sujet !== c.sujet) continue;
      const p = POLARITE[seg.etiquette];
      if (p < 0) {
        if (age < 14) difficultesRecentes += 1;
        else if (age < 28) difficultesAvant += 1;
        if (!derniereDifficulte || n.day > derniereDifficulte) derniereDifficulte = n.day;
      } else if (p > 0 && age < 14) reussitesRecentes += 1;
    }
  }
  const exercicesFaits = seances
    .filter((s) => s.deletedAt === undefined)
    .flatMap((s) => s.blocs.flatMap((b) => b.items))
    .filter((it) => it.fait && it.chantierId === c.id).length;
  const depuisJours = t - dayNumber(isoDay(c.createdAt));
  const derniereQuestion = c.verifieLe !== undefined ? t - dayNumber(isoDay(c.verifieLe)) : Infinity;
  const aVerifier =
    c.statut === 'actif' &&
    depuisJours >= JOURS_AVANT_VERIFICATION &&
    difficultesRecentes === 0 &&
    derniereQuestion >= JOURS_ENTRE_DEUX_QUESTIONS;
  return {
    depuisJours,
    exercicesFaits,
    difficultesRecentes,
    difficultesAvant,
    reussitesRecentes,
    ...(derniereDifficulte ? { derniereDifficulte } : {}),
    aVerifier,
  };
}

/** La progression en une phrase, sans jargon. */
export function progressionEnClair(e: EtatChantier): string {
  const parts: string[] = [];
  if (e.difficultesAvant + e.difficultesRecentes === 0) parts.push('Aucune difficulté notée sur ce sujet ces 4 dernières semaines');
  else if (e.difficultesAvant > 0) parts.push(`Difficultés notées : ${e.difficultesAvant} les 2 semaines d’avant, ${e.difficultesRecentes} ces 2 dernières`);
  else parts.push(`${e.difficultesRecentes} difficulté${e.difficultesRecentes > 1 ? 's' : ''} notée${e.difficultesRecentes > 1 ? 's' : ''} ces 2 dernières semaines`);
  parts.push(e.exercicesFaits ? `${e.exercicesFaits} exercice${e.exercicesFaits > 1 ? 's' : ''} fait${e.exercicesFaits > 1 ? 's' : ''} pour ce chantier` : 'pas encore d’exercice fait');
  return `${parts.join(' · ')}.`;
}

/** « La question reviendra dans N jours. » : jour où l'app reposera la question. */
export function prochaineQuestion(c: Chantier, today: string): string {
  const depuis = isoDay(c.createdAt);
  const premier = addDays(depuis, JOURS_AVANT_VERIFICATION);
  const apres = c.verifieLe !== undefined ? addDays(isoDay(c.verifieLe), JOURS_ENTRE_DEUX_QUESTIONS) : premier;
  const jour = premier > apres ? premier : apres;
  return jour > today ? jour : today;
}
