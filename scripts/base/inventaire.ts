import { z } from 'zod';
import { parseJsonLoose } from '../../src/lib/ai/gateway';
import type { DOMAINES } from '../../src/lib/data/schemas';
import { ErreurBloquante, QuotaEpuise, type GenerateurIA } from './ia';
import { sha256 } from './lib';
import type { Chargeur } from './materiaux';
import type { ElementSelection } from './selection';
import type { DocumentId } from './sources';
import { plier } from './texte';

/**
 * Inventaire des sujets des documents (manuels FIVB, cahier mobilesport, documents FFVolley, règles,
 * études en accès libre) :
 * l'IA lit chaque document par groupes de pages et liste les sujets qui méritent une fiche (gestes,
 * exercices avec ballon, placement, règles, prévention, mental). Chaque sujet devient un élément
 * des lots par domaine, rédigé ensuite à partir des passages qui en parlent.
 *
 * L'inventaire est rangé dans scripts/base/inventaire/<document>.json : seulement des titres et des
 * consignes rédigés par l'IA, et quelques mots-clés pour retrouver les passages, jamais de texte
 * du document. Il est reprenable : un groupe de pages déjà lu (même texte, même version) n'est
 * jamais relu.
 */

export const INVENTAIRE_VERSION = 1;

/** Documents inventoriés, dans l'ordre (les premiers donnent leurs sujets en priorité). */
export const DOCUMENTS_INVENTAIRE: DocumentId[] = [
  'fivb-manuel',
  'fivb-manuel-2',
  'mobilesport',
  'ffvolley-educ-volley',
  'ffvolley-cycle-smashy',
  'ffvolley-smashy',
  'letstalkvolleyball',
  'fivb-regles',
  'volleyveilig',
  'tendinopathie-rotulienne',
];

/** Taille d'un groupe de pages envoyé en un appel. */
const TAILLE_GROUPE = 12_000;

type DomaineInventaire = Extract<(typeof DOMAINES)[number], 'technique' | 'placement' | 'prevention' | 'mental'>;

export const sujetIASchema = z.object({
  titre: z.string().describe('Titre de la future fiche, en français, 3 à 8 mots.'),
  domaine: z.enum(['technique', 'placement', 'prevention', 'mental']),
  type: z.enum(['exercice', 'theorie', 'conseil']),
  sujet: z.string().describe('Ce que la fiche doit traiter, en une phrase en français.'),
  motsCles: z.array(z.string()).describe('2 à 6 mots ou expressions présents tels quels dans ces pages, dans la langue du document.'),
});
export type SujetIA = z.infer<typeof sujetIASchema>;

const reponseSchema = z.object({ sujets: z.array(sujetIASchema) });

export const fichierInventaireSchema = z.object({
  version: z.number().int(),
  document: z.string(),
  groupes: z.array(z.object({ empreinte: z.string(), sujets: z.array(sujetIASchema) })),
});
export type FichierInventaire = z.infer<typeof fichierInventaireSchema>;

export const SYSTEME_INVENTAIRE = `Tu dresses l'inventaire des sujets d'un document de volley-ball, pour une base de fiches en français.
Le lecteur des fiches : un joueur loisir en salle, qui joue depuis un an, sans poste fixe.

Liste chaque sujet distinct de ces pages qui mérite sa propre fiche pour ce joueur :
- technique : un geste (service, réception, passe, attaque, contre, défense, déplacements) ou un point précis d'un geste ;
- un exercice ou un jeu d'entraînement avec ballon décrit dans les pages : type « exercice », dans le domaine du geste travaillé ;
- placement : systèmes de jeu, rotations, couverture, positions en réception et en défense, rôles des postes, tactique, et les règles utiles en match (type « theorie ») ;
- prévention : échauffement, blessures fréquentes et comment les éviter ;
- mental : concentration, confiance, communication, gestion de l'erreur.

Ignore : organisation de club ou de compétition, histoire, méthodes pour enseigner aux enfants, préparation de séances pour entraîneurs, gestes et procédures de l'arbitre, feuille de match, équipement officiel, sujets trop pointus pour un joueur loisir.
N'ajoute pas un sujet déjà couvert (liste fournie) ni deux fois le même sujet.
Les mots-clés servent à retrouver les passages : 2 à 6 mots ou courtes expressions qui apparaissent tels quels dans ces pages, dans la langue du document.
Ne recopie aucune phrase du document. Réponds avec une liste vide s'il n'y a rien d'utile.`;

