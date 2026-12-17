import { z } from 'zod';

/**
 * Vocabulaire commun à toute l'app : les mêmes mots servent au Journal (étiquettes), à la Synthèse
 * (tendances par sujet), au Programme (chantiers) et à la Bibliothèque (filtres des fiches).
 * On ajoute des valeurs, on n'en retire jamais : une ancienne note doit toujours se relire.
 */

export const SUJETS = [
  'service',
  'reception',
  'passe',
  'attaque',
  'contre',
  'defense',
  'placement',
  'deplacements',
  'physique',
  'prevention',
  'mental',
  'communication',
  'regles',
  'autre',
] as const;
export type Sujet = (typeof SUJETS)[number];
export const sujetSchema = z.enum(SUJETS).catch('autre');

export const SUJET_LABELS: Record<Sujet, string> = {
  service: 'Service',
  reception: 'Réception',
  passe: 'Passe',
  attaque: 'Attaque',
  contre: 'Contre',
  defense: 'Défense',
  placement: 'Placement et rotations',
  deplacements: 'Déplacements et appuis',
  physique: 'Physique',
  prevention: 'Prévention et récup',
  mental: 'Mental',
  communication: 'Communication',
  regles: 'Règles et théorie',
  autre: 'Autre',
};

/** Étiquettes posées par l'analyse sur chaque morceau de note. */
export const ETIQUETTES = [
  'positif',
  'negatif',
  'lacune',
  'a-travailler',
  'reproche',
  'conseil',
  'question',
  'affirmation',
] as const;
export type Etiquette = (typeof ETIQUETTES)[number];
export const etiquetteSchema = z.enum(ETIQUETTES).catch('affirmation');

export const ETIQUETTE_LABELS: Record<Etiquette, string> = {
  positif: 'Positif',
  negatif: 'Négatif',
  lacune: 'Lacune',
  'a-travailler': 'À travailler',
  reproche: 'Reproche',
  conseil: 'Conseil',
  question: 'Question',
  affirmation: 'Affirmation',
};

/** Sens de chaque étiquette pour les tendances : +1 réussite, −1 difficulté, 0 neutre. */
export const POLARITE: Record<Etiquette, -1 | 0 | 1> = {
  positif: 1,
  negatif: -1,
  lacune: -1,
  'a-travailler': -1,
  reproche: -1,
  conseil: 0,
  question: 0,
  affirmation: 0,
};

export const LOCUTEURS = ['moi', 'coach', 'coequipier', 'autre'] as const;
export type Locuteur = (typeof LOCUTEURS)[number];

export const POSTES = ['passeur', 'pointu', 'central', 'receptionneur-attaquant', 'libero'] as const;
export type Poste = (typeof POSTES)[number];

export const POSTE_LABELS: Record<Poste, string> = {
  passeur: 'Passeur',
  pointu: 'Pointu',
  central: 'Central',
  'receptionneur-attaquant': 'Réceptionneur-attaquant',
  libero: 'Libéro',
};

export const LOCUTEUR_LABELS: Record<Locuteur, string> = {
  moi: 'Moi',
  coach: 'Coach',
  coequipier: 'Coéquipier',
  autre: 'Quelqu’un d’autre',
};

/** Type de séance dont parle une note du journal. */
export const SEANCE_TYPES = ['entrainement', 'match', 'perso', 'muscu'] as const;
export type SeanceType = (typeof SEANCE_TYPES)[number];

export const SEANCE_TYPE_LABELS: Record<SeanceType, string> = {
  entrainement: 'Entraînement',
  match: 'Match',
  perso: 'Séance perso',
  muscu: 'Muscu',
};

export const NIVEAUX = ['debutant', 'intermediaire', 'avance'] as const;
export type Niveau = (typeof NIVEAUX)[number];

export const LIEUX = ['salle', 'maison', 'exterieur', 'plage'] as const;
export type Lieu = (typeof LIEUX)[number];

export const MATERIEL = [
  'aucun',
  'ballon',
  'mur',
  'filet',
  'plots',
  'elastique',
  'halteres',
  'kettlebell',
  'medecine-ball',
  'banc',
  'box',
  'echelle',
  'barre',
  'machine',
  'tapis',
  'autre',
] as const;
export type Materiel = (typeof MATERIEL)[number];
