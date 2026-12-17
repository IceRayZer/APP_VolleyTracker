import type { Chantier, Programme, Seance } from '../data/schemas';
import type { Sujet } from '../data/vocab';
import { itemsDe } from '../seance/deroule';
import { db } from '../store/db';
import { chantiers, programmes, seances } from '../store/entities';
import { nouveauChantier, nouvellesPriorites } from './chantiers';
import { seanceAEnregistrer, type SeanceComposee } from './composer';
import type { SemaineComposee } from './semaine';

/** Écritures du Programme : semaine, séance du jour, chantiers. Tout passe par le contrat de données. */

/** Une séance commencée ou faite reste dans ta semaine quand tu la refais. */
export function seanceEntamee(s: Seance): boolean {
  return s.statut !== 'prevue' || itemsDe(s).some((i) => i.fait);
}

export async function enregistrerSeanceDuJour(c: SeanceComposee): Promise<Seance> {
  return seances.create(seanceAEnregistrer(c));
}

/**
 * Enregistre la semaine : le programme et ses séances, d'un bloc. En remplaçant une semaine, ses
 * séances pas encore commencées sont retirées et celles commencées ou faites sont gardées.
 */
export async function enregistrerSemaine(c: SemaineComposee, opts: { remplacer?: Programme; gardees?: readonly Seance[] } = {}): Promise<Programme> {
  return db.transaction('rw', db.programmes, db.seances, async () => {
    const gardees = (opts.gardees ?? []).map((s) => s.id);
    if (opts.remplacer) {
      for (const id of opts.remplacer.seances) if (!gardees.includes(id)) await seances.remove(id);
      await programmes.remove(opts.remplacer.id);
    }
    const p = await programmes.create({ ...c.programme, seances: [] });
    const ids: string[] = [];
    for (const sc of c.seances) ids.push((await seances.create(seanceAEnregistrer(sc, p.id))).id);
    for (const id of gardees) await seances.update(id, { programmeId: p.id });
    return programmes.update(p.id, { seances: [...gardees, ...ids] });
  });
}

export async function creerChantier(
  sujet: Sujet,
  opts: { origine: Chantier['origine']; description?: string; preuves?: Array<{ noteId: string; segment?: number }> },
): Promise<Chantier> {
  return db.transaction('rw', db.chantiers, async () => {
    const tous = await chantiers.all();
    const existant = tous.find((c) => c.sujet === sujet && c.statut !== 'resolu');
    if (existant) return existant.statut === 'actif' ? existant : chantiers.update(existant.id, { statut: 'actif' });
    return chantiers.create(nouveauChantier(sujet, { ...opts, chantiers: tous }));
  });
}

export async function passerEnPremier(id: string): Promise<void> {
  await db.transaction('rw', db.chantiers, async () => {
    const ordre = nouvellesPriorites(await chantiers.all(), id);
    for (const [cid, priorite] of ordre) await chantiers.update(cid, { priorite });
  });
}

/** « Oui, encore » : la question reviendra dans 7 jours. */
export function encoreDesSoucis(id: string): Promise<Chantier> {
  return chantiers.update(id, { verifieLe: Date.now() });
}

/** « Non, c'est réglé » : le chantier est résolu. */
export function marquerResolu(id: string): Promise<Chantier> {
  return chantiers.update(id, { statut: 'resolu', resoluLe: Date.now() });
}

export function mettreEnPause(id: string, pause: boolean): Promise<Chantier> {
  return chantiers.update(id, { statut: pause ? 'en-pause' : 'actif' });
}

export function rouvrir(id: string): Promise<Chantier> {
  return chantiers.update(id, (c) => {
    const { resoluLe: _r, ...reste } = c;
    return { ...reste, statut: 'actif', verifieLe: Date.now() };
  });
}

/** Note de difficulté de fin de séance (1 très facile … 5 très dur), posée sur chaque exercice fait. */
export function noterSeance(id: string, ressenti: number): Promise<Seance> {
  return seances.update(id, (s) => ({
    ...s,
    blocs: s.blocs.map((b) => ({ ...b, items: b.items.map((it) => (it.fait ? { ...it, ressenti } : it)) })),
  }));
}
