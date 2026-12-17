import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { href, useSubPath } from '../app/router';
import { BackIcon, CheckIcon, PauseIcon, PlayIcon } from '../components/icons';
import { Button, Chip, cx, LinkButton } from '../components/ui';
import { useBase } from '../lib/base/load';
import type { Fiche, Seance as SeanceT } from '../lib/data/schemas';
import { log } from '../lib/log/techlog';
import {
  allerA,
  construireEtapes,
  demarrer,
  dosageEnClair,
  dureePrevueMin,
  exercicesFinis,
  formatMinuteur,
  indexDeReprise,
  itemsDe,
  pause,
  reprendre,
  restantMs,
  type Chrono,
  type Etape,
} from '../lib/seance/deroule';
import { noterSeance } from '../lib/programme/store';
import { bip, garderEcranAllume, parler, preparerSon, taire, vibrer, type EtatEcran } from '../lib/seance/guidage';
import { seances } from '../lib/store/entities';
import { useLiveQuery } from '../lib/store/live';
import { updateSettings, useSettings } from '../lib/store/settings';

/**
 * #/seance/<id> : le mode séance. Un minuteur géant, l'écran qui reste allumé, une voix qui annonce
 * chaque étape. Tout se fait avec « Suivant » ; les étapes minutées avancent toutes seules.
 */

function useFiches(): Map<string, Fiche> {
  const etat = useBase();
  return useMemo(() => {
    const m = new Map<string, Fiche>();
    if (etat.status !== 'pret') return m;
    for (const f of etat.base.fiches) {
      m.set(f.id, f);
      for (const a of f.alias) if (!m.has(a)) m.set(a, f);
    }
    return m;
  }, [etat]);
}

/** Marque les exercices finis (et la séance faite à la fin), sans bloquer l'écran. */
async function enregistrerAvancee(id: string, finis: number[], terminee: boolean): Promise<void> {
  if (finis.length === 0 && !terminee) return;
  try {
    await seances.update(id, (s) => {
      let k = -1;
      const blocs = s.blocs.map((b) => ({
        ...b,
        items: b.items.map((it) => {
          k += 1;
          return finis.includes(k) ? { ...it, fait: true } : it;
        }),
      }));
      return terminee ? { ...s, blocs, statut: 'faite', faiteLe: Date.now() } : { ...s, blocs };
    });
  } catch (err) {
    void log('error', 'seance', 'Avancée de la séance non enregistrée', err);
  }
}

