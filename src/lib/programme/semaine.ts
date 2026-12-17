import { addDays, dayNumber } from '../data/dates';
import type { Profil, Programme, Seance } from '../data/schemas';
import { chantiersActifs } from './chantiers';
import { composerSeance, estJourDeVolley, type But, type Situation } from './composer';
import { historiqueDe } from './selection';

/**
 * Ma semaine : un plan léger construit autour de tes jours de volley.
 *
 * - Jours de volley (profil) : rien à ajouter, c'est ton entraînement ou ton match.
 * - Séances perso (profil, 2 par défaut, 5 au plus), placées sur les autres jours restants.
 *   Un jour « libre » reçoit une séance complète de 25 min, le lendemain d'un volley une récup de
 *   10 min, la veille d'un volley une séance légère de 15 min (sans renfo ni sauts). On préfère les
 *   séances complètes et on évite deux séances perso collées (voir noterCombinaison).
 * - Les jours déjà passés de la semaine ne reçoivent rien.
 */

export const JOURS_COURTS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;
export const JOURS_LONGS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

export const SEANCES_PERSO_DEFAUT = 2;
export const MINUTES: Record<Exclude<But, 'avant-match'>, number> = { complete: 25, legere: 15, recup: 10 };

export type TypeJour = 'volley' | 'perso' | 'repos';

export interface JourPlan {
  date: string;
  index: number;
  type: TypeJour;
  but?: Exclude<But, 'avant-match'>;
}

function role(date: string, profil: Profil): Exclude<But, 'avant-match'> {
  if (estJourDeVolley(addDays(date, 1), profil)) return 'legere';
  if (estJourDeVolley(addDays(date, -1), profil)) return 'recup';
  return 'complete';
}

const VALEUR: Record<Exclude<But, 'avant-match'>, number> = { complete: 3, recup: 2, legere: 1 };

/**
 * Note d'un choix de jours : la valeur de chaque séance (complète 3, récup 2, légère 1), moins 2 par
 * paire de séances perso collées ; à égalité, le plus grand écart minimal entre deux séances l'emporte.
 */
export function noterCombinaison(choix: Array<{ index: number; but: Exclude<But, 'avant-match'> }>, dejaPris: readonly number[] = []): number {
  const tous = [...choix.map((c) => c.index), ...dejaPris].sort((a, b) => a - b);
  let collees = 0;
  let ecartMin = 7;
  for (let i = 1; i < tous.length; i += 1) {
    const ecart = tous[i]! - tous[i - 1]!;
    if (ecart === 1) collees += 1;
    ecartMin = Math.min(ecartMin, ecart);
  }
  return choix.reduce((s, c) => s + VALEUR[c.but], 0) - 2 * collees + ecartMin / 10;
}

export function planifierJours(lundi: string, today: string, profil: Profil, occupes: ReadonlySet<string> = new Set()): JourPlan[] {
  const jours: JourPlan[] = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(lundi, index);
    return { date, index, type: estJourDeVolley(date, profil) ? 'volley' : 'repos' };
  });
  const voulu = Math.min(5, Math.max(0, profil.seancesPerso ?? SEANCES_PERSO_DEFAUT)) - occupes.size;
  const candidats = jours
    .filter((j) => j.type === 'repos' && j.date >= today && !occupes.has(j.date))
    .map((j) => ({ j, but: role(j.date, profil) }));
  const dejaPris = jours.filter((j) => occupes.has(j.date)).map((j) => j.index);
  // Peu de jours : on essaie toutes les combinaisons et on garde la meilleure.
  let choisis: typeof candidats = [];
  let meilleur = -Infinity;
  const essayer = (debut: number, combo: typeof candidats) => {
    if (combo.length === Math.min(voulu, candidats.length)) {
      const n = noterCombinaison(combo.map((c) => ({ index: c.j.index, but: c.but })), dejaPris);
      if (n > meilleur + 1e-9) {
        meilleur = n;
        choisis = [...combo];
      }
      return;
    }
    for (let i = debut; i < candidats.length; i += 1) essayer(i + 1, [...combo, candidats[i]!]);
  };
  if (voulu > 0) essayer(0, []);
  for (const c of choisis) {
    c.j.type = 'perso';
    c.j.but = c.but;
  }
  return jours;
}

