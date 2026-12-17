import { dayNumber } from '../data/dates';
import type { Fiche, Seance } from '../data/schemas';
import type { Lieu, Materiel, Niveau, Sujet } from '../data/vocab';
import { lireDuree } from '../seance/deroule';

/**
 * Choix des fiches du Programme, sans IA : mêmes règles à chaque fois, donc explicables.
 *
 * - Une fiche n'est proposée que si elle est faisable dans le cadre choisi : bon lieu, matériel
 *   disponible (le tien et celui du lieu), assez de joueurs, niveau au plus un cran au-dessus du tien.
 * - Parmi les fiches faisables, on classe : sert ton chantier (+6 si le geste est visé, +3 pour le
 *   domaine), favori (+4), à ton niveau (+2), faite il y a moins de 3 jours (−3, pour varier),
 *   et un petit tirage lié au jour (les séances changent d'un jour à l'autre mais pas dans la journée).
 * - « Pas pour moi » : jamais proposée.
 */

export interface Cadre {
  lieu: Lieu;
  partenaire: boolean;
  /** Ton matériel (profil). */
  materiel: readonly Materiel[];
  niveau: Niveau;
}

export interface Preferences {
  favoris: ReadonlySet<string>;
  ecartees: ReadonlySet<string>;
}

/** Une fiche notée « maison » se fait aussi en salle ; une fiche « dehors » se fait à la plage. */
export const LIEUX_COMPATIBLES: Record<Lieu, Lieu[]> = {
  salle: ['salle', 'maison'],
  maison: ['maison'],
  exterieur: ['exterieur', 'maison'],
  plage: ['plage', 'exterieur'],
};

/** Ce qu'on trouve sur place, en plus de ton matériel. */
export const MATERIEL_SUR_PLACE: Record<Lieu, Materiel[]> = {
  salle: ['ballon', 'filet', 'mur', 'plots', 'tapis', 'banc'],
  maison: ['mur'],
  exterieur: ['mur'],
  plage: ['ballon', 'filet'],
};

const RANG_NIVEAU: Record<Niveau, number> = { debutant: 0, intermediaire: 1, avance: 2 };

export function faisable(f: Fiche, c: Cadre): boolean {
  if (f.type !== 'exercice' || f.retiree) return false;
  if (!f.lieux.some((l) => LIEUX_COMPATIBLES[c.lieu].includes(l))) return false;
  const dispo = new Set<Materiel>(['aucun', ...c.materiel, ...MATERIEL_SUR_PLACE[c.lieu]]);
  if (!f.materiel.every((m) => dispo.has(m))) return false;
  if (f.avecBallon && !dispo.has('ballon')) return false;
  if (f.joueurs.min > (c.partenaire ? 2 : 1)) return false;
  return RANG_NIVEAU[f.niveau] - RANG_NIVEAU[c.niveau] <= 1;
}

/** Domaines qui servent un sujet quand le geste n'est pas noté sur la fiche. */
const DOMAINES_DU_SUJET: Partial<Record<Sujet, Array<Fiche['domaine']>>> = {
  physique: ['renfo', 'detente'],
  prevention: ['prevention'],
  mental: ['mental'],
  placement: ['placement'],
  deplacements: ['detente'],
  regles: ['placement'],
};

/** 2 : la fiche vise ce geste ; 1 : son domaine le sert ; 0 : sans rapport. */
export function sert(f: Fiche, sujet: Sujet): 0 | 1 | 2 {
  if (f.gestes.includes(sujet)) return 2;
  return DOMAINES_DU_SUJET[sujet]?.includes(f.domaine) ? 1 : 0;
}

/** Ce que tes séances faites disent de chaque fiche : dernière fois, dernier ressenti. */
export interface Historique {
  derniereFois: Map<string, string>;
  ressenti: Map<string, number>;
}

export function historiqueDe(seances: readonly Seance[]): Historique {
  const derniereFois = new Map<string, string>();
  const ressenti = new Map<string, number>();
  const faites = seances
    .filter((s) => s.deletedAt === undefined)
    .sort((a, b) => (a.faiteLe ?? a.updatedAt) - (b.faiteLe ?? b.updatedAt));
  for (const s of faites) {
    for (const it of s.blocs.flatMap((b) => b.items)) {
      if (!it.fait) continue;
      derniereFois.set(it.ficheId, s.date);
      if (it.ressenti !== undefined) ressenti.set(it.ficheId, it.ressenti);
    }
  }
  return { derniereFois, ressenti };
}

