import { encoderVecteur } from '../../src/lib/ai/embeddings';
import { VECTEURS_FORMAT, vecteursSchema, type Vecteurs } from '../../src/lib/base/catalogue';
import type { Fiche } from '../../src/lib/data/schemas';
import { texteDeFiche } from './fiche';
import { QuotaEpuise, type Vectoriseur } from './ia';

/**
 * Vecteurs de sens d'un pack (recherche par le sens dans l'app). Une fiche dont l'empreinte n'a pas
 * changé garde son vecteur : seuls les nouveaux textes partent chez Gemini, par paquets de 50.
 */

const PAR_APPEL = 50;
/** Assez de texte pour saisir le sens d'une fiche, sans dépasser la limite du modèle. */
const MAX_CARACTERES = 4000;

export function texteAVectoriser(fiche: Fiche): string {
  return [...texteDeFiche(fiche), fiche.muscles.join(', ')].filter(Boolean).join('\n').slice(0, MAX_CARACTERES);
}

export interface ResultatVecteurs {
  fichier: Vecteurs;
  nouveaux: number;
  arret?: string;
}

export async function vectoriserPack(opts: {
  lot: string;
  fiches: Fiche[];
  existant?: unknown;
  vectoriseur: Vectoriseur;
  journal?(message: string): void;
}): Promise<ResultatVecteurs> {
  const { vectoriseur } = opts;
  const ancien = vecteursSchema.safeParse(opts.existant);
  // Un autre modèle ou une autre dimension : tous les vecteurs sont à refaire.
  const reutilisable = ancien.success && ancien.data.modele === vectoriseur.modele && ancien.data.dimension === vectoriseur.dimension;
  const anciens = reutilisable ? ancien.data.vecteurs : {};
  const vecteurs: Vecteurs['vecteurs'] = {};
  const aFaire: Fiche[] = [];
  for (const f of opts.fiches) {
    const v = anciens[f.id];
    if (v && v.e === f.empreinte) vecteurs[f.id] = v;
    else aFaire.push(f);
  }
  let nouveaux = 0;
  let arret: string | undefined;
  for (let i = 0; i < aFaire.length; i += PAR_APPEL) {
    const paquet = aFaire.slice(i, i + PAR_APPEL);
    try {
      const resultats = await vectoriseur.vectoriser(
        paquet.map(texteAVectoriser),
        paquet.map((f) => f.titre),
      );
      paquet.forEach((f, n) => {
        const v = resultats[n];
        if (v) vecteurs[f.id] = { e: f.empreinte ?? '', v: encoderVecteur(v) };
      });
      nouveaux += paquet.length;
    } catch (err) {
      if (err instanceof QuotaEpuise) {
        arret = err.message;
        opts.journal?.(`  vecteurs : ${err.message}, la suite au prochain lancement.`);
        break;
      }
      throw err;
    }
  }
  return {
    fichier: { format: VECTEURS_FORMAT, lot: opts.lot, modele: vectoriseur.modele, dimension: vectoriseur.dimension, vecteurs },
    nouveaux,
    ...(arret ? { arret } : {}),
  };
}
