import { addDays, isoDay } from '../data/dates';
import type { Contexte, Note, Segment } from '../data/schemas';

/**
 * Un journal d'exemple de 4 semaines (loisir, 2 entraînements par semaine, un match), pour voir
 * la Synthèse avant d'avoir assez de notes. Jamais rangé dans tes données : il sert seulement à
 * l'écran « Exemple » et aux tests.
 */

type S = [Segment['etiquette'], Segment['sujet'], string, Segment['locuteur']?];

interface Brouillon {
  ilYa: number;
  kind?: Note['kind'];
  contexte?: Contexte;
  match?: Note['match'];
  segments: S[];
}

const JOURNAL: Brouillon[] = [
  // Il y a 3 à 4 semaines : la réception coince, le service va.
  {
    ilYa: 26,
    contexte: { seance: 'entrainement', energie: 4, confiance: 3, humeur: 4 },
    segments: [
      ['negatif', 'reception', 'Je prends les services flottants trop près du corps.'],
      ['positif', 'service', 'Mes services passaient bien ce soir.'],
      ['conseil', 'reception', 'Plie les jambes avant que le serveur frappe.', 'coach'],
    ],
  },
  {
    ilYa: 23,
    contexte: { seance: 'entrainement', energie: 3, confiance: 2, humeur: 3 },
    segments: [
      ['lacune', 'reception', 'Encore trois réceptions ratées sur les flottants.'],
      ['negatif', 'mental', 'J’ai perdu mes moyens après deux erreurs de suite.'],
      ['positif', 'service', 'Service régulier, aucune faute.'],
    ],
  },
  {
    ilYa: 19,
    contexte: { seance: 'entrainement', energie: 4, confiance: 3, humeur: 4 },
    segments: [
      ['negatif', 'reception', 'Je recule au lieu d’avancer sur la balle.'],
      ['reproche', 'reception', 'Tu restes debout en réception.', 'coequipier'],
      ['positif', 'attaque', 'Deux belles attaques en 4.'],
    ],
  },
  {
    ilYa: 16,
    contexte: { seance: 'entrainement', energie: 3, fatigue: 3, confiance: 3, humeur: 3, douleur: { zone: 'épaule droite', intensite: 3 } },
    segments: [
      ['positif', 'reception', 'Mieux en réception quand je suis bas.'],
      ['negatif', 'reception', 'Mais toujours en retard sur les balles courtes.'],
      ['a-travailler', 'contre', 'Je saute trop tôt au contre.'],
    ],
  },
  // Ces 2 dernières semaines : la réception progresse, le contre devient le point faible.
  {
    ilYa: 12,
    contexte: { seance: 'entrainement', energie: 4, fatigue: 2, confiance: 4, humeur: 4 },
    segments: [
      ['positif', 'reception', 'Bien fléchi, les réceptions arrivent sur la passeuse.'],
      ['negatif', 'contre', 'Contre trop tôt, l’attaquant m’attend.'],
      ['conseil', 'contre', 'Saute après l’attaquant, pas avec lui.', 'coach'],
      ['question', 'placement', 'Où je dois me placer en défense quand on est en 5-1 ?'],
    ],
  },
  {
    ilYa: 10,
    kind: 'match',
    contexte: { seance: 'match', energie: 5, confiance: 4, humeur: 5 },
    match: { adversaire: 'Les Requins', score: '25-21, 22-25, 15-12', resultat: 'victoire' },
    segments: [
      ['positif', 'service', 'Six services gagnants dans le match.'],
      ['positif', 'reception', 'Réception solide sur leur meilleur serveur.'],
      ['lacune', 'contre', 'Aucun contre utile de tout le match.'],
      ['reproche', 'contre', 'Tes mains ne passent pas au-dessus du filet.', 'coequipier'],
    ],
  },
  {
    ilYa: 8,
    contexte: { seance: 'perso', energie: 3, fatigue: 3 },
    segments: [
      ['positif', 'physique', 'Vingt minutes de gainage sans pause.'],
      ['question', 'regles', 'Est-ce que le libéro peut faire une passe haute devant la ligne des 3 mètres ?'],
    ],
  },
  {
    ilYa: 5,
    contexte: { seance: 'entrainement', energie: 3, fatigue: 4, confiance: 3, humeur: 3, douleur: { zone: 'épaule droite', intensite: 5 } },
    segments: [
      ['negatif', 'contre', 'Encore en retard au contre sur les attaques rapides.'],
      ['a-travailler', 'contre', 'Il faut que je lise mieux la passe adverse.'],
      ['positif', 'reception', 'Plus de réception ratée sur les flottants.'],
      ['conseil', 'contre', 'Regarde la passeuse, puis l’attaquant.', 'coach'],
    ],
  },
  {
    ilYa: 2,
    contexte: { seance: 'entrainement', energie: 4, fatigue: 3, confiance: 4, humeur: 4 },
    segments: [
      ['negatif', 'contre', 'Je pénètre mal au-dessus du filet au contre.'],
      ['positif', 'service', 'Service flottant qui tombe bien en zone 1.'],
      ['positif', 'communication', 'J’ai bien annoncé mes balles.'],
    ],
  },
  {
    ilYa: 0,
    contexte: { seance: 'perso', energie: 4, confiance: 4, humeur: 4 },
    segments: [
      ['positif', 'reception', 'Réception contre le mur : 50 de suite.'],
      ['a-travailler', 'contre', 'Travailler le timing du saut au contre.'],
    ],
  },
];

export function journalExemple(now = Date.now()): Note[] {
  const today = isoDay(now);
  return JOURNAL.map((b, k) => {
    const day = addDays(today, -b.ilYa);
    const at = now - b.ilYa * 86_400_000 - (JOURNAL.length - k);
    const segments = b.segments.map(([etiquette, sujet, citation, locuteur = 'moi']) => ({ etiquette, sujet, citation, locuteur }));
    return {
      id: `n_exemple${k}`,
      createdAt: at,
      updatedAt: at,
      kind: b.kind ?? 'bilan',
      day,
      text: segments.map((s) => s.citation).join(' '),
      edited: false,
      ...(b.contexte ? { contexte: b.contexte } : {}),
      ...(b.match ? { match: b.match } : {}),
      pipeline: { transcription: 'sans-objet', analyse: 'faite' },
      analysis: { at, provider: 'exemple', model: 'exemple', promptVersion: 1, segments },
      sujets: [...new Set(segments.map((s) => s.sujet))],
      tags: [],
      links: { fiches: [], chantiers: [] },
    } satisfies Note;
  });
}
