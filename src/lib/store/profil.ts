import { profilSchema, type Profil } from '../data/schemas';
import { POSTE_LABELS } from '../data/vocab';
import { db } from './db';
import { observable, useObservable } from './observable';

/**
 * Ton profil de joueur (niveau, pratique, postes, présentation libre). Le Coach, la Synthèse et le
 * Programme s'en servent pour adapter leurs réponses. Rangé sur l'appareil et dans la sauvegarde.
 */

export const PROFIL_KEY = 'profil';
export const PROFIL_VIDE: Profil = profilSchema.parse({});

export const profilStore = observable<Profil>(PROFIL_VIDE);
let charge: Promise<void> | undefined;

export function chargerProfil(): Promise<void> {
  charge ??= db.kv.get(PROFIL_KEY).then((rec) => {
    const parsed = profilSchema.safeParse(rec?.value ?? {});
    profilStore.set(parsed.success ? parsed.data : PROFIL_VIDE);
  });
  return charge;
}

/** Après une restauration de sauvegarde. */
export function rechargerProfil(): Promise<void> {
  charge = undefined;
  return chargerProfil();
}

export async function enregistrerProfil(patch: Partial<Profil>): Promise<Profil> {
  await chargerProfil();
  const profil = profilSchema.parse({ ...profilStore.get(), ...patch });
  await db.kv.put({ key: PROFIL_KEY, value: profil, updatedAt: Date.now() });
  profilStore.set(profil);
  return profil;
}

export function useProfil(): Profil {
  return useObservable(profilStore);
}

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** Le profil en une phrase, pour les consignes de l'IA. */
export function profilEnClair(p: Profil): string {
  const niveau = { debutant: 'débutant', intermediaire: 'intermédiaire', avance: 'avancé' }[p.niveau];
  const pratique = { indoor: 'en salle', beach: 'en beach', 'les-deux': 'en salle et en beach' }[p.pratique];
  return [
    `Joueur loisir ${pratique}, niveau ${niveau}`,
    p.depuis ? `joue depuis ${p.depuis}` : '',
    p.postes.length ? `postes : ${p.postes.map((x) => POSTE_LABELS[x].toLowerCase()).join(', ')}` : 'sans poste fixe (veut connaître tous les postes)',
    p.seancesParSemaine ? `${p.seancesParSemaine} séance(s) par semaine` : '',
    p.joursVolley?.length ? `joue au volley le ${[...p.joursVolley].sort((a, b) => a - b).map((j) => JOURS[j]).join(', le ')}` : '',
    p.seancesPerso !== undefined ? `veut ${p.seancesPerso} séance(s) perso par semaine en plus` : '',
  ]
    .filter(Boolean)
    .join(', ')
    .concat(p.presentation.trim() ? `. Il se présente ainsi : « ${p.presentation.trim()} »` : '.');
}
