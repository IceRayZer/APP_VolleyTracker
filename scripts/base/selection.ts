import type { DOMAINES, FICHE_TYPES } from '../../src/lib/data/schemas';
import type { DocumentId } from './sources';

/**
 * Jeu de validation (étape 5) : 48 fiches représentatives de toute la base (gestes, placement,
 * renfo, détente, prévention, mental et règles), relues avant de lancer la génération complète.
 * Chaque élément dit ce que la fiche doit traiter et dans quels documents puiser.
 */

export type MateriauRef =
  /** Un exercice de free-exercise-db (domaine public, avec ses 2 photos). */
  | { kind: 'free-exercise-db'; id: string }
  /** Un exercice d'exercises-dataset (texte MIT seulement, sans les animations). */
  | { kind: 'exercises-dataset'; id: string }
  /** Les passages d'un article de Wikipédia en français qui parlent du sujet. */
  | { kind: 'wikipedia'; titre: string; motsCles: string[] }
  /** Les passages d'un document (manuel, règles, étude) qui parlent du sujet. */
  | { kind: 'document'; document: DocumentId; motsCles: string[] };

export interface ElementSelection {
  /**
   * Identifiant d'origine. Pour une synthèse : « domaine/sujet », qui donne l'identifiant permanent
   * de la fiche. Pour un exercice tiré d'une base, c'est l'identifiant dans cette base qui compte.
   */
  cle: string;
  domaine: (typeof DOMAINES)[number];
  type: (typeof FICHE_TYPES)[number];
  /** Ce que la fiche doit traiter, en une phrase : c'est la consigne donnée à l'IA. */
  sujet: string;
  materiaux: MateriauRef[];
}

const fedb = (id: string): MateriauRef => ({ kind: 'free-exercise-db', id });
const exds = (id: string): MateriauRef => ({ kind: 'exercises-dataset', id });
const doc = (document: DocumentId, ...motsCles: string[]): MateriauRef => ({ kind: 'document', document, motsCles });
const wiki = (titre: string, ...motsCles: string[]): MateriauRef => ({ kind: 'wikipedia', titre, motsCles });

export const RENFO = 'Exercice de renforcement : explique à quoi il sert sur un terrain de volley.';
export const DETENTE = 'Exercice de détente ou d’appuis : explique ce qu’il apporte au saut, au contre ou aux déplacements.';
export const PREVENTION = 'Exercice de prévention ou de mobilité : explique quelle blessure fréquente au volley il aide à éviter.';

