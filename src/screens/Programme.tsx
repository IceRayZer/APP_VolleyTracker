import { href, useSubPath } from '../app/router';
import { Screen } from '../components/Shell';
import { Segmented } from '../components/ui';
import { Aujourdhui } from './programme/Aujourdhui';
import { MaSemaine } from './programme/MaSemaine';
import { MesChantiers } from './programme/MesChantiers';
import { MesFavoris } from './programme/MesFavoris';
import { useProgramme } from './programme/useProgramme';

/**
 * Le Programme : la séance du jour, ta semaine, tes chantiers et tes favoris.
 * #/programme (aujourd'hui), #/programme/semaine, #/programme/chantiers, #/programme/favoris.
 * Tout est composé sur l'appareil, sans IA : ça marche hors ligne et sans clé.
 */

type Vue = 'aujourdhui' | 'semaine' | 'chantiers' | 'favoris';
const VUES: Array<{ value: Vue; label: string }> = [
  { value: 'aujourdhui', label: 'Aujourd’hui' },
  { value: 'semaine', label: 'Semaine' },
  { value: 'chantiers', label: 'Chantiers' },
  { value: 'favoris', label: 'Favoris' },
];

export default function Programme() {
  const sub = useSubPath();
  const vue: Vue = VUES.some((v) => v.value === sub[0]) ? (sub[0] as Vue) : 'aujourdhui';
  const d = useProgramme();
  return (
    <Screen title="Programme" route="programme">
      <Segmented
        label="Partie du Programme"
        value={vue}
        options={VUES}
        onChange={(v) => {
          window.location.hash = v === 'aujourdhui' ? href('programme') : href('programme', v);
        }}
      />
      {d === null ? null : vue === 'semaine' ? (
        <MaSemaine d={d} />
      ) : vue === 'chantiers' ? (
        <MesChantiers d={d} />
      ) : vue === 'favoris' ? (
        <MesFavoris d={d} />
      ) : (
        <Aujourdhui d={d} />
      )}
    </Screen>
  );
}
