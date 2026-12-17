import { plier } from './texte';

/**
 * Dédoublonnage : le même exercice venant de deux bases devient une seule fiche.
 * On compare les noms une fois nettoyés (mots sans importance retirés, pluriels ramenés au
 * singulier, ordre des mots ignoré). Prudent exprès : deux exercices ne sont fusionnés que si
 * leurs noms nettoyés sont identiques, et s'il n'y a qu'un seul candidat.
 */

const MOTS_VIDES = new Set([
  'a',
  'an',
  'the',
  'with',
  'on',
  'of',
  'and',
  'to',
  'your',
  'bodyweight',
  'body',
  'weight',
  'freehand',
  'exercise',
  'only',
  'version',
]);

function singulier(mot: string): string {
  if (mot.length > 3 && mot.endsWith('es') && /(ch|sh|x|ss)es$/.test(mot)) return mot.slice(0, -2);
  if (mot.length > 3 && mot.endsWith('s') && !mot.endsWith('ss')) return mot.slice(0, -1);
  return mot;
}

const cache = new Map<string, { mots: string; colle: string }>();

/** Les deux clés de comparaison d'un nom d'exercice : mots triés, et mots collés (push-up = pushups). */
export function clesDeNom(nom: string): { mots: string; colle: string } {
  let cles = cache.get(nom);
  if (!cles) {
    cles = calculerCles(nom);
    cache.set(nom, cles);
  }
  return cles;
}

function calculerCles(nom: string): { mots: string; colle: string } {
  const mots = plier(nom.replace(/-/g, ' '))
    .split(' ')
    .filter((m) => m && !MOTS_VIDES.has(m))
    .map(singulier);
  return { mots: [...mots].sort().join(' '), colle: singulier(mots.join('')) };
}

export function memeExercice(a: string, b: string): boolean {
  const ka = clesDeNom(a);
  const kb = clesDeNom(b);
  if (!ka.mots || !kb.mots) return false;
  return ka.mots === kb.mots || ka.colle === kb.colle;
}

/** Le jumeau d'un exercice dans une autre base, s'il y en a exactement un. */
export function trouverJumeau<T>(nom: string, candidats: T[], nomDe: (c: T) => string): T | undefined {
  const trouves = candidats.filter((c) => memeExercice(nom, nomDe(c)));
  return trouves.length === 1 ? trouves[0] : undefined;
}
