import { useEffect, useMemo, useState } from 'react';
import { lastBackup } from '../lib/backup/backup';
import { isoDay } from '../lib/data/dates';
import { ecarterRappel, lireRappelsVus, rappelsDuJour } from '../lib/rappels/rappels';
import { chantiers, notes, programmes, seances } from '../lib/store/entities';
import { useLiveQuery } from '../lib/store/live';
import { chargerProfil, useProfil } from '../lib/store/profil';
import { useSynchro } from '../lib/sync/synchro';
import { InfoIcon } from './icons';

/** Les rappels du jour, en haut de l'écran d'accueil. */
export function Rappels() {
  const mesNotes = useLiveQuery(() => notes.all(), []);
  const mesSeances = useLiveQuery(() => seances.all(), []);
  const mesChantiers = useLiveQuery(() => chantiers.all(), []);
  const mesProgrammes = useLiveQuery(() => programmes.all(), []);
  const profil = useProfil();
  const { etat } = useSynchro();
  const [sauvegarde, setSauvegarde] = useState<number | null | undefined>(undefined);
  const [vus, setVus] = useState<Record<string, string> | undefined>(undefined);
  const [today] = useState(() => isoDay());

  useEffect(() => {
    void chargerProfil();
    void lastBackup().then((l) => setSauvegarde(l?.at ?? null));
    void lireRappelsVus().then(setVus);
  }, []);

  const rappels = useMemo(() => {
    if (!mesNotes || !mesSeances || !mesChantiers || !mesProgrammes || sauvegarde === undefined || !vus) return [];
    return rappelsDuJour({
      today,
      now: Date.now(),
      notes: mesNotes,
      seances: mesSeances,
      chantiers: mesChantiers,
      programmes: mesProgrammes,
      profil,
      derniereSauvegarde: sauvegarde,
      derniereSynchro: etat.derniere?.at ?? null,
      vus,
    });
  }, [mesNotes, mesSeances, mesChantiers, mesProgrammes, profil, sauvegarde, vus, etat.derniere, today]);

  if (rappels.length === 0) return null;
  return (
    <section aria-label="Rappels du jour" className="flex flex-col gap-2" data-testid="rappels">
      {rappels.map((r) => (
        <div key={r.id} className="flex items-start gap-3 rounded-xl bg-info-soft px-3.5 pt-2.5 text-info-text" data-testid="rappel">
          <InfoIcon size={18} className="mt-0.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm leading-snug">{r.texte}</span>
            <div className="flex items-center gap-5">
              <a href={r.action.href} className="flex min-h-11 items-center text-sm font-semibold underline underline-offset-2">
                {r.action.label}
              </a>
              <button
                type="button"
                className="min-h-11 text-sm text-info-text/80"
                onClick={() => {
                  setVus((v) => ({ ...(v ?? {}), [r.id]: today }));
                  void ecarterRappel(r.id, today);
                }}
              >
                Plus tard
              </button>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
