/** Les 13 étapes du plan de développement, pour montrer où en est l'app. */

export interface RoadmapStep {
  n: number;
  title: string;
  done?: boolean;
  current?: boolean;
}

export const ROADMAP: RoadmapStep[] = [
  { n: 1, title: 'Socle : app installable, hors ligne, clé IA', done: true },
  { n: 2, title: 'Dictée en direct et banc d’essai', done: true },
  { n: 3, title: 'Contrat de données, sauvegarde chiffrée', done: true },
  { n: 4, title: 'Journal de bord', done: true },
  { n: 5, title: 'Base de connaissances : jeu de validation', done: true },
  { n: 6, title: 'Base complète et Bibliothèque', done: true },
  { n: 7, title: 'Schémas interactifs (terrain, postures)', done: true },
  { n: 8, title: 'Coach', done: true },
  { n: 9, title: 'Mode séance', done: true },
  { n: 10, title: 'Synthèse', done: true },
  { n: 11, title: 'Programme', done: true },
  { n: 12, title: 'Sauvegarde, synchronisation et finitions', done: true },
  { n: 13, title: 'Ouverture aux amis', current: true },
];
