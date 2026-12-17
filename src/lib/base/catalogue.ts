import { z } from 'zod';

/**
 * Sommaire de la base de connaissances (public/base/index.json) et vecteurs de sens
 * (public/base/<lot>.vec.json), fabriqués par GitHub Actions avec les packs de fiches.
 * Le même schéma sert au script qui les écrit et à l'app qui les lit.
 */

export const CATALOGUE_FORMAT = 1;

export const catalogueSchema = z.object({
  format: z.literal(CATALOGUE_FORMAT),
  genereLe: z.iso.datetime(),
  packs: z.array(
    z.object({
      lot: z.string().min(1),
      fiches: z.number().int().nonnegative(),
      consignes: z.number().int().nonnegative(),
      genereLe: z.iso.datetime(),
      /** Vrai si le fichier <lot>.vec.json existe (recherche par le sens). */
      vecteurs: z.boolean().default(false),
    }),
  ),
});
export type Catalogue = z.infer<typeof catalogueSchema>;

/** Le jeu de validation reste à part : c'est l'échantillon à relire, pas un domaine. */
export const LOT_VALIDATION = 'validation';

export const VECTEURS_FORMAT = 1;

export const vecteursSchema = z.object({
  format: z.literal(VECTEURS_FORMAT),
  lot: z.string().min(1),
  /** Modèle d'embedding : la question doit être vectorisée avec le même. */
  modele: z.string().min(1),
  dimension: z.number().int().positive(),
  /** Identifiant de fiche → empreinte de la fiche (pour ne rien refaire) et vecteur int8 en base64. */
  vecteurs: z.record(z.string(), z.object({ e: z.string(), v: z.string() })),
});
export type Vecteurs = z.infer<typeof vecteursSchema>;
