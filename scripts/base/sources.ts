/**
 * Les sources de la base de connaissances et leurs droits.
 *
 * Règle d'import (plan de développement) : seules les sources sous licence explicitement libre
 * sont reprises (traduites, reformulées). Les autres servent uniquement à rédiger une synthèse
 * originale, avec un lien vers l'original ; leur texte n'entre jamais dans le dépôt.
 */

export type SourceId =
  | 'free-exercise-db'
  | 'exercises-dataset'
  | 'wikipedia-fr'
  | 'fivb-manuel'
  | 'fivb-manuel-2'
  | 'fivb-regles'
  | 'mobilesport'
  | 'volleyveilig'
  | 'volleytracker';

export interface SourceInfo {
  titre: string;
  url: string;
  licence: string;
  /** Mention à afficher avec la fiche. */
  attribution?: string;
  /**
   * Vrai : licence libre, le contenu peut être traduit et reformulé.
   * Faux : synthèse originale seulement, sans reprise de phrases (contrôlé par controle.ts).
   */
  libre: boolean;
}

export const SOURCES: Record<SourceId, SourceInfo> = {
  'free-exercise-db': {
    titre: 'Free Exercise DB',
    url: 'https://github.com/yuhonas/free-exercise-db',
    licence: 'Unlicense (domaine public)',
    attribution: 'Free Exercise DB (yuhonas), domaine public',
    libre: true,
  },
  'exercises-dataset': {
    titre: 'Exercises Dataset',
    url: 'https://github.com/hasaneyldrm/exercises-dataset',
    // Le texte est sous MIT. Les animations sont © Gym visual, sous conditions : on ne les reprend pas.
    licence: 'MIT (texte seulement)',
    attribution: '© 2026 Hasan Emir Yıldırım, licence MIT',
    libre: true,
  },
  'wikipedia-fr': {
    titre: 'Wikipédia',
    url: 'https://fr.wikipedia.org/',
    licence: 'CC BY-SA 4.0',
    libre: true,
  },
  'fivb-manuel': {
    titre: 'FIVB, Coaches Manual (niveau I)',
    url: 'https://www.fivb.com/wp-content/uploads/2024/03/FIVB_Coach_Manual_EN.pdf',
    licence: 'Synthèse originale (document © FIVB)',
    libre: false,
  },
  'fivb-manuel-2': {
    titre: 'FIVB, Coaches Manual (niveau II)',
    url: 'https://www.fivb.com/wp-content/uploads/2024/03/Coaches_Manual_Level_II_EN.pdf',
    licence: 'Synthèse originale (document © FIVB)',
    libre: false,
  },
  'fivb-regles': {
    titre: 'FIVB, Règles officielles du volleyball 2025-2028',
    url: 'https://www.fivb.com/wp-content/uploads/2025/06/FIVB-Volleyball_Rules2025_2028-FR-v04.pdf',
    licence: 'Synthèse originale (document © FIVB)',
    libre: false,
  },
  mobilesport: {
    titre: 'mobilesport.ch, Volleyball (cahier pratique, OFSPO)',
    url: 'https://www.mobilesport.ch/assets/lbwp-cdn/mobilesport/files/2013/10/praxis_2010_61_volley_f.pdf',
    licence: 'Synthèse originale (document © OFSPO)',
    libre: false,
  },
  volleyveilig: {
    titre:
      'Preventing musculoskeletal injuries among recreational adult volleyball players: design of a randomised prospective controlled trial (BMC Musculoskeletal Disorders, 2017)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5541696/',
    licence: 'CC BY 4.0',
    attribution: 'Auteurs de l’article, BMC Musculoskeletal Disorders 2017, CC BY 4.0',
    libre: true,
  },
  volleytracker: {
    titre: 'VolleyTracker',
    url: 'https://github.com/IceRayZer/APP_VolleyTracker',
    licence: 'Synthèse originale',
    libre: false,
  },
};

/** Documents lus pendant la construction (jamais stockés dans le dépôt). */
export interface DocumentInfo {
  source: SourceId;
  /**
   * Adresses réellement téléchargées, essayées dans l'ordre (la première qui répond gagne).
   * Elles peuvent différer du lien affiché, par exemple une API.
   */
  telechargement: readonly string[];
}

export const DOCUMENTS = {
  'fivb-manuel': { source: 'fivb-manuel', telechargement: [SOURCES['fivb-manuel'].url] },
  'fivb-manuel-2': { source: 'fivb-manuel-2', telechargement: [SOURCES['fivb-manuel-2'].url] },
  'fivb-regles': { source: 'fivb-regles', telechargement: [SOURCES['fivb-regles'].url] },
  mobilesport: { source: 'mobilesport', telechargement: [SOURCES.mobilesport.url] },
  // Texte intégral de l'article en accès libre : Europe PMC (API), sinon l'éditeur, sinon PubMed Central.
  volleyveilig: {
    source: 'volleyveilig',
    telechargement: [
      'https://www.ebi.ac.uk/europepmc/webservices/rest/PMC5541696/fullTextXML',
      'https://bmcmusculoskeletdisord.biomedcentral.com/articles/10.1186/s12891-017-1699-6',
      SOURCES.volleyveilig.url,
    ],
  },
} as const satisfies Record<string, DocumentInfo>;

export type DocumentId = keyof typeof DOCUMENTS;

export const FREE_EXERCISE_DB_JSON =
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';
export const FREE_EXERCISE_DB_IMAGES = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
export const EXERCISES_DATASET_JSON =
  'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json';

export function wikipediaUrl(titre: string): string {
  return `https://fr.wikipedia.org/wiki/${encodeURIComponent(titre.replace(/ /g, '_'))}`;
}

export function wikipediaApi(titre: string): string {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'extracts|info',
    explaintext: '1',
    exsectionformat: 'plain',
    redirects: '1',
    titles: titre,
  });
  return `https://fr.wikipedia.org/w/api.php?${params.toString()}`;
}
