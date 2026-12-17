import type { Fiche } from '../data/schemas';
import { words } from '../journal/text';
import { POSTURE_IDS, type PostureId } from './postures';
import { regionsDesMuscles } from './silhouette';
import { SYSTEMES, type Contexte, type Phase, type Systeme } from './terrain';

/**
 * Le schéma qui accompagne une fiche : le terrain animé pour le placement et les règles, la posture
 * du geste pour la technique, la silhouette des muscles pour le physique. Une fiche peut le
 * demander elle-même (média « schema » : terrain/5-1, posture/manchette, silhouette) ; sinon on le
 * devine d'après son contenu.
 */

export type Visuel =
  | { kind: 'terrain'; systeme: Systeme; contexte: Contexte; phase: Phase; regle: boolean; choixSysteme: boolean }
  | { kind: 'posture'; id: PostureId }
  | { kind: 'silhouette'; muscles: string[] };

function terrainDepuisTexte(texte: string, ref?: string): Visuel {
  const systeme: Systeme | undefined = SYSTEMES.find((s) => s !== 'loisir' && (ref === s || new RegExp(`\\b${s.replace('-', '[ -]?')}\\b`).test(texte)));
  const onSert = /\b(servir|serveur|on sert|notre service|defense|defendre|couverture du contre|contre)\b/.test(texte) && !/\breception|recevoir\b/.test(texte);
  const apres = /\b(penetration|apres le service|couverture|defense|attaque|switch|permutation|replacement)\b/.test(texte);
  const regle = /\b(faute de position|chevauchement|ordre de rotation|position au service)\b/.test(texte);
  return {
    kind: 'terrain',
    systeme: systeme ?? 'loisir',
    contexte: onSert ? 'on-sert' : 'ils-servent',
    phase: apres && !regle ? 'apres' : 'avant',
    regle,
    choixSysteme: !systeme,
  };
}

const POSTURE_MOTS: Array<[RegExp, PostureId]> = [
  [/manchette|reception|recevoir/, 'manchette'],
  [/passe haute|touche|passe a deux mains|passeur|passe/, 'passe-haute'],
  [/service (par en dessous|bas|cuillere)|cuillere/, 'service-bas'],
  [/service|servir|flottant|smashe/, 'service-haut'],
  [/attaque|smash|frappe|elan/, 'attaque'],
  [/\bcontre\b|contrer|bloc/, 'contre'],
  [/defense|plongeon|sauvetage|defendre/, 'defense'],
  [/attente|position de base|deplacement|appui/, 'attente'],
];

export function postureDepuisTexte(texte: string): PostureId | undefined {
  return POSTURE_MOTS.find(([motif]) => motif.test(texte))?.[1];
}

export function visuelsPourFiche(fiche: Fiche): Visuel[] {
  const titre = words(fiche.titre);
  const texte = words([fiche.titre, fiche.resume, fiche.objectif ?? ''].join(' '));

  // 1. Ce que la fiche demande elle-même.
  const demandes: Visuel[] = [];
  for (const m of fiche.medias) {
    if (m.kind !== 'schema') continue;
    const [genre, detail] = m.ref.split('/');
    if (genre === 'terrain') demandes.push(terrainDepuisTexte(texte, detail));
    else if (genre === 'posture' && (POSTURE_IDS as readonly string[]).includes(detail ?? '')) demandes.push({ kind: 'posture', id: detail as PostureId });
    else if (genre === 'silhouette') demandes.push({ kind: 'silhouette', muscles: fiche.muscles });
  }
  if (demandes.length) return demandes;

  // 2. Deviné d'après le domaine et le texte.
  const terrain = fiche.domaine === 'placement' || /\b(rotation|systeme [45]|5 1|4 2|zone [1-6]|placement|faute de position)\b/.test(texte);
  if (terrain && fiche.domaine !== 'renfo' && fiche.domaine !== 'detente') return [terrainDepuisTexte(texte)];
  if (fiche.domaine === 'technique') {
    // Le titre dit le geste ; à défaut, le résumé.
    const id = postureDepuisTexte(titre) ?? postureDepuisTexte(texte);
    return id ? [{ kind: 'posture', id }] : [];
  }
  if (fiche.muscles.length && regionsDesMuscles(fiche.muscles).regions.length) return [{ kind: 'silhouette', muscles: fiche.muscles }];
  return [];
}
