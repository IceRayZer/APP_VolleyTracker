import type { Fiche, Seance } from '../data/schemas';

/**
 * Le déroulé d'une séance, étape par étape : présentation de l'exercice, séries, repos, fin.
 * Les étapes minutées avancent toutes seules ; les autres attendent « Suivant ». Le temps est
 * compté avec des horodatages, donc juste même si le téléphone ralentit l'onglet.
 */

export type EtapeType = 'intro' | 'effort' | 'repos' | 'fin';

export interface Etape {
  type: EtapeType;
  /** Rang de l'exercice dans la séance (toutes parties confondues), -1 pour la fin. */
  exercice: number;
  ficheId?: string;
  titre: string;
  /** « Exercice 2 sur 4 », « Série 1 sur 3 », « Repos ». */
  libelle: string;
  /** Ce qu'il faut faire, en gros : « 8 par côté », « 30 s », « À ton rythme ». */
  consigne: string;
  /** Étape minutée (secondes). */
  dureeS?: number;
  /** Phrase dite à voix haute au début de l'étape. */
  annonce: string;
  /** Repères à garder en tête pendant l'exercice. */
  points: string[];
}

/** Repos entre deux séries quand la fiche n'en donne pas. */
export const REPOS_DEFAUT_S = 30;

/** « 30 s », « 45 secondes », « 1 min 30 », « 2 minutes », « 30-45 s » (on prend le bas) → secondes. */
export function lireDuree(texte: string | undefined): number | undefined {
  if (!texte) return undefined;
  const t = texte.toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const min = /(\d+(?:\.\d+)?)(?:\s*[-à]\s*\d+(?:\.\d+)?)?\s*(?:min|mn)[a-z]*/.exec(t);
  let total = min ? Math.round(Number(min[1]) * 60) : 0;
  const reste = min ? t.slice(min.index + min[0].length) : t;
  const sec = min
    ? /^\s*(?:et\s*)?(\d+)\s*(?:s|sec|secondes?|″|")?\b/.exec(reste)
    : /(\d+)(?:\s*[-à]\s*\d+)?\s*(?:s|sec|secondes?|″|")(?![a-zé])|^\s*(\d+)\s*$/.exec(reste);
  if (sec) total += Number(sec[1] ?? sec[2]);
  return total > 0 ? total : undefined;
}

/** Une durée à voix haute : « 45 secondes », « 1 minute 30 ». */
export function dureeParlee(s: number): string {
  if (s < 60) return `${s} secondes`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m} minute${m > 1 ? 's' : ''}${r ? ` ${r}` : ''}`;
}

export function formatDuree(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${String(r).padStart(2, '0')}` : `${m} min`;
}

/** Pour le minuteur : 1:05, 0:09. */
export function formatMinuteur(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

type Item = Seance['blocs'][number]['items'][number];

export function dosageEnClair(d: NonNullable<Item['dosage']> | undefined, dureeMin: number | undefined): string {
  if (!d || (!d.series && !d.repetitions && !d.duree)) return dureeMin ? `${dureeMin} minutes` : '';
  const quoi = d.repetitions ?? d.duree ?? '';
  return d.series && d.series > 1 ? `${d.series} séries de ${quoi}`.trim() : quoi;
}

/** Les items de la séance, dans l'ordre. */
export function itemsDe(seance: Pick<Seance, 'blocs'>): Item[] {
  return seance.blocs.flatMap((b) => b.items);
}

export function construireEtapes(seance: Pick<Seance, 'blocs'>, fiches: Map<string, Fiche>): Etape[] {
  const items = itemsDe(seance);
  const etapes: Etape[] = [];
  items.forEach((item, i) => {
    const fiche = fiches.get(item.ficheId);
    const titre = fiche?.titre ?? item.titre;
    const dosage = item.dosage ?? fiche?.dosage;
    const dureeMin = item.dureeMin ?? fiche?.dureeMin;
    const points = (fiche?.pointsCles.length ? fiche.pointsCles : fiche?.etapes ?? []).slice(0, 3);
    const enClair = dosageEnClair(dosage, dureeMin);
    etapes.push({
      type: 'intro',
      exercice: i,
      ficheId: item.ficheId,
      titre,
      libelle: `Exercice ${i + 1} sur ${items.length}`,
      consigne: enClair || 'À ton rythme',
      annonce: [`${titre}.`, enClair ? `${enClair}.` : '', points[0] ?? '', 'Touche Suivant quand tu es prêt.'].filter(Boolean).join(' '),
      points,
    });
    const series = dosage?.series ?? 1;
    const parSerie = dosage?.repetitions ?? dosage?.duree;
    const dureeSerie = dosage?.repetitions ? undefined : lireDuree(dosage?.duree);
    const repos = lireDuree(dosage?.repos) ?? (series > 1 ? REPOS_DEFAUT_S : undefined);
    if (parSerie) {
      for (let s = 1; s <= series; s += 1) {
        etapes.push({
          type: 'effort',
          exercice: i,
          ficheId: item.ficheId,
          titre,
          libelle: series > 1 ? `Série ${s} sur ${series}` : 'À toi',
          consigne: parSerie,
          ...(dureeSerie ? { dureeS: dureeSerie } : {}),
          annonce: series > 1 ? `Série ${s}. ${parSerie}.` : `C’est parti. ${parSerie}.`,
          points,
        });
        if (s < series && repos) {
          etapes.push({
            type: 'repos',
            exercice: i,
            ficheId: item.ficheId,
            titre,
            libelle: 'Repos',
            consigne: `Ensuite : série ${s + 1} sur ${series}`,
            dureeS: repos,
            annonce: `Repos, ${dureeParlee(repos)}.`,
            points,
          });
        }
      }
    } else {
      etapes.push({
        type: 'effort',
        exercice: i,
        ficheId: item.ficheId,
        titre,
        libelle: 'À toi',
        consigne: dureeMin ? `${dureeMin} min` : 'À ton rythme',
        ...(dureeMin ? { dureeS: Math.round(dureeMin * 60) } : {}),
        annonce: dureeMin ? `C’est parti pour ${dureeMin} minutes.` : 'C’est parti, à ton rythme. Touche Suivant quand tu as fini.',
        points,
      });
    }
  });
  etapes.push({ type: 'fin', exercice: -1, titre: 'Séance terminée', libelle: 'Bravo', consigne: '', annonce: 'Séance terminée. Bravo !', points: [] });
  return etapes;
}

/** Où reprendre : la présentation du premier exercice pas encore fait. */
export function indexDeReprise(etapes: Etape[], seance: Pick<Seance, 'blocs'>): number {
  const items = itemsDe(seance);
  const premier = items.findIndex((it) => !it.fait);
  if (premier < 0) return 0;
  const k = etapes.findIndex((e) => e.type === 'intro' && e.exercice === premier);
  return k < 0 ? 0 : k;
}

// --- Le temps ---------------------------------------------------------------------------------

export interface Chrono {
  index: number;
  /** Début de l'étape, décalé de la durée des pauses. */
  debut: number;
  /** En pause depuis… */
  pauseA?: number;
}

export function demarrer(index: number, now: number): Chrono {
  return { index, debut: now };
}

export function ecouleMs(c: Chrono, now: number): number {
  return (c.pauseA ?? now) - c.debut;
}

/** Temps restant d'une étape minutée, sinon null. */
export function restantMs(e: Etape, c: Chrono, now: number): number | null {
  return e.dureeS ? Math.max(0, e.dureeS * 1000 - ecouleMs(c, now)) : null;
}

export function pause(c: Chrono, now: number): Chrono {
  return c.pauseA === undefined ? { ...c, pauseA: now } : c;
}

export function reprendre(c: Chrono, now: number): Chrono {
  return c.pauseA === undefined ? c : { index: c.index, debut: c.debut + (now - c.pauseA) };
}

export function allerA(index: number, etapes: Etape[], now: number): Chrono {
  return demarrer(Math.max(0, Math.min(etapes.length - 1, index)), now);
}

/** Les exercices terminés quand on quitte l'étape `de` pour l'étape `vers`. */
export function exercicesFinis(etapes: Etape[], de: number, vers: number): number[] {
  if (vers <= de) return [];
  const finis = new Set<number>();
  for (let k = de; k < vers; k += 1) {
    const e = etapes[k]!;
    const suivante = etapes[k + 1];
    if (e.exercice >= 0 && suivante && suivante.exercice !== e.exercice) finis.add(e.exercice);
  }
  return [...finis];
}

/** Durée totale prévue (minutée seulement), pour l'affichage. */
export function dureePrevueMin(seance: Pick<Seance, 'blocs'>): number {
  return itemsDe(seance).reduce((s, i) => s + (i.dureeMin ?? 0), 0);
}