/** Nombre entre 0 et 1, toujours le même pour un même texte. */
export function tirage(texte: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i += 1) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

export interface Classement {
  sujet?: Sujet;
  prefs: Preferences;
  histo: Historique;
  niveau: Niveau;
  /** Le jour de la séance : sert au tirage et à l'écart avec la dernière fois. */
  jour: string;
  /** Bonus selon le texte de la fiche (échauffement, étirements…). */
  motif?: RegExp;
  /** « Autre proposition » : change le tirage sans changer le jour. */
  graine?: string;
}

export function noter(f: Fiche, c: Classement): number {
  let s = 0;
  if (c.sujet) s += sert(f, c.sujet) * 3;
  if (c.prefs.favoris.has(f.id)) s += 4;
  if (f.niveau === c.niveau) s += 2;
  if (c.motif && c.motif.test(`${f.titre} ${f.resume}`)) s += 2;
  const derniere = c.histo.derniereFois.get(f.id);
  if (derniere && dayNumber(c.jour) - dayNumber(derniere) < 3) s -= 3;
  return s + tirage(`${f.id}|${c.jour}|${c.graine ?? ''}`) * 1.5;
}

/** Fiches faisables, classées de la plus utile à la moins utile. */
export function classer(fiches: readonly Fiche[], cadre: Cadre, c: Classement, filtre: (f: Fiche) => boolean = () => true): Fiche[] {
  return fiches
    .filter((f) => !c.prefs.ecartees.has(f.id) && faisable(f, cadre) && filtre(f))
    .map((f) => ({ f, s: noter(f, c) }))
    .sort((a, b) => b.s - a.s || a.f.id.localeCompare(b.f.id))
    .map((x) => x.f);
}

/** Exercices pour un sujet de chantier, dans un cadre donné. */
export function fichesPourSujet(fiches: readonly Fiche[], sujet: Sujet, cadre: Cadre, c: Omit<Classement, 'sujet'>): Fiche[] {
  return classer(fiches, cadre, { ...c, sujet }, (f) => sert(f, sujet) > 0);
}

/** Durée d'une fiche en minutes : la sienne, sinon estimée depuis son dosage. */
export function dureeEstimee(f: Fiche, dosage: Fiche['dosage'] = f.dosage): number {
  const series = dosage?.series ?? 1;
  if (f.dureeMin) {
    const base = f.dosage?.series ?? series;
    return Math.max(1, Math.round((f.dureeMin * series) / base));
  }
  if (!dosage) return 5;
  const effort = (dosage.repetitions ? undefined : lireDuree(dosage.duree)) ?? 40;
  const repos = lireDuree(dosage.repos) ?? (series > 1 ? 30 : 0);
  return Math.max(2, Math.round((series * effort + (series - 1) * repos) / 60 + 1));
}

export interface Ajustement {
  dosage?: NonNullable<Fiche['dosage']>;
  /** La phrase qui explique le changement, à ajouter à la raison de l'exercice. */
  note?: string;
}

/**
 * Boucle de progression : selon ta dernière note de difficulté (1 très facile … 5 très dur),
 * la variante plus facile ou plus dure de la fiche, sinon une série de moins ou de plus.
 */
export function ajuster(f: Fiche, ressenti: number | undefined): Ajustement {
  const dosage = f.dosage;
  const avecSeries = (n: number) => (dosage?.series ? { ...dosage, series: Math.min(6, Math.max(1, dosage.series + n)) } : dosage);
  const garder = dosage ? { dosage } : {};
  if (ressenti === undefined || ressenti === 3) return garder;
  if (ressenti >= 4) {
    const facile = f.variantes.plusFacile[0];
    if (facile) return { ...garder, note: `C’était dur la dernière fois : commence par « ${facile} »` };
    const d = avecSeries(-1);
    return d && d.series !== dosage?.series ? { dosage: d, note: 'C’était dur la dernière fois : une série de moins' } : garder;
  }
  const dur = f.variantes.plusDur[0];
  if (dur) return { ...garder, note: `Facile la dernière fois : passe à « ${dur} »` };
  const d = avecSeries(1);
  return d && d.series !== dosage?.series ? { dosage: d, note: 'Facile la dernière fois : une série de plus' } : garder;
}
