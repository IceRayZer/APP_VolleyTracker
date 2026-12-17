import { AlertIcon, InfoIcon } from '../../components/icons';
import { Banner } from '../../components/ui';
import type { Fiche } from '../../lib/data/schemas';
import type { SeanceComposee } from '../../lib/programme/composer';
import { dosageEnClair } from '../../lib/seance/deroule';
import { href } from '../../app/router';

/** Une séance composée, bloc par bloc, chaque exercice avec sa raison d'être là. */
export function ApercuSeance({ seance, parId }: { seance: Pick<SeanceComposee, 'blocs' | 'gardeFous' | 'remarques'>; parId: Map<string, Fiche> }) {
  return (
    <div className="flex flex-col gap-3" data-testid="apercu-seance">
      {seance.gardeFous.map((g) => (
        <Banner key={g} tone="warn" icon={<AlertIcon size={18} />}>
          <span data-testid="garde-fou">{g}</span>
        </Banner>
      ))}
      {seance.remarques.map((r) => (
        <Banner key={r} tone="info" icon={<InfoIcon size={18} />}>
          {r}
        </Banner>
      ))}
      {seance.blocs.map((b) => (
        <section key={b.titre} className="flex flex-col gap-2" aria-label={b.titre}>
          <h4 className="m-0 text-xs font-semibold tracking-[0.06em] text-muted uppercase">
            {b.titre} · {b.items.reduce((s, i) => s + (i.dureeMin ?? 0), 0)} min
          </h4>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {b.items.map((it) => {
              const f = parId.get(it.ficheId);
              return (
                <li key={it.ficheId} className="flex flex-col gap-0.5 rounded-xl border border-line bg-surface px-3.5 py-2.5" data-testid="exercice-propose">
                  <a href={href('bibliotheque', 'fiche', it.ficheId)} className="text-[15px] leading-snug font-semibold text-text no-underline hover:underline">
                    {f?.titre ?? it.titre}
                  </a>
                  <span className="text-sm text-muted">{dosageEnClair(it.dosage ?? f?.dosage, it.dureeMin ?? f?.dureeMin)}</span>
                  {it.raison ? (
                    <span className="text-sm leading-snug text-soft" data-testid="raison">
                      {it.raison}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