/** Regroupe les morceaux d'un document en groupes d'environ `taille` caractères. */
export function grouper(morceaux: string[], taille = TAILLE_GROUPE): string[][] {
  const groupes: string[][] = [];
  let courant: string[] = [];
  let longueur = 0;
  for (const m of morceaux) {
    if (longueur + m.length > taille && courant.length > 0) {
      groupes.push(courant);
      courant = [];
      longueur = 0;
    }
    courant.push(m);
    longueur += m.length;
  }
  if (courant.length) groupes.push(courant);
  return groupes;
}

function slug(texte: string): string {
  return plier(texte).split(' ').filter(Boolean).slice(0, 8).join('-');
}

function mots(texte: string): Set<string> {
  return new Set(plier(texte).split(' ').filter((m) => m.length > 2));
}

/** Deux titres qui parlent de la même chose (mots communs). */
export function memeSujet(a: string, b: string, seuil = 0.75): boolean {
  const ma = mots(a);
  const mb = mots(b);
  if (ma.size === 0 || mb.size === 0) return false;
  let communs = 0;
  for (const m of ma) if (mb.has(m)) communs += 1;
  return communs / (ma.size + mb.size - communs) >= seuil;
}

export interface ResultatInventaire {
  fichier: FichierInventaire;
  appels: number;
  arret?: string;
  indisponible?: string;
}

