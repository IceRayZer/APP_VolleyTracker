import { useEffect, useMemo, useState } from 'react';
import { useBase, type EtatBase } from '../../lib/base/load';
import type { Chantier, Fiche, Note, Programme, Seance } from '../../lib/data/schemas';
import type { Situation } from '../../lib/programme/composer';
import { chantiers, notes, programmes, seances } from '../../lib/store/entities';
import { usePreferences, type Preferences } from '../../lib/store/ficheUser';
import { useLiveQuery } from '../../lib/store/live';
import { chargerProfil, useProfil } from '../../lib/store/profil';
import { calculerSynthese, type SyntheseCalculee } from '../../lib/synthese/calcul';

/** Tout ce dont le Programme a besoin, lu en direct : il se met à jour dès qu'une séance est faite. */
export interface DonneesProgramme {
  base: EtatBase;
  fiches: Fiche[];
  /** Fiches de la base et copies gardées des favoris, par identifiant. */
  parId: Map<string, Fiche>;
  notes: Note[];
  seances: Seance[];
  chantiers: Chantier[];
  programmes: Programme[];
  prefs: Preferences;
  synthese: SyntheseCalculee;
  situation: Situation;
  maintenant: number;
}

export function useProgramme(): DonneesProgramme | null {
  const base = useBase();
  const mesNotes = useLiveQuery(() => notes.all(), []);
  const mesSeances = useLiveQuery(() => seances.all(), []);
  const mesChantiers = useLiveQuery(() => chantiers.all(), []);
  const mesProgrammes = useLiveQuery(() => programmes.all(), []);
  const prefs = usePreferences();
  const profil = useProfil();
  const [maintenant] = useState(() => Date.now());

  useEffect(() => {
    void chargerProfil();
  }, []);

  const fiches = useMemo(() => (base.status === 'pret' ? base.base.fiches : []), [base]);
  const synthese = useMemo(
    () => (mesNotes && mesSeances ? calculerSynthese(mesNotes, mesSeances, maintenant) : null),
    [mesNotes, mesSeances, maintenant],
  );

  return useMemo(() => {
    if (!mesNotes || !mesSeances || !mesChantiers || !mesProgrammes || !prefs || !synthese) return null;
    const parId = new Map<string, Fiche>();
    for (const u of prefs.listeFavoris) if (u.copie) parId.set(u.ficheId, u.copie as Fiche);
    for (const f of fiches) {
      parId.set(f.id, f);
      for (const a of f.alias) parId.set(a, f);
    }
    return {
      base,
      fiches,
      parId,
      notes: mesNotes,
      seances: mesSeances,
      chantiers: mesChantiers,
      programmes: mesProgrammes,
      prefs,
      synthese,
      situation: { fiches, profil, chantiers: mesChantiers, prefs, seances: mesSeances, sante: synthese.sante },
      maintenant,
    };
  }, [base, fiches, mesNotes, mesSeances, mesChantiers, mesProgrammes, prefs, synthese, profil, maintenant]);
}
