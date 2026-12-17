import { useEffect, useId, useState } from 'react';
import type { Profil } from '../lib/data/schemas';
import { MATERIEL_LABELS } from '../lib/base/labels';
import { POSTE_LABELS, POSTES, type Materiel, type Poste } from '../lib/data/vocab';
import { materielDe } from '../lib/programme/composer';
import { chargerProfil, enregistrerProfil, useProfil } from '../lib/store/profil';
import { cx, Field, inputClass, Segmented } from './ui';

const MATERIEL_CHEZ_SOI: Materiel[] = ['ballon', 'tapis', 'elastique', 'halteres', 'kettlebell', 'medecine-ball', 'box', 'banc', 'echelle', 'plots', 'barre'];

/**
 * Ton profil de joueur : le Coach, la Synthèse et le Programme s'en servent pour adapter leurs
 * réponses (niveau, matériel, postes). Chaque changement est gardé tout de suite.
 */
export function ProfilCard() {
  const profil = useProfil();
  const ids = { presentation: useId(), depuis: useId(), seances: useId() };
  const [presentation, setPresentation] = useState(profil.presentation);
  const [depuis, setDepuis] = useState(profil.depuis ?? '');

  useEffect(() => {
    void chargerProfil();
  }, []);
  // Le profil arrive après le premier rendu (lecture de la base) : on recopie tant que rien n'est tapé.
  useEffect(() => setPresentation(profil.presentation), [profil.presentation]);
  useEffect(() => setDepuis(profil.depuis ?? ''), [profil.depuis]);

  const garder = (patch: Partial<Profil>) => void enregistrerProfil(patch);
  const basculerPoste = (p: Poste) =>
    garder({ postes: profil.postes.includes(p) ? profil.postes.filter((x) => x !== p) : [...profil.postes, p] });
  const materiel = materielDe(profil);
  const basculerMateriel = (m: Materiel) => garder({ materiel: materiel.includes(m) ? materiel.filter((x) => x !== m) : [...materiel, m] });

  return (
    <div className="flex flex-col gap-4" data-testid="profil">
      <Field
        label="Présente-toi"
        htmlFor={ids.presentation}
        hint="Quelques phrases : ce que tu aimes, ce que tu veux travailler, une douleur à ménager… Le Coach les lit avant chaque réponse."
      >
        <textarea
          id={ids.presentation}
          value={presentation}
          rows={3}
          onChange={(e) => setPresentation(e.target.value)}
          onBlur={() => presentation !== profil.presentation && garder({ presentation })}
          placeholder="Je joue en loisir le mardi soir, je veux surtout progresser en réception."
          className={cx(inputClass, 'h-auto py-3 leading-relaxed')}
        />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-soft">Niveau</span>
        <Segmented
          label="Niveau"
          value={profil.niveau}
          options={[
            { value: 'debutant', label: 'Débutant' },
            { value: 'intermediaire', label: 'Intermédiaire' },
            { value: 'avance', label: 'Avancé' },
          ]}
          onChange={(niveau) => garder({ niveau })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-soft">Pratique</span>
        <Segmented
          label="Pratique"
          value={profil.pratique}
          options={[
            { value: 'indoor', label: 'En salle' },
            { value: 'beach', label: 'Beach' },
            { value: 'les-deux', label: 'Les deux' },
          ]}
          onChange={(pratique) => garder({ pratique })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-soft">Postes</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Postes">
          {POSTES.map((p) => {
            const actif = profil.postes.includes(p);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={actif}
                onClick={() => basculerPoste(p)}
                className={cx(
                  'min-h-11 rounded-full border px-3.5 text-sm',
                  actif ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line bg-surface text-muted',
                )}
              >
                {POSTE_LABELS[p]}
              </button>
            );
          })}
        </div>
        <span className="text-xs leading-snug text-faint">Aucun choisi : pas de poste fixe, le Coach t’explique tous les postes.</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-soft">Ton matériel chez toi</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Ton matériel chez toi">
          {MATERIEL_CHEZ_SOI.map((m) => {
            const actif = materiel.includes(m);
            return (
              <button
                key={m}
                type="button"
                aria-pressed={actif}
                onClick={() => basculerMateriel(m)}
                className={cx(
                  'min-h-11 rounded-full border px-3.5 text-sm',
                  actif ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line bg-surface text-muted',
                )}
              >
                {MATERIEL_LABELS[m]}
              </button>
            );
          })}
        </div>
        <span className="text-xs leading-snug text-faint">Le Programme ne te propose à la maison que ce que tu peux faire avec. En salle, ballon, filet et plots sont comptés d’office.</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tu joues depuis" htmlFor={ids.depuis}>
          <input
            id={ids.depuis}
            value={depuis}
            onChange={(e) => setDepuis(e.target.value)}
            onBlur={() => depuis.trim() !== (profil.depuis ?? '') && garder(depuis.trim() ? { depuis: depuis.trim() } : { depuis: undefined })}
            placeholder="l’an dernier"
            className={inputClass}
          />
        </Field>
        <Field label="Séances par semaine" htmlFor={ids.seances}>
          <select
            id={ids.seances}
            value={profil.seancesParSemaine ?? ''}
            onChange={(e) => garder({ seancesParSemaine: e.target.value === '' ? undefined : Number(e.target.value) })}
            className={inputClass}
          >
            <option value="">Je ne sais pas</option>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </div>
  );
}
