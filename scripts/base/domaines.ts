import { trouverJumeau } from './dedup';
import type { ExdsExercise, FedbExercise } from './materiaux';
import { DETENTE, PREVENTION, RENFO, VALIDATION, type ElementSelection } from './selection';

/**
 * Base complète (étape 6), partie « exercices » : tous les exercices des deux bases ouvertes,
 * rangés par domaine (renfo, détente, prévention). Un exercice présent dans les deux bases ne
 * donne qu'une fiche (celle de free-exercise-db, qui a des photos, enrichie du texte de l'autre).
 */

export type DomaineExercices = 'renfo' | 'detente' | 'prevention';

const SUJETS: Record<DomaineExercices, string> = { renfo: RENFO, detente: DETENTE, prevention: PREVENTION };

export function classerFedb(e: FedbExercise): DomaineExercices {
  if (e.category === 'plyometrics' || e.category === 'cardio') return 'detente';
  if (e.category === 'stretching') return 'prevention';
  return 'renfo';
}

const DETENTE_NOMS = /\b(jump|jumps|jumping|hop|hops|bound|bounds|skater|burpee|sprint|run|running|high knee|jumping jacks?|shuffle|agility|plyo)\b/i;
const PREVENTION_NOMS = /\b(stretch|stretching|mobility|foam roll|roller|rotation with band|balance)\b/i;

export function classerExds(e: ExdsExercise): DomaineExercices {
  if (PREVENTION_NOMS.test(e.name)) return 'prevention';
  if (e.category === 'cardio' || e.body_part === 'cardio' || DETENTE_NOMS.test(e.name)) return 'detente';
  return 'renfo';
}

/** Matériel facile à trouver (maison, salle de volley) : ces exercices passent en premier. */
const MATERIEL_SIMPLE = /^(body ?only|body ?weight|bands?|resistance band|dumbbells?|kettlebells?|medicine ball|exercise ball|stability ball|foam roll|roller|none|other)$/i;

function priorite(equipement: string | null | undefined): number {
  return !equipement || MATERIEL_SIMPLE.test(equipement.trim()) ? 0 : 1;
}

/**
 * Les éléments des lots renfo, détente et prévention. Un élément du jeu de validation garde
 * exactement sa définition : sa fiche déjà faite est reprise telle quelle, sans nouvel appel à l'IA.
 */
export function selectionExercices(fedb: FedbExercise[], exds: ExdsExercise[]): Record<DomaineExercices, ElementSelection[]> {
  const validation = new Map(VALIDATION.map((e) => [e.cle, e]));
  const out: Record<DomaineExercices, ElementSelection[]> = { renfo: [], detente: [], prevention: [] };

  // Ordre de rédaction : jeu de validation, puis free-exercise-db (avec photos), puis l'autre base ;
  // dans chaque base, le matériel simple d'abord. Le quota du jour sert d'abord aux plus utiles.
  fedb = [...fedb].sort((a, b) => priorite(a.equipment) - priorite(b.equipment));
  exds = [...exds].sort((a, b) => priorite(a.equipment) - priorite(b.equipment));
  for (const e of fedb) {
    const deja = validation.get(e.id);
    if (deja && (deja.domaine === 'renfo' || deja.domaine === 'detente' || deja.domaine === 'prevention')) {
      out[deja.domaine].push(deja);
      continue;
    }
    const domaine = classerFedb(e);
    out[domaine].push({ cle: e.id, domaine, type: 'exercice', sujet: SUJETS[domaine], materiaux: [{ kind: 'free-exercise-db', id: e.id }] });
  }

  for (const e of exds) {
    // Déjà dans une fiche de free-exercise-db (dédoublonnage) : pas de seconde fiche.
    if (trouverJumeau(e.name, fedb, (f) => f.name)) continue;
    const deja = validation.get(e.id);
    if (deja && (deja.domaine === 'renfo' || deja.domaine === 'detente' || deja.domaine === 'prevention')) {
      out[deja.domaine].push(deja);
      continue;
    }
    const domaine = classerExds(e);
    out[domaine].push({ cle: e.id, domaine, type: 'exercice', sujet: SUJETS[domaine], materiaux: [{ kind: 'exercises-dataset', id: e.id }] });
  }
  for (const d of Object.keys(out) as DomaineExercices[]) {
    out[d] = [...out[d].filter((e) => validation.has(e.cle)), ...out[d].filter((e) => !validation.has(e.cle))];
  }
  return out;
}
