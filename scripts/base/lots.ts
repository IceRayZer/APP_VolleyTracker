import { DOMAINES } from '../../src/lib/data/schemas';
import { selectionExercices } from './domaines';
import { elementsDepuisInventaires, type FichierInventaire } from './inventaire';
import type { Chargeur } from './materiaux';
import { VALIDATION, type ElementSelection } from './selection';

/**
 * Les lots de la base : le jeu de validation (l'échantillon relu à la main), puis un pack par domaine.
 * Les lots actifs (ceux que le lancement quotidien fait avancer) sont listés dans lots-actifs.json.
 */

export const LOTS_DOMAINE = DOMAINES;
export const TOUS_LES_LOTS = ['validation', ...LOTS_DOMAINE] as const;
export type Lot = (typeof TOUS_LES_LOTS)[number];

export function estLot(lot: string): lot is Lot {
  return (TOUS_LES_LOTS as readonly string[]).includes(lot);
}

/** Les lots qui puisent dans l'inventaire des documents. */
export const LOTS_INVENTAIRE: readonly Lot[] = ['technique', 'placement', 'prevention', 'mental'];

export interface DefinitionLot {
  selection: ElementSelection[];
  /** Fiches par appel pour les exercices des bases ouvertes. */
  paquet: number;
  /** Photos copiées dans l'app (petit lot relu) ou laissées à leur adresse d'origine (gros lots). */
  photos: 'copier' | 'lier';
}

/** Titre court d'un élément du jeu de validation (avant les deux-points du sujet). */
export function titreValidation(e: ElementSelection): string {
  return e.sujet.split(/\s:\s|:\s/)[0] ?? e.sujet;
}

export async function definirLot(lot: Lot, opts: { chargeur: Chargeur; inventaires: FichierInventaire[] }): Promise<DefinitionLot> {
  if (lot === 'validation') return { selection: VALIDATION, paquet: 1, photos: 'copier' };
  const validation = VALIDATION.filter((e) => e.domaine === lot);
  const selection: ElementSelection[] = [...validation];
  if (LOTS_INVENTAIRE.includes(lot)) {
    const couverts = VALIDATION.map((e) => ({ titre: titreValidation(e), domaine: e.domaine }));
    selection.push(...elementsDepuisInventaires(opts.inventaires, couverts).filter((e) => e.domaine === lot));
  }
  if (lot === 'renfo' || lot === 'detente' || lot === 'prevention') {
    const exercices = selectionExercices(await opts.chargeur.freeExerciseDb(), await opts.chargeur.exercisesDataset())[lot];
    const deja = new Set(selection.map((e) => e.cle));
    selection.push(...exercices.filter((e) => !deja.has(e.cle)));
  }
  return { selection, paquet: 5, photos: 'lier' };
}