/** « Semaine du 14 décembre ». */
export function titreSemaine(lundi: string): string {
  const d = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(dayNumber(lundi) * 86_400_000));
  return `Semaine du ${d}`;
}

export interface SemaineComposee {
  programme: Pick<Programme, 'semaine' | 'titre' | 'resume' | 'chantiers' | 'statut'> & { ajustements?: string };
  seances: Array<ReturnType<typeof composerSeance>>;
  jours: JourPlan[];
}

/** Ce qu'a donné la semaine d'avant, pour expliquer ce qui change. */
export function bilanSemaine(programme: Programme | undefined, seances: readonly Seance[]): { faites: number; prevues: number } | null {
  if (!programme) return null;
  const siennes = seances.filter((s) => s.deletedAt === undefined && programme.seances.includes(s.id));
  return { faites: siennes.filter((s) => s.statut === 'faite').length, prevues: siennes.length };
}

export function composerSemaine(
  lundi: string,
  today: string,
  s: Situation,
  opts: { precedent?: Programme; occupes?: ReadonlySet<string> } = {},
): SemaineComposee {
  const precedent = opts.precedent;
  const jours = planifierJours(lundi, today, s.profil, opts.occupes);
  const histo = historiqueDe(s.seances);
  const seances = jours
    .filter((j) => j.type === 'perso' && j.but)
    .map((j) => composerSeance({ date: j.date, lieu: 'maison', minutes: MINUTES[j.but!], partenaire: false, but: j.but! }, s, histo))
    .filter((c) => c.blocs.length > 0);
  const actifs = chantiersActifs(s.chantiers);
  const volley = jours.filter((j) => j.type === 'volley').length;
  const morceaux = [
    volley ? `${volley} jour${volley > 1 ? 's' : ''} de volley` : '',
    seances.length ? `${seances.length} séance${seances.length > 1 ? 's' : ''} perso (${seances.map((x) => `${x.minutes} min`).join(', ')})` : '',
  ].filter(Boolean);
  const resume = `${morceaux.join(' et ') || 'Semaine de repos'}${actifs.length ? `, centrée sur : ${actifs.slice(0, 3).map((c) => c.titre.toLowerCase()).join(', ')}` : ''}.`;
  const bilan = bilanSemaine(precedent, s.seances);
  const ajustes = seances.flatMap((x) => x.blocs.flatMap((b) => b.items)).filter((it) => /dernière fois/.test(it.raison ?? '')).length;
  const ajustements = [
    bilan && bilan.prevues ? `La semaine d’avant : ${bilan.faites} séance${bilan.faites > 1 ? 's' : ''} sur ${bilan.prevues} faite${bilan.faites > 1 ? 's' : ''}.` : '',
    ajustes ? `${ajustes} exercice${ajustes > 1 ? 's' : ''} ajusté${ajustes > 1 ? 's' : ''} selon ton ressenti.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    programme: {
      semaine: lundi,
      titre: titreSemaine(lundi),
      resume,
      chantiers: actifs.map((c) => c.id),
      statut: 'en-cours',
      ...(ajustements ? { ajustements } : {}),
    },
    seances,
    jours,
  };
}

export function programmeDeLaSemaine(programmes: readonly Programme[], lundi: string): Programme | undefined {
  return programmes
    .filter((p) => p.deletedAt === undefined && p.semaine === lundi)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

export function avancement(programme: Programme, seances: readonly Seance[]): { faites: number; total: number } {
  const siennes = seances.filter((s) => s.deletedAt === undefined && programme.seances.includes(s.id));
  return { faites: siennes.filter((s) => s.statut === 'faite').length, total: siennes.length };
}

/** Lundi de la semaine à préparer : la suivante à partir du samedi s'il ne reste presque rien. */
export function semaineAPreparer(today: string, lundiCourant: string): string {
  return dayNumber(today) - dayNumber(lundiCourant) >= 5 ? addDays(lundiCourant, 7) : lundiCourant;
}
