import { ai } from '../ai';
import type { BaseLue } from '../base/load';
import { log } from '../log/techlog';
import { onlineStore } from '../platform/online';
import { chargerProfil, profilStore } from '../store/profil';
import { ajouterTour, candidatsPourQuestion, chargerCoach, coachIASchema, coachStore, construireRequeteCoach, tourDepuisIA, tourSansIA, type CoachTour } from './coach';

/**
 * Répond à une question sans rien ranger. Ne lève jamais d'erreur : sans IA (hors ligne, pas de
 * clé, quota), il rend les fiches trouvées et la raison.
 */
export async function repondre(question: string, base: BaseLue | null, opts: { historique: CoachTour[]; signal?: AbortSignal }): Promise<CoachTour> {
  await chargerProfil();
  const at = Date.now();
  const id = `c_${at.toString(36)}`;
  const enLigne = onlineStore.get();
  const signal = opts.signal ? { signal: opts.signal } : {};
  const { fiches: candidats } = await candidatsPourQuestion({
    fiches: base?.fiches ?? [],
    question,
    lotsVecteurs: enLigne ? (base?.vecteurs ?? []) : [],
    ...signal,
  });
  if (!enLigne) return tourSansIA({ id, at, question, candidats, raison: 'Tu es hors ligne : je ne peux pas te répondre en détail.' });
  const requete = construireRequeteCoach({ question, candidats, profil: profilStore.get(), historique: opts.historique, ...signal });
  const res = await ai.generateStructured(requete, coachIASchema);
  if (res.ok) return tourDepuisIA({ id, at, question, ia: res.data, candidats, modele: res.meta.model });
  void log('warn', 'coach', `Réponse du Coach impossible : ${res.error.kind}`, res.error.message);
  return tourSansIA({ id, at, question, candidats, raison: res.error.friendly });
}

/** Pose une question au Coach dans la conversation, avec les derniers échanges comme contexte, et range l'échange. */
export async function demanderAuCoach(question: string, base: BaseLue | null, signal?: AbortSignal): Promise<CoachTour> {
  await chargerCoach();
  const tour = await repondre(question, base, { historique: coachStore.get().tours, ...(signal ? { signal } : {}) });
  await ajouterTour(tour);
  return tour;
}
