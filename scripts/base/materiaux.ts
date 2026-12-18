import { decouper, extraits, texteDepuisBalises, texteDepuisCsv } from './texte';
import { fetchCached, sha256 } from './lib';
import type { MateriauRef } from './selection';
import {
  DOCUMENTS,
  EXERCISES_DATASET_JSON,
  FREE_EXERCISE_DB_IMAGES,
  FREE_EXERCISE_DB_JSON,
  SOURCES,
  wikipediaApi,
  wikipediaUrl,
  type DocumentId,
  type SourceId,
} from './sources';

/**
 * Matériaux : ce qu'on donne à l'IA pour rédiger une fiche (un exercice d'une base, des passages
 * d'un manuel ou d'un article), avec la source et la licence qui iront sur la fiche.
 */

export interface FedbExercise {
  id: string;
  name: string;
  force?: string | null;
  level?: string;
  mechanic?: string | null;
  equipment?: string | null;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  instructions?: string[];
  category?: string;
  images?: string[];
}

export interface ExdsExercise {
  id: string;
  name: string;
  category?: string;
  body_part?: string;
  equipment?: string;
  target?: string;
  muscle_group?: string;
  secondary_muscles?: string[];
  instructions?: Record<string, string>;
  instruction_steps?: Record<string, string[]>;
}

export interface Materiau {
  source: SourceId;
  originalId: string;
  titre: string;
  url: string;
  licence: string;
  attribution?: string;
  /** Licence libre : reformulation permise. Sinon : synthèse originale seulement. */
  libre: boolean;
  texte: string;
  /** Photos réutilisables (domaine public), à copier dans l'app. */
  images: string[];
  /** Nom de l'exercice dans sa base, pour le dédoublonnage. */
  nom?: string;
  empreinte: string;
}

/** Ce qui va chercher les données : réel (réseau + cache) ou simulé dans les tests. */
export interface Chargeur {
  freeExerciseDb(): Promise<FedbExercise[]>;
  exercisesDataset(): Promise<ExdsExercise[]>;
  /** Le texte d'un document découpé en morceaux (une page de PDF, quelques paragraphes d'une page web). */
  document(id: DocumentId): Promise<string[]>;
  /** Le texte d'un article de Wikipédia en français (titre après redirection). */
  wikipedia(titre: string): Promise<{ titre: string; texte: string }>;
}

export class MateriauIndisponible extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MateriauIndisponible';
  }
}

/** En dessous, un document téléchargé n'a pas vraiment de contenu. */
const TEXTE_MINIMUM = 400;

async function textePdf(data: Buffer): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: false });
  // Une page de PDF est un bon morceau ; une page très dense est recoupée.
  return text.flatMap((page) => (page.length > 4000 ? decouper(page.replace(/\n/g, '\n\n'), 2500) : [page.replace(/\s+/g, ' ').trim()]))
    .filter((p) => p.length > 40);
}

export function creerChargeur(opts: { fetchImpl?: typeof fetch; essais?: number } = {}): Chargeur {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const tries = opts.essais ?? 3;
  const memo = new Map<string, Promise<unknown>>();
  function once<T>(key: string, run: () => Promise<T>): Promise<T> {
    let hit = memo.get(key) as Promise<T> | undefined;
    if (!hit) {
      hit = run();
      memo.set(key, hit);
    }
    return hit;
  }
  return {
    freeExerciseDb: () =>
      once('fedb', async () => JSON.parse((await fetchCached(FREE_EXERCISE_DB_JSON, { fetchImpl, tries })).toString('utf8')) as FedbExercise[]),
    exercisesDataset: () =>
      once('exds', async () => JSON.parse((await fetchCached(EXERCISES_DATASET_JSON, { fetchImpl, tries })).toString('utf8')) as ExdsExercise[]),
    document: (id) =>
      once(`doc:${id}`, async () => {
        let derniere: unknown;
        for (const url of DOCUMENTS[id].telechargement) {
          try {
            const data = await fetchCached(url, { fetchImpl, tries });
            // Un PDF commence par « %PDF » ; un tableau exporté en CSV le dit dans son adresse ;
            // le reste est du HTML ou du XML.
            const morceaux =
              data.subarray(0, 4).toString('latin1') === '%PDF'
                ? await textePdf(data)
                : decouper(/[?&]format=csv\b|out:csv/.test(url) ? texteDepuisCsv(data.toString('utf8')) : texteDepuisBalises(data.toString('utf8')));
            // Une page presque vide (page d'attente, connexion demandée) : on essaie l'adresse suivante.
            if (morceaux.join('').length < TEXTE_MINIMUM) throw new MateriauIndisponible(`Presque rien à lire : ${url}`);
            return morceaux;
          } catch (err) {
            derniere = err;
          }
        }
        throw derniere instanceof Error ? derniere : new MateriauIndisponible(`Document injoignable : ${id}`);
      }),
    wikipedia: (titre) =>
      once(`wiki:${titre}`, async () => {
        const data = JSON.parse((await fetchCached(wikipediaApi(titre), { fetchImpl, tries, accept: 'application/json' })).toString('utf8')) as {
          query?: { pages?: Array<{ title?: string; extract?: string; missing?: boolean }> };
        };
        const page = data.query?.pages?.[0];
        if (!page || page.missing || !page.extract) throw new MateriauIndisponible(`Article Wikipédia introuvable : ${titre}`);
        return { titre: page.title ?? titre, texte: page.extract };
      }),
  };
}

