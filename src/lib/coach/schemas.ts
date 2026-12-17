import { z } from 'zod';

/** Les échanges avec le Coach, gardés sur l'appareil (clé kv « coach ») et dans la sauvegarde. */

// --- Ce qui est gardé -------------------------------------------------------------------------

export const coachTourSchema = z.object({
  id: z.string(),
  at: z.number(),
  question: z.string(),
  reponse: z.string(),
  exercices: z.array(z.object({ ficheId: z.string(), titre: z.string(), pourquoi: z.string() })).default([]),
  seance: z
    .object({
      titre: z.string(),
      items: z.array(
        z.object({
          ficheId: z.string(),
          titre: z.string(),
          dureeMin: z.number().positive().optional(),
          series: z.number().int().positive().optional(),
          repetitions: z.string().optional(),
          duree: z.string().optional(),
        }),
      ),
    })
    .optional(),
  /** Séance enregistrée à partir de la proposition. */
  seanceId: z.string().optional(),
  relance: z.string().optional(),
  modele: z.string().optional(),
  /** Réponse sans IA (hors ligne, pas de clé, quota) : seulement les fiches trouvées. */
  sansIA: z.string().optional(),
});
export type CoachTour = z.infer<typeof coachTourSchema>;

/** Forme stricte, pour vérifier une sauvegarde avant de la restaurer. */
export const coachHistoriqueStrictSchema = z.object({ tours: z.array(coachTourSchema) });
/** À la lecture sur l'appareil : un historique abîmé repart de zéro plutôt que de bloquer le Coach. */
export const coachHistoriqueSchema = z.object({ tours: z.array(coachTourSchema).default([]) }).catch({ tours: [] });
export type CoachHistorique = z.infer<typeof coachHistoriqueSchema>;

export const COACH_KEY = 'coach';