/** Lit (ou reprend) l'inventaire d'un document. Sans IA, rend l'inventaire existant tel quel. */
export async function inventorier(opts: {
  document: DocumentId;
  chargeur: Chargeur;
  ia?: GenerateurIA;
  existant?: unknown;
  /** Sujets déjà couverts ailleurs (jeu de validation, documents précédents). */
  dejaCouverts: string[];
  /** Nombre maximal d'appels pour ce document dans ce lancement. */
  maxAppels?: number;
  journal?(message: string): void;
}): Promise<ResultatInventaire> {
  const ancien = fichierInventaireSchema.safeParse(opts.existant);
  const anciens = new Map<string, SujetIA[]>();
  if (ancien.success && ancien.data.version === INVENTAIRE_VERSION) for (const g of ancien.data.groupes) anciens.set(g.empreinte, g.sujets);
  const fichier: FichierInventaire = { version: INVENTAIRE_VERSION, document: opts.document, groupes: [] };

  let morceaux: string[];
  try {
    morceaux = await opts.chargeur.document(opts.document);
  } catch (err) {
    // Document injoignable aujourd'hui : on garde l'inventaire déjà fait.
    return {
      fichier: ancien.success ? ancien.data : fichier,
      appels: 0,
      indisponible: err instanceof Error ? err.message : String(err),
    };
  }

  const couverts = [...opts.dejaCouverts];
  const maxAppels = opts.maxAppels ?? Number.POSITIVE_INFINITY;
  let appels = 0;
  let arret: string | undefined;
  const groupes = grouper(morceaux);
  for (const [n, groupe] of groupes.entries()) {
    const texte = groupe.join('\n\n');
    const empreinte = sha256(`${INVENTAIRE_VERSION}:${texte}`).slice(0, 16);
    const deja = anciens.get(empreinte);
    if (deja) {
      fichier.groupes.push({ empreinte, sujets: deja });
      couverts.push(...deja.map((s) => s.titre));
      continue;
    }
    if (!opts.ia || arret || appels >= maxAppels) continue;
    const prompt = [
      `DOCUMENT : ${opts.document}, pages ${n + 1} sur ${groupes.length} (groupe de pages).`,
      '',
      'SUJETS DÉJÀ COUVERTS (ne pas répéter)',
      couverts.length ? couverts.map((c) => `- ${c}`).join('\n') : '(aucun)',
      '',
      'PAGES',
      '---',
      texte,
      '---',
      'Réponds avec { "sujets": [...] } au format JSON demandé.',
    ].join('\n');
    try {
      appels += 1;
      const reponse = await opts.ia.generer(SYSTEME_INVENTAIRE, [{ role: 'user', text: prompt }], SCHEMA_REPONSE);
      const parsed = reponseSchema.safeParse(parseJsonLoose(reponse));
      if (!parsed.success) {
        opts.journal?.(`  inventaire ${opts.document}, groupe ${n + 1} : réponse illisible, à refaire.`);
        continue;
      }
      // Les mots-clés doivent vraiment se trouver dans les pages, sinon le sujet est introuvable.
      const plie = plier(texte);
      const sujets = parsed.data.sujets
        .map((s) => ({ ...s, motsCles: s.motsCles.filter((m) => m.trim() && plie.includes(plier(m))).slice(0, 6) }))
        .filter((s) => s.motsCles.length > 0 && s.titre.trim());
      fichier.groupes.push({ empreinte, sujets });
      couverts.push(...sujets.map((s) => s.titre));
      opts.journal?.(`  inventaire ${opts.document}, groupe ${n + 1}/${groupes.length} : ${sujets.length} sujet(s).`);
    } catch (err) {
      if (err instanceof QuotaEpuise) {
        arret = err.message;
        continue;
      }
      if (err instanceof ErreurBloquante) throw err;
      opts.journal?.(`  inventaire ${opts.document}, groupe ${n + 1} : ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { fichier, appels, ...(arret ? { arret } : {}) };
}

const SCHEMA_REPONSE = (() => {
  const { $schema: _ignore, ...schema } = z.toJSONSchema(reponseSchema) as Record<string, unknown>;
  return schema;
})();

/**
 * Les éléments à rédiger tirés des inventaires : un sujet présent dans plusieurs documents ne donne
 * qu'une fiche, qui puise dans chacun. Un sujet du jeu de validation n'est pas refait.
 */
export function elementsDepuisInventaires(
  inventaires: FichierInventaire[],
  dejaCouverts: Array<{ titre: string; domaine: ElementSelection['domaine'] }>,
): ElementSelection[] {
  const out: Array<ElementSelection & { titre: string }> = [];
  const cles = new Set<string>();
  for (const inv of inventaires) {
    const document = inv.document as DocumentId;
    for (const g of inv.groupes) {
      for (const s of g.sujets) {
        if (dejaCouverts.some((d) => d.domaine === s.domaine && memeSujet(d.titre, s.titre, 0.5))) continue;
        const jumeau = out.find((e) => e.domaine === s.domaine && memeSujet(e.titre, s.titre));
        if (jumeau) {
          const ref = jumeau.materiaux.find((m) => m.kind === 'document' && m.document === document);
          if (ref && ref.kind === 'document') ref.motsCles = [...new Set([...ref.motsCles, ...s.motsCles])].slice(0, 10);
          else jumeau.materiaux.push({ kind: 'document', document, motsCles: s.motsCles });
          continue;
        }
        let cle = `${s.domaine}/${slug(s.titre)}`;
        for (let n = 2; cles.has(cle); n += 1) cle = `${s.domaine}/${slug(s.titre)}-${n}`;
        cles.add(cle);
        out.push({
          cle,
          titre: s.titre,
          domaine: s.domaine as DomaineInventaire,
          type: s.type,
          sujet: `${s.titre} : ${s.sujet}`,
          materiaux: [{ kind: 'document', document, motsCles: s.motsCles }],
        });
      }
    }
  }
  return out.map(({ titre: _titre, ...e }) => e);
}