export const VALIDATION: ElementSelection[] = [
  // --- Technique avec ballon ------------------------------------------------------------------
  {
    cle: 'technique/manchette',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'La manchette : position d’attente, plateau des avant-bras, orientation vers la cible.',
    materiaux: [doc('fivb-manuel', 'forearm pass', 'underhand pass', 'platform', 'forearm'), wiki('Volley-ball', 'manchette')],
  },
  {
    cle: 'technique/passe-haute',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'La passe haute à deux mains (touche) : placement sous le ballon, mains en coupe, poussée des jambes et des bras.',
    materiaux: [doc('fivb-manuel', 'overhand pass', 'overhead pass', 'set-up', 'fingers'), wiki('Volley-ball', 'passe', 'touche')],
  },
  {
    cle: 'technique/service-bas',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'Le service par en dessous, le plus sûr pour débuter : placement, frappe, trajectoire.',
    materiaux: [doc('fivb-manuel', 'underhand serve', 'underarm serve', 'service'), doc('fivb-regles', 'service', 'frappe')],
  },
  {
    cle: 'technique/service-flottant',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'Le service flottant par-dessus l’épaule (service tennis sans rotation) : lancer, frappe sèche, regard.',
    materiaux: [doc('fivb-manuel', 'overhand serve', 'float', 'floater', 'tennis serve'), wiki('Volley-ball', 'service', 'flottant')],
  },
  {
    cle: 'technique/attaque-elan',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'L’élan d’attaque en 3 ou 4 pas et la frappe du smash : rythme de la course, appel, bras armé.',
    materiaux: [doc('fivb-manuel', 'spike', 'approach', 'arm swing', 'take-off', 'run-up'), wiki('Volley-ball', 'attaque', 'smash')],
  },
  {
    cle: 'technique/contre',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'Le contre : lecture du passeur, déplacement latéral, saut, mains qui passent au-dessus du filet.',
    materiaux: [doc('fivb-manuel', 'block', 'blocking', 'blocker'), doc('fivb-regles', 'contre')],
  },
  {
    cle: 'technique/defense-basse',
    domaine: 'technique',
    type: 'conseil',
    sujet: 'La défense basse sur une attaque : position basse, lecture de l’attaquant, plan des avant-bras, remonter le ballon haut.',
    materiaux: [doc('fivb-manuel', 'dig', 'digging', 'defence', 'defense', 'low position')],
  },
  {
    cle: 'technique/mur-seul',
    domaine: 'technique',
    type: 'exercice',
    sujet: 'Exercice seul contre un mur pour enchaîner manchettes et passes hautes et gagner en régularité.',
    materiaux: [doc('fivb-manuel', 'wall', 'against the wall', 'successive'), doc('mobilesport', 'mur', 'paroi', 'seul')],
  },
  {
    cle: 'technique/a-deux-au-filet',
    domaine: 'technique',
    type: 'exercice',
    sujet: 'Exercice à deux de part et d’autre du filet pour enchaîner contrôle, passe et renvoi.',
    materiaux: [doc('mobilesport', 'deux joueurs', 'par-dessus le filet', 'manchette', 'passe'), doc('fivb-manuel', 'pairs', 'partner', 'over the net')],
  },
  {
    cle: 'technique/reception-a-trois',
    domaine: 'technique',
    type: 'exercice',
    sujet: 'Exercice en petit groupe pour travailler la réception de service vers la zone du passeur.',
    materiaux: [doc('fivb-manuel', 'service reception', 'reception', 'receiver'), doc('mobilesport', 'réception', 'service')],
  },

  // --- Placement et tactique ------------------------------------------------------------------
  {
    cle: 'placement/postes',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'Les postes au volley (passeur, pointu, central, réceptionneur-attaquant, libéro) : qui fait quoi sur le terrain.',
    materiaux: [wiki('Volley-ball', 'poste', 'passeur', 'central', 'pointu', 'libero', 'attaquant'), doc('fivb-manuel', 'setter', 'spiker', 'libero', 'middle', 'opposite')],
  },
  {
    cle: 'placement/rotation',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'Les positions 1 à 6 et la rotation dans le sens des aiguilles d’une montre quand l’équipe gagne le service.',
    materiaux: [doc('fivb-regles', 'rotation', 'ordre de rotation', 'position'), wiki('Volley-ball', 'rotation')],
  },
  {
    cle: 'placement/faute-de-position',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'La faute de position au moment du service : qui doit être devant ou à côté de qui, et quand on peut bouger.',
    materiaux: [doc('fivb-regles', 'faute de position', 'positions', 'au moment où le ballon est frappé')],
  },
  {
    cle: 'placement/systeme-4-2',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'Le système 4-2 (deux passeurs opposés) : principe, intérêt pour une équipe loisir.',
    materiaux: [doc('fivb-manuel', '4-2', '4:2', 'two setters', 'team composition', 'formation')],
  },
  {
    cle: 'placement/systeme-5-1',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'Le système 5-1 (un seul passeur) : principe, passeur à l’avant et à l’arrière, pénétration.',
    materiaux: [doc('fivb-manuel', '5-1', '5:1', 'one setter', 'penetrat', 'team composition')],
  },
  {
    cle: 'placement/reception-en-w',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'La réception de service à cinq en W : placement de chacun, zones de responsabilité, place du passeur.',
    materiaux: [doc('fivb-manuel', 'W formation', 'W-formation', 'reception formation', 'service reception')],
  },
  {
    cle: 'placement/couverture-attaque',
    domaine: 'placement',
    type: 'theorie',
    sujet: 'Couvrir son attaquant : où se placer quand un coéquipier attaque, pour récupérer le ballon contré.',
    materiaux: [doc('fivb-manuel', 'cover', 'coverage', 'covering', 'spike cover')],
  },

  // --- Renforcement ---------------------------------------------------------------------------
  { cle: 'Bodyweight_Squat', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Bodyweight_Squat')] },
  { cle: 'Bodyweight_Walking_Lunge', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Bodyweight_Walking_Lunge')] },
  { cle: 'Pushups', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Pushups')] },
  { cle: 'Plank', domaine: 'renfo', type: 'exercice', sujet: `${RENFO} C’est la base du gainage.`, materiaux: [fedb('Plank')] },
  { cle: 'Single_Leg_Glute_Bridge', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Single_Leg_Glute_Bridge')] },
  { cle: 'Dead_Bug', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Dead_Bug')] },
  { cle: 'Superman', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Superman')] },
  { cle: 'Face_Pull', domaine: 'renfo', type: 'exercice', sujet: `${RENFO} Pense à l’épaule qui attaque et qui sert.`, materiaux: [fedb('Face_Pull')] },
  { cle: 'Band_Pull_Apart', domaine: 'renfo', type: 'exercice', sujet: `${RENFO} Pense à l’épaule qui attaque et qui sert.`, materiaux: [fedb('Band_Pull_Apart')] },
  { cle: 'Calf_Raises_-_With_Bands', domaine: 'renfo', type: 'exercice', sujet: RENFO, materiaux: [fedb('Calf_Raises_-_With_Bands')] },

  // --- Détente, appuis, vitesse ---------------------------------------------------------------
  { cle: 'Front_Box_Jump', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [fedb('Front_Box_Jump')] },
  { cle: 'Freehand_Jump_Squat', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [fedb('Freehand_Jump_Squat')] },
  { cle: 'Lateral_Bound', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [fedb('Lateral_Bound')] },
  { cle: 'Split_Jump', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [fedb('Split_Jump')] },
  { cle: 'Knee_Tuck_Jump', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [fedb('Knee_Tuck_Jump')] },
  { cle: 'Lateral_Cone_Hops', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [fedb('Lateral_Cone_Hops')] },
  { cle: '3361', domaine: 'detente', type: 'exercice', sujet: DETENTE, materiaux: [exds('3361')] },

  // --- Mobilité, prévention, récup ------------------------------------------------------------
  { cle: 'Balance_Board', domaine: 'prevention', type: 'exercice', sujet: `${PREVENTION} Pense à la cheville.`, materiaux: [fedb('Balance_Board')] },
  {
    cle: 'External_Rotation_with_Band',
    domaine: 'prevention',
    type: 'exercice',
    sujet: `${PREVENTION} Pense à la coiffe des rotateurs de l’épaule qui attaque.`,
    materiaux: [fedb('External_Rotation_with_Band'), doc('volleyveilig', 'shoulder', 'external rotation', 'elastic')],
  },
  { cle: 'Hamstring_Stretch', domaine: 'prevention', type: 'exercice', sujet: PREVENTION, materiaux: [fedb('Hamstring_Stretch')] },
  { cle: 'Calf_Stretch_Hands_Against_Wall', domaine: 'prevention', type: 'exercice', sujet: PREVENTION, materiaux: [fedb('Calf_Stretch_Hands_Against_Wall')] },
  {
    cle: '3021',
    domaine: 'prevention',
    type: 'exercice',
    sujet: `${PREVENTION} Pense à la stabilité des omoplates pour l’épaule qui attaque.`,
    materiaux: [exds('3021')],
  },
  {
    cle: 'prevention/echauffement-volleyveilig',
    domaine: 'prevention',
    type: 'conseil',
    sujet: 'Un échauffement de prévention de 15 minutes avant chaque entraînement ou match, inspiré du programme VolleyVeilig : ses blocs et leur ordre.',
    materiaux: [doc('volleyveilig', 'warm-up', 'programme', 'program', 'exercises', 'intervention', 'phase')],
  },
  {
    cle: 'prevention/genou-sauteur',
    domaine: 'prevention',
    type: 'conseil',
    sujet: 'Protéger ses genoux quand on saute beaucoup (tendinite rotulienne, « genou du sauteur ») : réception des sauts, charge, signaux d’alerte.',
    materiaux: [doc('fivb-manuel', 'jumper', 'knee', 'patellar', 'landing', 'tendinitis'), doc('volleyveilig', 'knee', 'landing')],
  },
  {
    cle: 'prevention/cheville',
    domaine: 'prevention',
    type: 'conseil',
    sujet: 'Éviter l’entorse de cheville au filet et la récidive : appuis, proprioception, retour au jeu.',
    materiaux: [doc('fivb-manuel', 'ankle', 'sprain'), doc('volleyveilig', 'ankle', 'one-legged', 'balance')],
  },

  // --- Mental et théorie ----------------------------------------------------------------------
  {
    cle: 'regles/bases',
    domaine: 'mental',
    type: 'theorie',
    sujet: 'Les règles de base : comment on marque un point, les sets, les trois touches, ballon dedans ou dehors.',
    materiaux: [doc('fivb-regles', 'pour gagner un set', 'point', 'touches', 'ballon « dedans »', 'ballon « dehors »', 'ballon dedans')],
  },
  {
    cle: 'regles/libero',
    domaine: 'mental',
    type: 'theorie',
    sujet: 'Le libéro : ce qu’il peut faire et ne pas faire, ses remplacements, sa tenue différente.',
    materiaux: [doc('fivb-regles', 'libéro', 'libero'), wiki('Libero (volley-ball)', 'libero', 'libéro')],
  },
  {
    cle: 'regles/filet',
    domaine: 'mental',
    type: 'theorie',
    sujet: 'Les fautes au filet et sous le filet : toucher le filet, passer la ligne centrale, contre au-dessus du camp adverse.',
    materiaux: [doc('fivb-regles', 'filet', 'ligne centrale', 'pénétration', 'joueur près du filet')],
  },
  {
    cle: 'mental/routine-service',
    domaine: 'mental',
    type: 'conseil',
    sujet: 'Une routine avant de servir pour rester calme et régulier, surtout sur les points serrés.',
    materiaux: [doc('fivb-manuel', 'routine', 'concentration', 'serve', 'psycholog'), doc('mobilesport', 'pression', 'concentration', 'service')],
  },
  {
    cle: 'mental/apres-une-erreur',
    domaine: 'mental',
    type: 'conseil',
    sujet: 'Rebondir après une erreur : ne pas ruminer, se reconcentrer sur le point suivant, rôle des coéquipiers.',
    materiaux: [doc('mobilesport', 'erreur', 'émotion', 'pression', 'potentiel émotionnel'), doc('fivb-manuel', 'mistake', 'error', 'psycholog', 'confidence')],
  },
  {
    cle: 'mental/communication',
    domaine: 'mental',
    type: 'conseil',
    sujet: 'Communiquer sur le terrain : annoncer « j’ai ! », signaler les attaques adverses, encourager.',
    materiaux: [doc('fivb-manuel', 'communication', 'call', 'talk', 'mine')],
  },
];
