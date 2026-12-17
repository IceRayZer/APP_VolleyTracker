import { z } from 'zod';
import { ficheSchema, type Fiche } from '../data/schemas';

/**
 * Pack de fiches de la base de connaissances : un fichier JSON fabriqué par GitHub Actions
 * (scripts/base/generer.ts), rangé dans public/base/ et embarqué dans l'app (donc lisible hors ligne).
 * Le même schéma sert au script qui l'écrit et à l'app qui le lit.
 */

export const PACK_FORMAT = 1;

/** Ce que le contrôle automatique a relevé sur une fiche, pour guider ta relecture. */
export const revueSchema = z.object({
  /** Alertes du contrôle automatique (vocabulaire, longueurs, cohérence des tags…). */
  avertissements: z.array(z.string()).default([]),
  /** Ce que l'IA dit avoir ajouté en dehors des sources. */
  ajouts: z.array(z.string()).default([]),
  /** Ce qui lui a semblé faux ou douteux dans la source. */
  doutes: z.array(z.string()).default([]),
  /** Éléments d'autres bases fusionnés dans cette fiche (dédoublonnage). */
  fusion: z.array(z.string()).default([]),
  /** Modèle d'IA et version des consignes qui ont produit la fiche. */
  modele: z.string().optional(),
  consignes: z.number().int().optional(),
});
export type Revue = z.infer<typeof revueSchema>;

export const packSchema = z.object({
  format: z.literal(PACK_FORMAT),
  /** « validation », puis un pack par domaine à l'étape 6. */
  lot: z.string().min(1),
  /** Version des consignes de génération (scripts/base/consignes.ts). */
  consignes: z.number().int().nonnegative(),
  modele: z.string(),
  genereLe: z.iso.datetime(),
  /** Validées une par une à la lecture : une fiche abîmée est écartée sans bloquer les autres. */
  fiches: z.array(z.unknown()),
  revue: z.record(z.string(), revueSchema).default({}),
});
export type Pack = z.infer<typeof packSchema>;

export interface PackLu {
  lot: string;
  consignes: number;
  modele: string;
  genereLe: string;
  fiches: Fiche[];
  revue: Record<string, Revue>;
  /** Fiches présentes dans le fichier mais refusées par le schéma. */
  ecartees: number;
}

/** Lit un pack sans jamais planter sur une fiche abîmée. Lève une erreur si le pack lui-même est illisible. */
export function lirePack(data: unknown): PackLu {
  const pack = packSchema.parse(data);
  const fiches: Fiche[] = [];
  let ecartees = 0;
  for (const raw of pack.fiches) {
    const parsed = ficheSchema.safeParse(raw);
    if (parsed.success) fiches.push(parsed.data);
    else ecartees += 1;
  }
  return {
    lot: pack.lot,
    consignes: pack.consignes,
    modele: pack.modele,
    genereLe: pack.genereLe,
    fiches,
    revue: pack.revue,
    ecartees,
  };
}