function liste(label: string, values: Array<string | null | undefined> | undefined): string {
  const clean = (values ?? []).filter((v): v is string => Boolean(v));
  return clean.length ? `${label} : ${clean.join(', ')}` : '';
}

export function materiauFedb(e: FedbExercise): Materiau {
  const info = SOURCES['free-exercise-db'];
  const texte = [
    `Nom : ${e.name}`,
    [
      liste('Catégorie', [e.category]),
      liste('Niveau', [e.level]),
      liste('Matériel', [e.equipment]),
      liste('Mouvement', [e.force, e.mechanic]),
    ]
      .filter(Boolean)
      .join(' · '),
    liste('Muscles principaux', e.primaryMuscles),
    liste('Muscles secondaires', e.secondaryMuscles),
    'Instructions :',
    ...(e.instructions ?? []).map((s, i) => `${i + 1}. ${s}`),
  ]
    .filter(Boolean)
    .join('\n');
  return {
    source: 'free-exercise-db',
    originalId: e.id,
    titre: e.name,
    url: `${info.url}/blob/main/exercises/${encodeURIComponent(e.id)}.json`,
    licence: info.licence,
    ...(info.attribution ? { attribution: info.attribution } : {}),
    libre: info.libre,
    texte,
    images: (e.images ?? []).map((p) => FREE_EXERCISE_DB_IMAGES + p.split('/').map(encodeURIComponent).join('/')),
    nom: e.name,
    empreinte: sha256(texte),
  };
}

export function materiauExds(e: ExdsExercise): Materiau {
  const info = SOURCES['exercises-dataset'];
  const etapes = e.instruction_steps?.fr ?? e.instruction_steps?.en ?? [];
  const texte = [
    `Nom : ${e.name}`,
    [liste('Catégorie', [e.category]), liste('Matériel', [e.equipment]), liste('Muscle visé', [e.target])].filter(Boolean).join(' · '),
    liste('Muscles secondaires', e.secondary_muscles),
    'Instructions :',
    ...(etapes.length ? etapes.map((s, i) => `${i + 1}. ${s}`) : [e.instructions?.fr ?? e.instructions?.en ?? '']),
  ]
    .filter(Boolean)
    .join('\n');
  return {
    source: 'exercises-dataset',
    originalId: e.id,
    titre: e.name,
    url: info.url,
    licence: info.licence,
    ...(info.attribution ? { attribution: info.attribution } : {}),
    libre: info.libre,
    texte,
    // Les animations sont © Gym visual (conditions à part) : jamais reprises.
    images: [],
    nom: e.name,
    empreinte: sha256(texte),
  };
}

/** Budget de texte par document, pour rester loin des limites de l'IA gratuite. */
const BUDGET_DOCUMENT = 8000;

export async function chargerMateriau(ref: MateriauRef, chargeur: Chargeur): Promise<Materiau> {
  switch (ref.kind) {
    case 'free-exercise-db': {
      const e = (await chargeur.freeExerciseDb()).find((x) => x.id === ref.id);
      if (!e) throw new MateriauIndisponible(`Exercice absent de free-exercise-db : ${ref.id}`);
      return materiauFedb(e);
    }
    case 'exercises-dataset': {
      const e = (await chargeur.exercisesDataset()).find((x) => x.id === ref.id);
      if (!e) throw new MateriauIndisponible(`Exercice absent d’exercises-dataset : ${ref.id}`);
      return materiauExds(e);
    }
    case 'wikipedia': {
      const page = await chargeur.wikipedia(ref.titre);
      const passages = extraits(decouper(page.texte), ref.motsCles, BUDGET_DOCUMENT);
      if (passages.length === 0) throw new MateriauIndisponible(`Rien sur ${ref.motsCles.join(', ')} dans l’article ${page.titre}`);
      const texte = passages.join('\n\n');
      return {
        source: 'wikipedia-fr',
        originalId: page.titre,
        titre: `Wikipédia, article « ${page.titre} »`,
        url: wikipediaUrl(page.titre),
        licence: SOURCES['wikipedia-fr'].licence,
        attribution: `Contributeurs de Wikipédia, article « ${page.titre} », CC BY-SA 4.0`,
        libre: true,
        texte,
        images: [],
        empreinte: sha256(texte),
      };
    }
    case 'document': {
      const info = DOCUMENTS[ref.document];
      const source = SOURCES[info.source];
      const passages = extraits(await chargeur.document(ref.document), ref.motsCles, BUDGET_DOCUMENT);
      if (passages.length === 0) throw new MateriauIndisponible(`Rien sur ${ref.motsCles.join(', ')} dans ${source.titre}`);
      const texte = passages.join('\n\n');
      return {
        source: info.source,
        originalId: ref.document,
        titre: source.titre,
        url: source.url,
        licence: source.licence,
        ...(source.attribution ? { attribution: source.attribution } : {}),
        libre: source.libre,
        texte,
        images: [],
        empreinte: sha256(texte),
      };
    }
  }
}
