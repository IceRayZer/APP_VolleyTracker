import { useState } from 'react';
import { href } from '../../app/router';
import { ChevronIcon } from '../../components/icons';
import { Screen } from '../../components/Shell';
import { Card, Segmented } from '../../components/ui';
import { LegendePlacement, PlacementSchema } from '../../components/visuels/Placement';
import {
  FORMAT_LABELS,
  FORMAT_NOTES,
  FORMATS,
  MOMENT_LABELS,
  MOMENTS,
  placement,
  placementsDu,
  quiVaOu,
  type Format,
} from '../../lib/visuels/placements';
import { ToggleChip } from '../journal/parts';

/**
 * La galerie des placements (#/bibliotheque/placements[/<format>]) : pour chaque nombre de joueurs,
 * qui se place où en réception, en défense et en attaque. Une situation s'ouvre en grand
 * (#/bibliotheque/placements/<id>) avec ses variantes, ses explications et le placement en mots.
 */

export function GaleriePlacements({ format }: { format: Format }) {
  const liste = placementsDu(format);
  return (
    <Screen title="Placements" route="bibliotheque" back onBack={() => window.location.assign(href('bibliotheque'))} showAI={false}>
      <div className="vt-noscroll -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Nombre de joueurs">
        {FORMATS.map((f) => (
          <ToggleChip key={f} pressed={f === format} onClick={() => window.location.replace(href('bibliotheque', 'placements', f))}>
            {FORMAT_LABELS[f]}
          </ToggleChip>
        ))}
      </div>
      <p className="m-0 text-[15px] leading-relaxed text-soft">{FORMAT_NOTES[format]}</p>
      {MOMENTS.map((m) => {
        const situations = liste.filter((pl) => pl.moment === m);
        if (situations.length === 0) return null;
        return (
          <section key={m} className="flex flex-col gap-2">
            <h2 className="m-0 text-[17px] font-semibold">{MOMENT_LABELS[m]}</h2>
            <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
              {situations.map((pl) => (
                <li key={pl.id}>
                  <a
                    href={href('bibliotheque', 'placements', pl.id)}
                    className="flex h-full flex-col gap-1.5 rounded-2xl border border-line bg-surface p-2.5 text-text no-underline hover:bg-surface-2/60"
                  >
                    <PlacementSchema placement={pl} variante={pl.variantes[0]!} mini />
                    <span className="text-[15px] leading-snug font-semibold">{pl.titre}</span>
                    <span className="text-[13px] leading-snug text-muted">
                      {pl.variantes.length > 1 ? pl.variantes.map((v) => v.label).join(' ou ') : pl.resume}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Screen>
  );
}

export function PlacementEcran({ id }: { id: string }) {
  const pl = placement(id);
  const [choix, setChoix] = useState(pl?.variantes[0]?.id ?? '');
  if (!pl) return <GaleriePlacements format="6" />;
  const variante = pl.variantes.find((v) => v.id === choix) ?? pl.variantes[0]!;
  return (
    <Screen
      title={pl.titre}
      subtitle={`${FORMAT_LABELS[pl.format]} · ${MOMENT_LABELS[pl.moment]}`}
      route="bibliotheque"
      back
      onBack={() => window.location.assign(href('bibliotheque', 'placements', pl.format))}
      showAI={false}
    >
      <p className="m-0 text-[15px] leading-relaxed text-soft">{pl.resume}</p>
      {pl.variantes.length > 1 ? (
        <Segmented label="Variante" value={variante.id} options={pl.variantes.map((v) => ({ value: v.id, label: v.label }))} onChange={setChoix} />
      ) : null}
      <PlacementSchema placement={pl} variante={variante} />
      <LegendePlacement variante={variante} />
      <Card>
        <h2 className="m-0 text-[17px] font-semibold">À retenir</h2>
        <ul className="m-0 flex flex-col gap-2 pl-5">
          {variante.points.map((t, i) => (
            <li key={i} className="text-[15px] leading-relaxed text-soft">
              {t}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="m-0 text-[17px] font-semibold">Qui va où</h2>
        <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="qui-va-ou">
          {quiVaOu(variante).map((t, i) => (
            <li key={i} className="text-[15px] leading-relaxed text-soft">
              {t}
            </li>
          ))}
        </ul>
      </Card>
      <a href={href('bibliotheque', 'placements', pl.format)} className="flex items-center gap-1 self-start text-[15px] text-accent-text underline">
        Toutes les situations en {FORMAT_LABELS[pl.format]}
        <ChevronIcon size={16} />
      </a>
    </Screen>
  );
}
