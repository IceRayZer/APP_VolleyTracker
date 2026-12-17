import { href } from '../../app/router';
import { CrossIcon } from '../../components/icons';
import { Button } from '../../components/ui';
import type { Fiche } from '../../lib/data/schemas';
import { log } from '../../lib/log/techlog';
import { basculerEcartee, basculerFavori } from '../../lib/store/ficheUser';
import { FicheCard } from '../bibliotheque/parts';
import type { DonneesProgramme } from './useProgramme';

/** Mes favoris : les exercices ajoutés depuis la Bibliothèque ou le Coach. Ils passent devant dans tes séances. */

async function agir(f: () => Promise<unknown>): Promise<void> {
  try {
    await f();
  } catch (err) {
    void log('error', 'programme', 'Préférence de fiche non enregistrée', err);
  }
}

export function MesFavoris({ d }: { d: DonneesProgramme }) {
  const favoris = d.prefs.listeFavoris.map((u) => d.parId.get(u.ficheId)).filter((f): f is Fiche => f !== undefined);
  const ecartees = [...d.prefs.ecartees].map((id) => d.parId.get(id)).filter((f): f is Fiche => f !== undefined);
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-labelledby="mes-favoris">
        <h2 id="mes-favoris" className="m-0 font-display text-xl font-semibold">
          Mes favoris
        </h2>
        {favoris.length ? (
          <>
            <p className="m-0 text-sm leading-relaxed text-muted">Ils passent devant les autres quand le Programme compose une séance.</p>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {favoris.map((f) => (
                <li key={f.id} className="flex items-center gap-2" data-testid="favori">
                  <div className="min-w-0 flex-1">
                    <FicheCard fiche={f} avis={undefined} relecture={false} />
                  </div>
                  <Button variant="ghost" aria-label={`Retirer ${f.titre} de mon programme`} className="h-12 w-12 shrink-0 px-0" onClick={() => void agir(() => basculerFavori(f, false))}>
                    <CrossIcon size={18} />
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="m-0 text-[15px] leading-relaxed text-muted">
            Aucun favori pour l’instant. Touche « Ajouter à mon programme » sur une fiche de la{' '}
            <a href={href('bibliotheque')} className="font-semibold text-accent-ink underline underline-offset-2">
              Bibliothèque
            </a>{' '}
            ou sous un exercice proposé par le{' '}
            <a href={href('coach')} className="font-semibold text-accent-ink underline underline-offset-2">
              Coach
            </a>
            .
          </p>
        )}
      </section>
      {ecartees.length ? (
        <section className="flex flex-col gap-2" aria-labelledby="pas-pour-moi">
          <h2 id="pas-pour-moi" className="m-0 text-xs font-semibold tracking-[0.06em] text-muted uppercase">
            Pas pour moi
          </h2>
          {ecartees.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2">
              <span className="text-[15px]">{f.titre}</span>
              <Button variant="ghost" className="min-h-11 text-sm" onClick={() => void agir(() => basculerEcartee(f, false))}>
                Remettre
              </Button>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
