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
  | 'ffvolley-educ-volley'
  | 'ffvolley-smashy'
  | 'ffvolley-cycle-smashy'
  | 'letstalkvolleyball'
  | 'volleyveilig'
  | 'tendinopathie-rotulienne'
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
  // Fédération française de volley (FFVolley, anciennement FFVB) : documents en français, pensés pour
  // l'école, dont on ne garde que les gestes et les situations de jeu (l'inventaire ignore la pédagogie).
  'ffvolley-educ-volley': {
    titre: 'FFVolley, Educ Volley : aide méthodologique du volley scolaire (2017)',
    url: 'https://www.ffvb.org/data/Files/2018_DIVERS/2017_EDUCVOLLEY_BD.pdf',
    licence: 'Synthèse originale (document © FFVolley)',
    libre: false,
  },
  'ffvolley-smashy': {
    titre: 'FFVolley, Opération Smashy : découverte et apprentissage du volley-ball',
    url: 'https://www.ffvb.org/data/Files/SMASHY/SMASHY-MD.pdf',
    licence: 'Synthèse originale (document © FFVolley)',
    libre: false,
  },
  'ffvolley-cycle-smashy': {
    titre: 'FFVolley, cycle Smashy en 8 séances et ses exercices',
    url: 'https://www.ffvb.org/data/Files/cyclepedag_exe.pdf',
    licence: 'Synthèse originale (document © FFVolley)',
    libre: false,
  },
  // Base d'exercices envoyés par des entraîneurs, publiée gratuitement dans un Google Sheets, sans
  // licence : on n'en garde que l'idée de chaque exercice, réécrite, avec un lien.
  letstalkvolleyball: {
    titre: 'Let’s Talk Volleyball, base d’exercices des entraîneurs',
    url: 'https://www.letstalkvolleyball.com/drill-database',
    licence: 'Synthèse originale (exercices © leurs auteurs)',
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
  'tendinopathie-rotulienne': {
    titre: 'The Best Current Research on Patellar Tendinopathy: A Review of Published Meta-Analyses (Sports, 2024)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10893258/',
    licence: 'CC BY 4.0',
    attribution: 'Auteurs de l’article, Sports (MDPI) 2024, CC BY 4.0',
    libre: true,
  },
  volleytracker: {
    titre: 'VolleyTracker',
    url: 'https://github.com/IceRayZer/APP_VolleyTracker',
    licence: 'Synthèse originale',
    libre: false,
  },
};

/** Le Google Sheets public de la base d'exercices de Let's Talk Volleyball. */
const LETS_TALK_VOLLEYBALL_SHEET = 'https://docs.google.com/spreadsheets/d/1DyWeZFXlEgA2Gv7zZyO5WNeFGMpU3yhkQXi2g87KL0w';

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
  // Le site répond avec et sans « www » : on essaie les deux.
  'ffvolley-educ-volley': {
    source: 'ffvolley-educ-volley',
    telechargement: [SOURCES['ffvolley-educ-volley'].url, 'https://ffvb.org/data/Files/2018_DIVERS/2017_EDUCVOLLEY_BD.pdf'],
  },
  'ffvolley-smashy': {
    source: 'ffvolley-smashy',
    telechargement: [SOURCES['ffvolley-smashy'].url, 'https://ffvb.org/data/Files/SMASHY/SMASHY-MD.pdf'],
  },
  'ffvolley-cycle-smashy': {
    source: 'ffvolley-cycle-smashy',
    telechargement: [SOURCES['ffvolley-cycle-smashy'].url, 'https://ffvb.org/data/Files/cyclepedag_exe.pdf'],
  },
  // Texte intégral de l'article en accès libre : Europe PMC (API), sinon l'éditeur, sinon PubMed Central.
  volleyveilig: {
    source: 'volleyveilig',
    telechargement: [
      'https://www.ebi.ac.uk/europepmc/webservices/rest/PMC5541696/fullTextXML',
      'https://bmcmusculoskeletdisord.biomedcentral.com/articles/10.1186/s12891-017-1699-6',
      SOURCES.volleyveilig.url,
    ],
  },
  // Le tableau entier (tous ses onglets) en page web, sinon son premier onglet en CSV.
  letstalkvolleyball: {
    source: 'letstalkvolleyball',
    telechargement: [
      `${LETS_TALK_VOLLEYBALL_SHEET}/htmlview`,
      `${LETS_TALK_VOLLEYBALL_SHEET}/export?format=csv`,
    ],
  },
  // Revue des méta-analyses sur la tendinopathie rotulienne (« genou du sauteur »), en accès libre.
  'tendinopathie-rotulienne': {
    source: 'tendinopathie-rotulienne',
    telechargement: [
      'https://www.ebi.ac.uk/europepmc/webservices/rest/PMC10893258/fullTextXML',
      'https://www.mdpi.com/2075-4663/12/2/46',
      SOURCES['tendinopathie-rotulienne'].url,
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
