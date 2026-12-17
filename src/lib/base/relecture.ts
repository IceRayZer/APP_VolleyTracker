import { z } from 'zod';
import type { Fiche } from '../data/schemas';
import { db } from '../store/db';
import { observable, useObservable } from '../store/observable';
import { DOMAINE_LABELS } from './labels';
import type { PackLu } from './pack';

/**
 * Ta relecture du jeu de validation : pour chaque fiche, « juste » ou « à revoir » avec ce qui
 * ne va pas. Rangée sur l'appareil (et dans la sauvegarde), puis copiée en un texte à me renvoyer
 * pour ajuster les consignes de génération.
 */

export const PROBLEMES = ['faux', 'vocabulaire', 'tags', 'flou', 'trop-long', 'traduction', 'doublon', 'source', 'autre'] as const;
export type Probleme = (typeof PROBLEMES)[number];

export const PROBLEME_LABELS: Record<Probleme, string> = {
  faux: 'Faux ou risqué',
  vocabulaire: 'Vocabulaire volley',
  tags: 'Infos (niveau, lieu, matériel…)',
  flou: 'Pas clair',
  'trop-long': 'Trop long',
  traduction: 'Traduction maladroite',
  doublon: 'Doublon',
  source: 'Source ou citation',
  autre: 'Autre',
};

export const avisSchema = z.object({
  avis: z.enum(['juste', 'a-revoir']),
  problemes: z.array(z.enum(PROBLEMES).catch('autre')).default([]),
  commentaire: z.string().max(4000).optional(),
  /** Empreinte de la fiche relue : si elle est refaite, l'avis porte sur l'ancienne version. */
  empreinte: z.string().optional(),
  at: z.number(),
});
export type Avis = z.infer<typeof avisSchema>;

export const relectureSchema = z.record(z.string(), avisSchema).catch({});
export type Relecture = z.infer<typeof relectureSchema>;

export const RELECTURE_KEY = 'relecture-base';

export const relectureStore = observable<Relecture>({});
let chargee: Promise<void> | undefined;

export function chargerRelecture(): Promise<void> {
  chargee ??= db.kv.get(RELECTURE_KEY).then((rec) => {
    relectureStore.set(relectureSchema.parse(rec?.value ?? {}));
  });
  return chargee;
}

/** Après une restauration de sauvegarde, la relecture est relue depuis la base. */
export function rechargerRelecture(): Promise<void> {
  chargee = undefined;
  return chargerRelecture();
}

export async function donnerAvis(
  fiche: Pick<Fiche, 'id' | 'empreinte'>,
  avis: Pick<Avis, 'avis' | 'problemes' | 'commentaire'> | undefined,
): Promise<void> {
  await chargerRelecture();
  const next = { ...relectureStore.get() };
  if (avis) {
    next[fiche.id] = avisSchema.parse({
      ...avis,
      ...(fiche.empreinte ? { empreinte: fiche.empreinte } : {}),
      at: Date.now(),
    });
  } else {
    delete next[fiche.id];
  }
  relectureStore.set(next);
  await db.kv.put({ key: RELECTURE_KEY, value: next, updatedAt: Date.now() });
}

export function useRelecture(): Relecture {
  return useObservable(relectureStore);
}

/** L'avis qui porte sur la version actuelle de la fiche (un avis sur une ancienne version ne compte plus). */
export function avisActuel(relecture: Relecture, fiche: Pick<Fiche, 'id' | 'empreinte'>): Avis | undefined {
  const avis = relecture[fiche.id];
  if (!avis) return undefined;
  if (avis.empreinte && fiche.empreinte && avis.empreinte !== fiche.empreinte) return undefined;
  return avis;
}

export function progression(pack: PackLu, relecture: Relecture): { relues: number; justes: number; aRevoir: number; total: number } {
  let justes = 0;
  let aRevoir = 0;
  for (const f of pack.fiches) {
    const a = avisActuel(relecture, f);
    if (a?.avis === 'juste') justes += 1;
    if (a?.avis === 'a-revoir') aRevoir += 1;
  }
  return { relues: justes + aRevoir, justes, aRevoir, total: pack.fiches.length };
}

/** Le texte à copier et à me renvoyer : d'abord les fiches à revoir, avec le détail. */
export function rapportRelecture(pack: PackLu, relecture: Relecture): string {
  const p = progression(pack, relecture);
  const lignes = [
    `Relecture du lot « ${pack.lot} » (consignes v${pack.consignes}, modèle ${pack.modele})`,
    `Relues : ${p.relues} / ${p.total} · Justes : ${p.justes} · À revoir : ${p.aRevoir}`,
  ];
  const aRevoir = pack.fiches.filter((f) => avisActuel(relecture, f)?.avis === 'a-revoir');
  if (aRevoir.length) {
    lignes.push('', 'À revoir :');
    for (const f of aRevoir) {
      const a = avisActuel(relecture, f) as Avis;
      const problemes = a.problemes.map((x) => PROBLEME_LABELS[x]).join(', ');
      lignes.push(`- ${f.titre} [${DOMAINE_LABELS[f.domaine]}] (${f.id})${problemes ? ` : ${problemes}` : ''}`);
      if (a.commentaire?.trim()) lignes.push(`  « ${a.commentaire.trim().replace(/\s*\n\s*/g, ' / ')} »`);
    }
  }
  const justes = pack.fiches.filter((f) => avisActuel(relecture, f)?.avis === 'juste');
  if (justes.length) {
    lignes.push('', 'Justes :');
    for (const f of justes) {
      const a = avisActuel(relecture, f) as Avis;
      lignes.push(`- ${f.titre} (${f.id})${a.commentaire?.trim() ? ` : « ${a.commentaire.trim().replace(/\s*\n\s*/g, ' / ')} »` : ''}`);
    }
  }
  const restantes = pack.fiches.length - p.relues;
  if (restantes > 0) lignes.push('', `Pas encore relues : ${restantes}`);
  return lignes.join('\n');
}
