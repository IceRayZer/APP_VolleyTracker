import { z } from 'zod';
import { DOMAINE_LABELS } from '../../src/lib/base/labels';
import { LIEUX, MATERIEL, NIVEAUX, POSTES, SUJETS } from '../../src/lib/data/vocab';
import type { Materiau } from './materiaux';
import type { ElementSelection } from './selection';

/**
 * Consignes de génération des fiches : c'est ce que le jeu de validation sert à régler.
 * Toute modification de ce fichier doit augmenter CONSIGNES_VERSION : les fiches faites avec
 * l'ancienne version sont alors régénérées au lancement suivant.
 */
export const CONSIGNES_VERSION = 1;

/**
 * Ce que l'IA renvoie. Tous les champs sont obligatoires (une valeur vide quand c'est sans objet) :
 * les modèles gratuits suivent beaucoup mieux un schéma sans champ facultatif.
 */
export const ficheIASchema = z.object({
  titre: z.string(),
  resume: z.string(),
  objectif: z.string(),
  gestes: z.array(z.enum(SUJETS)),
  postes: z.array(z.enum(POSTES)),
  niveau: z.enum(NIVEAUX),
  lieux: z.array(z.enum(LIEUX)),
  materiel: z.array(z.enum(MATERIEL)),
  joueursMin: z.number().int(),
  joueursMax: z.number().int(),
  avecBallon: z.boolean(),
  dureeMin: z.number(),
  dosage: z.object({
    series: z.number().int(),
    repetitions: z.string(),
    duree: z.string(),
    repos: z.string(),
  }),
  muscles: z.array(z.string()),
  etapes: z.array(z.string()),
  pointsCles: z.array(z.string()),
  repereVisuel: z.string(),
  aEviter: z.array(z.object({ faute: z.string(), correction: z.string() })),
  variantesPlusFaciles: z.array(z.string()),
  variantesPlusDures: z.array(z.string()),
  precautions: z.array(z.string()),
  ajoutsHorsSource: z.array(z.string()),
  doutesSurLaSource: z.array(z.string()),
});
export type FicheIA = z.infer<typeof ficheIASchema>;

/** Plusieurs fiches en un appel (exercices tirés des bases ouvertes) : chacune rappelle sa clé. */
export const paquetIASchema = z.object({
  fiches: z.array(ficheIASchema.extend({ cle: z.string().describe('La clé de l’exercice, recopiée telle quelle.') })),
});

export { DOMAINE_LABELS };

const TYPE_CONSIGNES = {
  exercice:
    'Fiche « exercice » : quelque chose à faire. Étapes = déroulé concret, dosage adapté à un débutant loisir, au moins une variante plus facile et une plus dure.',
  conseil:
    'Fiche « conseil » : comment bien exécuter un geste ou adopter une attitude. Étapes = la marche à suivre dans l’ordre ; dosage vide (0 et "") ; variantes = progressions pour s’entraîner.',
  theorie:
    'Fiche « théorie » : une règle, un système de jeu ou une connaissance. Étapes = les points à comprendre dans l’ordre ; dosage vide (0 et "") ; variantes vides si rien ne s’y prête ; aEviter = les erreurs de compréhension ou les fautes courantes.',
  temoignage: 'Fiche « témoignage » : résumé anonyme d’expériences de joueurs.',
} as const;

