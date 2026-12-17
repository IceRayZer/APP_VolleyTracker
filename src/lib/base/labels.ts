import type { Fiche } from '../data/schemas';
import type { Lieu, Materiel, Niveau } from '../data/vocab';

/** Libellés des champs des fiches, partagés par l'app et par les scripts de génération. */

export const DOMAINE_LABELS: Record<Fiche['domaine'], string> = {
  technique: 'Technique avec ballon',
  placement: 'Placement et tactique',
  renfo: 'Renforcement musculaire',
  detente: 'Détente, appuis, vitesse',
  prevention: 'Mobilité, prévention, récup',
  mental: 'Mental et règles',
};

/** Version courte, pour les filtres. */
export const DOMAINE_COURT: Record<Fiche['domaine'], string> = {
  technique: 'Technique',
  placement: 'Placement',
  renfo: 'Renfo',
  detente: 'Détente',
  prevention: 'Prévention',
  mental: 'Mental et règles',
};

export const TYPE_LABELS: Record<Fiche['type'], string> = {
  exercice: 'Exercice',
  theorie: 'Théorie',
  conseil: 'Conseil',
  temoignage: 'Témoignage',
};

export const NIVEAU_LABELS: Record<Niveau, string> = {
  debutant: 'Débutant',
  intermediaire: 'Intermédiaire',
  avance: 'Avancé',
};

export const LIEU_LABELS: Record<Lieu, string> = {
  salle: 'Salle',
  maison: 'Maison',
  exterieur: 'Extérieur',
  plage: 'Plage',
};

export const MATERIEL_LABELS: Record<Materiel, string> = {
  aucun: 'Sans matériel',
  ballon: 'Ballon',
  mur: 'Mur',
  filet: 'Filet',
  plots: 'Plots',
  elastique: 'Élastique',
  halteres: 'Haltères',
  kettlebell: 'Kettlebell',
  'medecine-ball': 'Médecine-ball',
  banc: 'Banc',
  box: 'Box',
  echelle: 'Échelle de rythme',
  barre: 'Barre',
  machine: 'Machine',
  tapis: 'Tapis',
  autre: 'Autre matériel',
};

export const VERIFICATION_LABELS: Record<Fiche['verification'], string> = {
  generee: 'Générée automatiquement',
  verifiee: 'Vérifiée',
  perso: 'Fiche perso',
};

export function joueursLabel(j: Fiche['joueurs']): string {
  if (j.max === j.min) return j.min === 1 ? 'Seul' : `${j.min} joueurs`;
  if (j.max === undefined) return j.min === 1 ? 'Seul ou plus' : `${j.min} joueurs ou plus`;
  return `${j.min} à ${j.max} joueurs`;
}

/** Ligne de résumé d'une fiche : « Exercice · Débutant · 5 min · Sans matériel ». */
export function ligneFiche(f: Fiche): string {
  return [
    TYPE_LABELS[f.type],
    NIVEAU_LABELS[f.niveau],
    f.dureeMin ? `${f.dureeMin} min` : '',
    f.type === 'theorie' ? '' : f.materiel.map((m) => MATERIEL_LABELS[m]).join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
}
