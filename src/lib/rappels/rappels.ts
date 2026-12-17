import { z } from 'zod';
import { addDays, dayNumber, weekStart } from '../data/dates';
import type { Chantier, Note, Profil, Programme, Seance } from '../data/schemas';
import { etatChantier } from '../programme/chantiers';
import { estJourDeVolley } from '../programme/composer';
import { db } from '../store/db';

/**
 * Rappels à l'ouverture de l'app (sans notification : il faudrait un serveur). Au plus deux à la
 * fois, du plus utile au moins utile ; « Plus tard » cache un rappel jusqu'au lendemain.
 *
 * 1. La séance prévue aujourd'hui par ta semaine.
 * 2. Le bilan d'hier, si c'était un jour de volley et que rien n'est noté depuis.
 * 3. Le point d'étape d'un chantier (« Tu notes encore des soucis en … ? »).
 * 4. Ta semaine à préparer, le dimanche et le lundi.
 * 5. Ta sauvegarde, si la dernière (fichier ou synchronisation) date de plus de 7 jours.
 */

export const JOURS_SANS_SAUVEGARDE = 7;
export const MAX_RAPPELS = 2;
export const RAPPELS_VUS_KEY = 'rappels-vus';

export interface Rappel {
  id: string;
  texte: string;
  action: { label: string; href: string };
}

export interface EntreeRappels {
  today: string;
  now: number;
  notes: readonly Note[];
  seances: readonly Seance[];
  chantiers: readonly Chantier[];
  programmes: readonly Programme[];
  profil: Profil;
  derniereSauvegarde: number | null;
  derniereSynchro: number | null;
  /** Rappels écartés : identifiant → jour. */
  vus: Record<string, string>;
}

export function rappelsDuJour(e: EntreeRappels): Rappel[] {
  const out: Rappel[] = [];
  const vivantes = <T extends { deletedAt?: number | undefined }>(xs: readonly T[]) => xs.filter((x) => x.deletedAt === undefined);

  for (const s of vivantes(e.seances)) {
    if (s.date === e.today && s.statut === 'prevue' && s.origine === 'programme') {
      out.push({ id: `seance-${s.id}`, texte: `Au programme aujourd’hui : ${s.titre}.`, action: { label: 'Lancer', href: `#/seance/${s.id}` } });
    }
  }

  const hier = addDays(e.today, -1);
  const noteDepuis = vivantes(e.notes).some((n) => n.day >= hier);
  if (estJourDeVolley(hier, e.profil) && !noteDepuis) {
    out.push({ id: `bilan-${hier}`, texte: 'Tu as joué hier : 2 minutes pour noter comment ça s’est passé ?', action: { label: 'Faire le bilan', href: '#/journal/nouvelle/bilan' } });
  }

  for (const c of vivantes(e.chantiers)) {
    if (c.statut === 'actif' && etatChantier(c, e.notes, e.seances, e.today).aVerifier) {
      out.push({
        id: `chantier-${c.id}`,
        texte: `Point d’étape : tu notes encore des soucis en ${c.titre.toLowerCase()} ?`,
        action: { label: 'Répondre', href: '#/programme/chantiers' },
      });
    }
  }

  const jour = (new Date(dayNumber(e.today) * 86_400_000).getUTCDay() + 6) % 7;
  const lundi = jour === 6 ? addDays(weekStart(e.today), 7) : weekStart(e.today);
  const engage = vivantes(e.chantiers).length > 0 || vivantes(e.seances).some((s) => s.statut === 'faite');
  if ((jour === 6 || jour === 0) && engage && !vivantes(e.programmes).some((p) => p.semaine === lundi)) {
    out.push({
      id: `semaine-${lundi}`,
      texte: jour === 6 ? 'Prépare ta semaine prochaine en un toucher.' : 'Ta semaine n’est pas encore préparée.',
      action: { label: 'Préparer', href: '#/programme/semaine' },
    });
  }

  // Sans aucune sauvegarde, on compte depuis le premier élément du suivi : pas de rappel le premier jour.
  const suivi = [...vivantes(e.notes), ...vivantes(e.chantiers), ...vivantes(e.seances)];
  const derniere = Math.max(e.derniereSauvegarde ?? 0, e.derniereSynchro ?? 0);
  const depuis = derniere || (suivi.length > 0 ? Math.min(...suivi.map((x) => x.createdAt)) : 0);
  const jours = depuis ? Math.floor((e.now - depuis) / 86_400_000) : 0;
  if (suivi.length > 0 && jours >= JOURS_SANS_SAUVEGARDE) {
    out.push({
      id: 'sauvegarde',
      texte: derniere ? `Ta dernière sauvegarde date de ${jours} jours.` : 'Ton suivi n’est encore sauvegardé nulle part : un fichier chiffré suffit.',
      action: { label: 'Sauvegarder', href: '#/reglages/donnees' },
    });
  }

  return out.filter((r) => e.vus[r.id] !== e.today).slice(0, MAX_RAPPELS);
}

const vusSchema = z.record(z.string(), z.string()).catch({});

export async function lireRappelsVus(): Promise<Record<string, string>> {
  return vusSchema.parse((await db.kv.get(RAPPELS_VUS_KEY))?.value ?? {});
}

/** « Plus tard » : caché jusqu'au lendemain. On ne garde que les 30 derniers. */
export async function ecarterRappel(id: string, today: string): Promise<void> {
  const vus = await lireRappelsVus();
  const tous = Object.entries({ ...vus, [id]: today })
    .sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, 30);
  await db.kv.put({ key: RAPPELS_VUS_KEY, value: Object.fromEntries(tous), updatedAt: Date.now() });
}
