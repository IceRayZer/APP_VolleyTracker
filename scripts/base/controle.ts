import type { Fiche } from '../../src/lib/data/schemas';
import { texteDeFiche } from './fiche';
import type { Materiau } from './materiaux';
import { plier, plusLongueCopie } from './texte';

/**
 * Contrôle automatique de chaque fiche (plan, « Contrôle automatique ») :
 * - une ERREUR refuse la fiche (l'IA la refait une fois avec la liste des erreurs) ;
 * - un AVERTISSEMENT laisse passer la fiche mais la signale à la relecture.
 */

export interface Controle {
  erreurs: string[];
  avertissements: string[];
}

/** Au-delà de ce nombre de mots identiques à la suite, c'est une copie, pas une synthèse. */
export const MOTS_COPIE_MAX = 12;

/** Mots anglais ou impropres, avec le mot français attendu. */
const ANGLICISMES: Array<[RegExp, string]> = [
  [/\bbump\b/i, 'manchette'],
  [/\bspikes?\b/i, 'attaque ou smash'],
  [/\bsetters?\b/i, 'passeur'],
  [/\bdigs?\b/i, 'défense basse'],
  [/\bblock(s|er|ers)?\b/i, 'contre'],
  [/\boutside hitter\b/i, 'réceptionneur-attaquant'],
  [/\bopposite\b/i, 'pointu'],
  [/\bdrills?\b/i, 'exercice ou atelier'],
  [/\bworkout\b/i, 'séance'],
  [/\bwarm[- ]?up\b/i, 'échauffement'],
  [/\breps?\b/i, 'répétitions'],
  [/\blibero\b/i, 'libéro (avec l’accent)'],
];

/** Petits mots anglais qui trahissent une phrase non traduite. */
const MOTS_ANGLAIS = new Set(['the', 'with', 'your', 'and', 'of', 'for', 'you', 'this', 'into', 'while']);

export function controlerFiche(fiche: Fiche, materiaux: Materiau[]): Controle {
  const erreurs: string[] = [];
  const avertissements: string[] = [];
  const textes = texteDeFiche(fiche);
  const tout = textes.join('\n');

  // Structure
  const minEtapes = fiche.type === 'theorie' ? 2 : 3;
  if (fiche.etapes.length < minEtapes) erreurs.push(`Il faut au moins ${minEtapes} étapes (il y en a ${fiche.etapes.length}).`);
  if (fiche.pointsCles.length < 1) erreurs.push('Il faut au moins un point clé.');
  if (fiche.titre.length > 80) avertissements.push(`Titre long (${fiche.titre.length} caractères).`);
  if (fiche.resume.length > 300) avertissements.push(`Résumé long (${fiche.resume.length} caractères, 300 conseillés).`);
  const longues = fiche.etapes.filter((e) => e.length > 220).length;
  if (longues > 0) avertissements.push(`${longues} étape(s) de plus de 220 caractères.`);
  if (fiche.gestes.length === 0) avertissements.push('Aucun geste ni sujet du volley associé.');
  if (fiche.type !== 'theorie' && fiche.aEviter.length === 0) avertissements.push('Aucune faute classique « à éviter ».');
  if (fiche.type !== 'theorie' && !fiche.repereVisuel) avertissements.push('Pas de repère visuel.');
  if (fiche.type === 'exercice') {
    if (!fiche.dosage) avertissements.push('Exercice sans dosage (séries, répétitions ou durée).');
    if (fiche.variantes.plusFacile.length === 0 || fiche.variantes.plusDur.length === 0) {
      avertissements.push('Il manque une variante plus facile ou plus dure.');
    }
  }
  if (fiche.domaine === 'renfo' && fiche.muscles.length === 0) avertissements.push('Exercice de renfo sans muscles.');

  // Langue et vocabulaire
  for (const [motif, attendu] of ANGLICISMES) {
    const hit = tout.match(motif);
    if (hit) avertissements.push(`Mot à remplacer : « ${hit[0]} » (attendu : ${attendu}).`);
  }
  const anglais = new Set(plier(tout).split(' ').filter((m) => MOTS_ANGLAIS.has(m)));
  if (anglais.size >= 2) avertissements.push(`Passage peut-être resté en anglais (${[...anglais].join(', ')}).`);

  // Chiffres : un pourcentage ou un nombre de semaines doit venir d'une source.
  const sources = plier(materiaux.map((m) => m.texte).join('\n'));
  for (const hit of tout.matchAll(/(\d+(?:[.,]\d+)?)\s?(%|pour ?cent|semaines?)/gi)) {
    const nombre = hit[1]?.replace(',', '.') ?? '';
    const entier = nombre.split('.')[0] ?? '';
    if (!new RegExp(`\\b${entier}\\b`).test(sources)) avertissements.push(`Chiffre absent des sources : « ${hit[0]} ».`);
  }

  // Droits : pas de phrase recopiée d'un document protégé.
  for (const m of materiaux) {
    if (m.libre) continue;
    const copie = plusLongueCopie(tout, m.texte, 8);
    if (copie.mots >= MOTS_COPIE_MAX) {
      erreurs.push(`${copie.mots} mots recopiés tels quels de « ${m.titre} » (« ${copie.extrait} ») : reformule.`);
    } else if (copie.mots >= 8) {
      avertissements.push(`${copie.mots} mots identiques à « ${m.titre} » : vérifier la reformulation.`);
    }
  }

  // Sources et licences
  if (fiche.sources.length === 0) erreurs.push('Aucune source.');
  for (const s of fiche.sources) {
    if (!s.licence) erreurs.push(`Licence manquante pour la source ${s.id}.`);
    if (/CC BY|MIT/.test(s.licence) && !s.attribution) erreurs.push(`Attribution obligatoire manquante pour ${s.id}.`);
  }
  return { erreurs, avertissements };
}

/** Contrôles sur l'ensemble du pack : identifiants et alias uniques. */
export function controlerPack(fiches: Fiche[]): string[] {
  const erreurs: string[] = [];
  const vus = new Map<string, Fiche>();
  for (const f of fiches) {
    for (const id of new Set([f.id, ...f.alias])) {
      const deja = vus.get(id);
      if (deja && deja !== f) erreurs.push(`Identifiant ${id} en double : « ${deja.titre} » et « ${f.titre} ».`);
      else vus.set(id, f);
    }
  }
  return erreurs;
}