function Apercu({ seance, fiches, onCommencer }: { seance: SeanceT; fiches: Map<string, Fiche>; onCommencer: () => void }) {
  const items = itemsDe(seance);
  const faits = items.filter((i) => i.fait).length;
  const total = dureePrevueMin(seance);
  const reprise = faits > 0 && faits < items.length;
  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 pt-2 pb-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted">
          {items.length} exercice{items.length > 1 ? 's' : ''}
          {total ? ` · environ ${total} min` : ''}
          {seance.statut === 'faite' ? ' · déjà faite' : ''}
        </span>
        <h1 className="m-0 font-display text-[28px] leading-tight font-bold">{seance.titre}</h1>
      </div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((it, k) => {
          const f = fiches.get(it.ficheId);
          return (
            <li key={`${it.ficheId}-${k}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm', it.fait ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted')}>
                {it.fait ? <CheckIcon size={16} /> : k + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] leading-snug font-semibold">{f?.titre ?? it.titre}</span>
                <span className="text-sm text-muted">
                  {[dosageEnClair(it.dosage ?? f?.dosage, it.dureeMin ?? f?.dureeMin), it.raison].filter(Boolean).join(' · ')}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="m-0 text-sm leading-relaxed text-muted">
        Pose ton téléphone : l’écran reste allumé, une voix annonce chaque étape et des bips comptent les 3 dernières secondes. Tu n’as qu’à toucher « Suivant ».
      </p>
      <div className="mt-auto flex flex-col gap-2">
        <Button variant="primary" className="min-h-16 text-lg" onClick={onCommencer}>
          {reprise ? `Reprendre à l’exercice ${faits + 1}` : 'Commencer'}
        </Button>
      </div>
    </div>
  );
}

const RESSENTIS: Array<{ valeur: number; label: string }> = [
  { valeur: 2, label: 'Facile' },
  { valeur: 3, label: 'Bien' },
  { valeur: 4, label: 'Dur' },
];

/** Note de difficulté en un geste : le Programme propose ensuite la variante plus facile ou plus dure. */
function Ressenti({ seanceId }: { seanceId: string }) {
  const [choix, setChoix] = useState<number | null>(null);
  const noter = async (valeur: number) => {
    setChoix(valeur);
    try {
      await noterSeance(seanceId, valeur);
    } catch (err) {
      void log('error', 'seance', 'Ressenti non enregistré', err);
    }
  };
  return (
    <div className="flex w-full max-w-sm flex-col gap-2" data-testid="ressenti">
      <span className="text-[15px] font-semibold">C’était comment ?</span>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Difficulté de la séance">
        {RESSENTIS.map((r) => (
          <Button
            key={r.valeur}
            aria-pressed={choix === r.valeur}
            className={cx('min-h-12', choix === r.valeur && 'border-accent bg-accent-soft font-semibold text-accent-text')}
            onClick={() => void noter(r.valeur)}
          >
            {r.label}
          </Button>
        ))}
      </div>
      {choix !== null ? (
        <span role="status" className="text-sm text-muted">
          {choix === 4 ? 'Noté : la prochaine fois, une version plus facile.' : choix === 2 ? 'Noté : la prochaine fois, une version plus dure.' : 'Noté : on garde ce niveau.'}
        </span>
      ) : null}
    </div>
  );
}

function Fin({ seance, duree }: { seance: SeanceT; duree: number }) {
  const min = Math.max(1, Math.round(duree / 60_000));
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center" data-testid="seance-finie">
      <span className="flex h-20 w-20 items-center justify-center rounded-full bg-ok-soft text-ok">
        <CheckIcon size={40} />
      </span>
      <h1 className="m-0 font-display text-[32px] leading-tight font-bold">Séance terminée</h1>
      <p className="m-0 text-[17px] text-soft">
        {seance.titre} · {min} min
      </p>
      <Ressenti seanceId={seance.id} />
      <div className="flex w-full max-w-sm flex-col gap-2">
        <LinkButton variant="primary" className="min-h-14" href={`${href('journal', 'nouvelle', 'bilan')}?seance=${encodeURIComponent(seance.id)}`}>
          Faire le bilan dans le Journal
        </LinkButton>
        <LinkButton href={href('programme')}>Retour au Programme</LinkButton>
      </div>
    </div>
  );
}

function EtapeEnCours({ etape, restant, enPause }: { etape: Etape; restant: number | null; enPause: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-5 text-center">
      <span data-testid="libelle">
        <Chip tone={etape.type === 'repos' ? 'info' : etape.type === 'intro' ? 'neutral' : 'accent'}>{etape.libelle}</Chip>
      </span>
      <h1 className={cx('m-0 font-display text-[26px] leading-tight font-bold', etape.type === 'repos' && 'text-muted')}>{etape.titre}</h1>
      {restant !== null ? (
        <span
          data-testid="minuteur"
          aria-live="off"
          className={cx('font-display leading-none font-bold tabular-nums', enPause ? 'text-muted' : etape.type === 'repos' ? 'text-info-text' : 'text-accent-ink')}
          style={{ fontSize: 'clamp(88px, 30vw, 220px)' }}
        >
          {formatMinuteur(restant)}
        </span>
      ) : null}
      <span
        data-testid="consigne"
        className={cx('font-display leading-tight font-semibold', restant !== null ? 'text-[22px] text-soft' : 'text-text')}
        style={restant === null ? { fontSize: 'clamp(36px, 11vw, 80px)' } : undefined}
      >
        {etape.consigne}
      </span>
      {etape.type !== 'repos' && etape.points.length ? (
        <ul className="m-0 mt-2 flex max-w-md list-none flex-col gap-1.5 p-0 text-left text-[15px] leading-snug text-soft">
          {etape.points.map((p) => (
            <li key={p} className="flex gap-2">
              <span aria-hidden="true" className="text-accent-ink">
                •
              </span>
              {p}
            </li>
          ))}
        </ul>
      ) : null}
      {etape.type === 'intro' && etape.ficheId ? (
        <a href={href('bibliotheque', 'fiche', etape.ficheId)} className="text-sm font-semibold text-accent-ink">
          Voir la fiche
        </a>
      ) : null}
    </div>
  );
}

function Deroule({ seance, fiches }: { seance: SeanceT; fiches: Map<string, Fiche> }) {
  const settings = useSettings();
  const etapes = useMemo(() => construireEtapes(seance, fiches), [seance, fiches]);
  const [chrono, setChrono] = useState<Chrono | null>(null);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const [ecran, setEcran] = useState<EtatEcran | null>(null);
  const debutSeance = useRef(0);
  const dernierBip = useRef<number | null>(null);
  const reglages = useRef(settings.seance);
  reglages.current = settings.seance;

  const etape = chrono ? etapes[chrono.index] : undefined;
  const restant = etape && chrono ? restantMs(etape, chrono, maintenant) : null;
  const enPause = chrono?.pauseA !== undefined;
  const finie = etape?.type === 'fin';

  const annoncer = useCallback((e: Etape) => {
    if (reglages.current.voix) parler(e.annonce);
  }, []);

  const aller = useCallback(
    (vers: number) => {
      if (!chrono) return;
      const now = Date.now();
      const suivant = allerA(vers, etapes, now);
      const finis = exercicesFinis(etapes, chrono.index, suivant.index);
      const terminee = etapes[suivant.index]?.type === 'fin';
      void enregistrerAvancee(seance.id, finis, terminee);
      dernierBip.current = null;
      setChrono(suivant);
      setMaintenant(now);
      annoncer(etapes[suivant.index]!);
    },
    [chrono, etapes, seance.id, annoncer],
  );

  const commencer = () => {
    preparerSon();
    const now = Date.now();
    debutSeance.current = now;
    const depart = indexDeReprise(etapes, seance);
    setChrono(demarrer(depart, now));
    setMaintenant(now);
    annoncer(etapes[depart]!);
  };

  // L'écran reste allumé pendant toute la séance.
  useEffect(() => {
    if (!chrono || finie) return;
    return garderEcranAllume(setEcran);
  }, [chrono !== null, finie]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => taire(), []);

  // Le temps qui passe : bips sur les 3 dernières secondes, puis étape suivante.
  useEffect(() => {
    if (!chrono || !etape?.dureeS || enPause) return;
    const id = setInterval(() => {
      const now = Date.now();
      setMaintenant(now);
      const r = restantMs(etape, chrono, now) ?? 0;
      const s = Math.ceil(r / 1000);
      if (s <= 3 && s >= 1 && dernierBip.current !== s) {
        dernierBip.current = s;
        if (reglages.current.bips) bip();
      }
      if (r <= 0) {
        if (reglages.current.bips) bip(true);
        vibrer([200, 100, 200]);
        aller(chrono.index + 1);
      }
    }, 200);
    return () => clearInterval(id);
  }, [chrono, etape, enPause, aller]);

  const suivante = chrono ? etapes[chrono.index + 1] : undefined;
  const progression = chrono ? chrono.index / (etapes.length - 1) : 0;

  return (
    <div className="flex h-full flex-col">
      <header className="pt-safe">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-5 pt-4 pb-2">
          <a href={href('programme')} aria-label="Quitter la séance" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-text">
            <BackIcon size={20} />
          </a>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Avancée de la séance" aria-valuenow={Math.round(progression * 100)}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${progression * 100}%` }} />
          </div>
          <button
            type="button"
            aria-pressed={settings.seance.voix}
            onClick={() => {
              if (settings.seance.voix) taire();
              void updateSettings({ seance: { ...settings.seance, voix: !settings.seance.voix } });
            }}
            className={cx('min-h-11 rounded-full border px-3 text-sm', settings.seance.voix ? 'border-accent text-accent-ink' : 'border-line text-muted')}
          >
            Voix
          </button>
          <button
            type="button"
            aria-pressed={settings.seance.bips}
            onClick={() => void updateSettings({ seance: { ...settings.seance, bips: !settings.seance.bips } })}
            className={cx('min-h-11 rounded-full border px-3 text-sm', settings.seance.bips ? 'border-accent text-accent-ink' : 'border-line text-muted')}
          >
            Bips
          </button>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-hidden">
        {!chrono || !etape ? (
          <Apercu seance={seance} fiches={fiches} onCommencer={commencer} />
        ) : finie ? (
          <Fin seance={seance} duree={maintenant - debutSeance.current} />
        ) : (
          <EtapeEnCours etape={etape} restant={restant} enPause={enPause} />
        )}
      </main>
      {chrono && etape && !finie ? (
        <footer className="pb-safe border-t border-surface-2 bg-bg">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-5 py-3">
            <p className="m-0 text-center text-sm text-muted" data-testid="ensuite">
              {etape.type === 'repos'
                ? 'Suivant : écourter le repos'
                : suivante?.type === 'fin'
                  ? 'Ensuite : fin de la séance'
                  : suivante
                    ? `Ensuite : ${suivante.type === 'repos' ? 'repos' : suivante.type === 'intro' ? suivante.titre : suivante.libelle.toLowerCase()}`
                    : ''}
              {ecran === 'indisponible' || ecran === 'refuse' ? ' · touche l’écran de temps en temps' : ''}
            </p>
            <div className="flex gap-2">
              <Button aria-label="Étape précédente" className="min-h-16 w-16 px-0" disabled={chrono.index === 0} onClick={() => aller(chrono.index - 1)}>
                <BackIcon size={22} />
              </Button>
              {etape.dureeS ? (
                <Button
                  aria-label={enPause ? 'Reprendre' : 'Pause'}
                  className="min-h-16 w-16 px-0"
                  onClick={() => {
                    const now = Date.now();
                    setChrono(enPause ? reprendre(chrono, now) : pause(chrono, now));
                    setMaintenant(now);
                  }}
                >
                  {enPause ? <PlayIcon size={22} /> : <PauseIcon size={22} />}
                </Button>
              ) : null}
              <Button variant="primary" className="min-h-16 flex-1 text-xl" onClick={() => aller(chrono.index + 1)}>
                Suivant
              </Button>
            </div>
          </div>
        </footer>
      ) : null}
    </div>
  );
}

export default function Seance() {
  const [id] = useSubPath();
  const fiches = useFiches();
  const seance = useLiveQuery(async () => (id ? ((await seances.get(id)) ?? null) : null), [id]);
  if (seance === undefined) return <div className="h-full" />;
  if (seance === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="m-0 font-display text-2xl font-bold">Séance introuvable</h1>
        <p className="m-0 text-muted">Elle a peut-être été supprimée.</p>
        <LinkButton href={href('programme')}>Retour au Programme</LinkButton>
      </div>
    );
  }
  return <Deroule key={seance.id} seance={seance} fiches={fiches} />;
}