export const SYSTEME = `Tu rédiges des fiches pour VolleyTracker, une app de volley-ball en français.
Le lecteur : un joueur loisir en salle (indoor), qui joue depuis un an, sans poste fixe, qui lit sa fiche sur son téléphone au bord du terrain.

Règles de rédaction
1. Français simple, phrases courtes, tutoiement. Une idée par phrase.
2. Vocabulaire du volley en français : manchette (jamais « bump »), passe haute ou touche (jamais « set » ni « volley »), attaque ou smash (jamais « spike »), contre (jamais « block »), défense basse (jamais « dig »), réception, service flottant, passeur, pointu, central, réceptionneur-attaquant, libéro (avec l’accent), zones 1 à 6. Muscu en français : gainage, fentes, pompes, squat (accepté), élastique, haltères.
3. Fidélité : appuie-toi sur les DOCUMENTS fournis. Tu peux compléter avec des notions de base largement admises en entraînement de volley ou en préparation physique, mais liste chaque ajout, en une phrase, dans « ajoutsHorsSource ». N’invente jamais de chiffre, d’étude, de nom, de citation ni de lien.
4. Droits : un document marqué « SYNTHÈSE SEULEMENT » est protégé. N’en recopie aucune phrase, même traduite mot à mot : reformule avec tes propres mots et ton propre ordre. Un document marqué « REPRISE AUTORISÉE » peut être traduit et reformulé librement.
5. Esprit critique : si un document te paraît faux, flou ou risqué (mauvaise exécution, consigne contraire aux bonnes pratiques), ne le suis pas. Écris la bonne version et explique le problème en une phrase dans « doutesSurLaSource ».
6. Volley d’abord : dis toujours, dans l’objectif, à quoi ça sert sur le terrain (sauter plus haut au contre, protéger l’épaule qui attaque, recevoir plus proprement…).

Champs
- titre : 3 à 8 mots, en français. Garde un nom anglais seulement s’il est d’usage en salle de sport (« Dead bug », « Face pull »), avec sa traduction dans le résumé.
- resume : 1 ou 2 phrases, 300 caractères au plus.
- objectif : une phrase.
- etapes : 3 à 7 étapes concrètes, une action par étape, 200 caractères au plus chacune.
- pointsCles : 2 à 4 points courts.
- repereVisuel : une seule phrase sur ce qu’il faut sentir ou voir en priorité.
- aEviter : 1 à 3 fautes classiques de débutant, chacune avec sa correction.
- variantesPlusFaciles / variantesPlusDures : une phrase par variante.
- precautions : seulement si c’est utile (articulation sensible, douleur, échauffement préalable) ; sinon liste vide.
- dosage : séries, répétitions (texte, par exemple « 10 à 12 » ou « 8 par côté »), durée (texte, par exemple « 30 s »), repos (texte). 0 ou "" pour ce qui est sans objet.
- joueursMin / joueursMax : 1 et 1 pour un exercice seul ; joueursMax = 0 s’il n’y a pas de limite.
- dureeMin : durée totale en minutes ; 0 si sans objet.
- gestes : les sujets du volley concernés (service, reception, passe, attaque, contre, defense, placement, deplacements, physique, prevention, mental, communication, regles).
- postes : liste vide si c’est utile à tous les postes ; sinon les postes concernés.
- niveau : debutant, intermediaire ou avance, pour un joueur loisir.
- lieux : où on peut le faire (salle, maison, exterieur, plage). Une fiche théorie se lit partout : mets salle et maison.
- materiel : « aucun » si rien n’est nécessaire ; « ballon » dès qu’il faut un ballon.
- avecBallon : vrai si l’exercice se fait avec un ballon.
- muscles : en français (quadriceps, fessiers, ischio-jambiers, mollets, abdominaux, obliques, lombaires, pectoraux, deltoïdes, coiffe des rotateurs, trapèzes, dorsaux, triceps, biceps, adducteurs…). Liste vide si sans objet.`;

function blocMateriau(m: Materiau, n: number): string {
  const droits = m.libre ? `REPRISE AUTORISÉE (${m.licence})` : `SYNTHÈSE SEULEMENT (${m.licence})`;
  return `[Document ${n}] ${m.titre}\nDroits : ${droits}\n---\n${m.texte}\n---`;
}

export function construirePrompt(element: ElementSelection, materiaux: Materiau[]): string {
  return [
    'FICHE À RÉDIGER',
    `Domaine : ${DOMAINE_LABELS[element.domaine]}`,
    `Type : ${element.type}. ${TYPE_CONSIGNES[element.type]}`,
    `Sujet : ${element.sujet}`,
    materiaux.length > 1 && materiaux.every((m) => m.nom)
      ? 'Ces documents décrivent le même exercice dans des bases différentes : fais-en une seule fiche.'
      : '',
    '',
    'DOCUMENTS',
    ...materiaux.map((m, i) => blocMateriau(m, i + 1)),
    '',
    'Réponds avec la fiche au format JSON demandé.',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

/** Paquet de plusieurs exercices : une fiche par exercice, chacune avec sa clé. */
export function construirePromptPaquet(paquet: Array<{ element: ElementSelection; materiaux: Materiau[] }>): string {
  let n = 0;
  return [
    `FICHES À RÉDIGER : ${paquet.length} exercices, une fiche par exercice, dans l’ordre.`,
    'Chaque fiche suit toutes les règles, comme si elle était seule. Recopie la clé de chaque exercice dans le champ « cle ».',
    ...paquet.flatMap(({ element, materiaux }) => [
      '',
      `=== EXERCICE clé « ${element.cle} » ===`,
      `Domaine : ${DOMAINE_LABELS[element.domaine]}`,
      `Type : ${element.type}. ${TYPE_CONSIGNES[element.type]}`,
      `Sujet : ${element.sujet}`,
      materiaux.length > 1 ? 'Ces documents décrivent le même exercice dans des bases différentes : fais-en une seule fiche.' : '',
      ...materiaux.map((m) => blocMateriau(m, (n += 1))),
    ]),
    '',
    'Réponds avec { "fiches": [...] } au format JSON demandé.',
  ]
    .filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n');
}

export function consigneCorrection(erreurs: string[]): string {
  return [
    'Ta fiche a été refusée par le contrôle automatique pour ces raisons :',
    ...erreurs.map((e) => `- ${e}`),
    'Corrige ces points et renvoie la fiche complète au même format JSON.',
  ].join('\n');
}
