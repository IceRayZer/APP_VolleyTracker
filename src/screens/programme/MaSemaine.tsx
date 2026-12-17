import { useId, useState } from 'react';
import { href } from '../../app/router';
import { CalendarIcon, CheckIcon, InfoIcon, PlayIcon, RefreshIcon } from '../../components/icons';
import { Banner, Button, Card, Chip, cx, Eyebrow, inputClass, LinkButton, Segmented } from '../../components/ui';
import { addDays, isoDay, weekStart } from '../../lib/data/dates';
import type { Programme, Seance } from '../../lib/data/schemas';
import { log } from '../../lib/log/techlog';
import { agendaIcs } from '../../lib/programme/agenda';
import { estJourDeVolley } from '../../lib/programme/composer';
import {
  avancement,
  composerSemaine,
  JOURS_COURTS,
  JOURS_LONGS,
  planifierJours,
  programmeDeLaSemaine,
  SEANCES_PERSO_DEFAUT,
  semaineAPreparer,
  titreSemaine,
  type JourPlan,
} from '../../lib/programme/semaine';
import { enregistrerSemaine, seanceEntamee } from '../../lib/programme/store';
import { dureePrevueMin } from '../../lib/seance/deroule';
import { enregistrerProfil } from '../../lib/store/profil';
import type { DonneesProgramme } from './useProgramme';

/** Ma semaine : tes jours de volley, tes séances perso placées autour, et où tu en es. */

const BUT_JOUR: Record<NonNullable<JourPlan['but']>, string> = {
  complete: 'Séance complète',
  legere: 'Séance légère',
  recup: 'Récup',
};

function Reglages({ d }: { d: DonneesProgramme }) {
  const profil = d.situation.profil;
  const jours = profil.joursVolley ?? [];
  const basculer = (j: number) => void enregistrerProfil({ joursVolley: jours.includes(j) ? jours.filter((x) => x !== j) : [...jours, j].sort((a, b) => a - b) });
  return (
    <Card>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-soft">Tes jours de volley</span>
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Jours de volley">
          {JOURS_COURTS.map((nom, j) => (
            <button
              key={nom}
              type="button"
              aria-pressed={jours.includes(j)}
              onClick={() => basculer(j)}
              className={cx(
                'min-h-11 rounded-xl border text-sm',
                jours.includes(j) ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line bg-surface text-muted',
              )}
            >
              <span aria-hidden="true">{nom}</span>
              <span className="sr-only">{JOURS_LONGS[j]}</span>
            </button>
          ))}
        </div>
        <span className="text-xs leading-snug text-faint">Entraînement au club ou match : le Programme s’organise autour.</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-soft">Séances perso en plus, par semaine</span>
        <Segmented
          label="Séances perso par semaine"
          value={String(profil.seancesPerso ?? SEANCES_PERSO_DEFAUT)}
          options={['0', '1', '2', '3', '4'].map((n) => ({ value: n, label: n }))}
          onChange={(n) => void enregistrerProfil({ seancesPerso: Number(n) })}
        />
      </div>
    </Card>
  );
}

function LigneJour({ date, index, volley, seances, aujourdhui }: { date: string; index: number; volley: boolean; seances: Seance[]; aujourdhui: boolean }) {
  return (
    <li
      className={cx('flex items-center gap-3 rounded-2xl border px-3.5 py-3', aujourdhui ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface')}
      data-testid="jour-semaine"
    >
      <span className="flex w-11 shrink-0 flex-col items-center leading-tight">
        <span className="text-xs font-semibold text-muted uppercase">{JOURS_COURTS[index]}</span>
        <span className="font-display text-lg font-bold">{Number(date.slice(8))}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {volley ? (
          <span className="flex items-center gap-2">
            <Chip tone="accent">Volley</Chip>
            <span className="text-sm text-muted">entraînement ou match</span>
          </span>
        ) : null}
        {seances.map((s) => {
          const faite = s.statut === 'faite';
          return (
            <a key={s.id} href={href('seance', s.id)} className="flex items-center gap-2 text-text no-underline" data-testid="seance-semaine">
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', faite ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted')}>
                {faite ? <CheckIcon size={14} /> : <PlayIcon size={12} />}
              </span>
              <span className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{s.titre}</span>
              <span className="shrink-0 text-sm text-muted">{dureePrevueMin(s)} min</span>
            </a>
          );
        })}
        {!volley && seances.length === 0 ? <span className="text-sm text-faint">Repos</span> : null}
      </span>
    </li>
  );
}

function CarteSemaine({ d, programme, onRefaire, occupe }: { d: DonneesProgramme; programme: Programme; onRefaire: () => void; occupe: boolean }) {
  const today = isoDay();
  const { faites, total } = avancement(programme, d.seances);
  const siennes = d.seances.filter((s) => programme.seances.includes(s.id));
  return (
    <section className="flex flex-col gap-3" aria-label={programme.titre} data-testid="carte-semaine">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 font-display text-xl font-semibold">{programme.titre}</h2>
        {programme.resume ? <p className="m-0 text-[15px] leading-relaxed text-soft">{programme.resume}</p> : null}
        {programme.ajustements ? <p className="m-0 text-sm leading-relaxed text-muted">{programme.ajustements}</p> : null}
      </div>
      {total ? (
        <div className="flex flex-col gap-1.5" data-testid="avancement-semaine">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">
              {faites} / {total} séance{total > 1 ? 's' : ''} faite{total > 1 ? 's' : ''}
            </span>
            {faites === total ? <span className="text-ok">Semaine bouclée, bravo</span> : null}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={faites} aria-label="Séances faites">
            <div className="h-full rounded-full bg-ok" style={{ width: `${(faites / total) * 100}%` }} />
          </div>
        </div>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(programme.semaine, i);
          return (
            <LigneJour
              key={date}
              date={date}
              index={i}
              volley={estJourDeVolley(date, d.situation.profil)}
              seances={siennes.filter((s) => s.date === date)}
              aujourdhui={date === today}
            />
          );
        })}
      </ol>
      {siennes.some((s) => s.statut === 'prevue') ? <Agenda programme={programme} seances={siennes} /> : null}
      {programme.semaine >= weekStart(today) ? (
        <Button variant="ghost" className="self-start" disabled={occupe} onClick={onRefaire}>
          <RefreshIcon size={16} /> Refaire cette semaine (les séances faites restent)
        </Button>
      ) : null}
    </section>
  );
}

const HEURES = ['07:00', '08:00', '09:00', '12:00', '12:30', '17:00', '18:00', '18:30', '19:00', '20:00', '21:00'];

/** « Ajouter à mon agenda » : un fichier calendrier, avec un rappel 15 minutes avant chaque séance. */
function Agenda({ programme, seances }: { programme: Programme; seances: Seance[] }) {
  const id = useId();
  const [heure, setHeure] = useState('18:00');
  const [fait, setFait] = useState(false);
  const telecharger = () => {
    const ics = agendaIcs(seances, { heure, maintenant: Date.now(), urlApp: `${window.location.origin}${import.meta.env.BASE_URL}` });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `volleytracker-${programme.semaine}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setFait(true);
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3.5" data-testid="agenda">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm font-medium text-soft">
            À quelle heure ?
          </label>
          <select id={id} value={heure} onChange={(e) => setHeure(e.target.value)} className={cx(inputClass, 'w-28')}>
            {HEURES.map((h) => (
              <option key={h} value={h}>
                {h.replace(':', ' h ').replace(' h 00', ' h')}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={telecharger}>
          <CalendarIcon size={18} /> Ajouter à mon agenda
        </Button>
      </div>
      <span className="text-xs leading-snug text-faint" role={fait ? 'status' : undefined}>
        {fait
          ? 'Fichier calendrier téléchargé : ouvre-le pour ajouter les séances à ton agenda. Il te préviendra 15 minutes avant.'
          : 'Un fichier calendrier avec tes séances à faire, et un rappel 15 minutes avant chacune.'}
      </span>
    </div>
  );
}

function Apercu({ d, lundi }: { d: DonneesProgramme; lundi: string }) {
  const jours = planifierJours(lundi, isoDay(), d.situation.profil);
  return (
    <ol className="m-0 grid list-none grid-cols-7 gap-1.5 p-0" aria-label="Aperçu de la semaine">
      {jours.map((j) => (
        <li key={j.date} className="flex flex-col items-center gap-1 rounded-xl border border-line bg-surface px-1 py-2 text-center">
          <span className="text-[11px] font-semibold text-muted uppercase">{JOURS_COURTS[j.index]}</span>
          <span
            className={cx(
              'text-[11px] leading-tight',
              j.type === 'volley' ? 'font-semibold text-accent-ink' : j.type === 'perso' ? 'font-semibold text-text' : 'text-faint',
            )}
          >
            {j.type === 'volley' ? 'Volley' : j.type === 'perso' && j.but ? BUT_JOUR[j.but] : 'Repos'}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function MaSemaine({ d }: { d: DonneesProgramme }) {
  const today = isoDay();
  const lundi = weekStart(today);
  const courant = programmeDeLaSemaine(d.programmes, lundi);
  const suivant = programmeDeLaSemaine(d.programmes, addDays(lundi, 7));
  const cible = courant ? addDays(lundi, 7) : semaineAPreparer(today, lundi);
  const peutPreparer = !programmeDeLaSemaine(d.programmes, cible) && (cible === lundi || today >= addDays(lundi, 4));
  const [occupe, setOccupe] = useState(false);
  const sansFiches = d.base.status !== 'pret' || d.fiches.length === 0;

  const preparer = async (semaine: string, remplacer?: Programme) => {
    setOccupe(true);
    try {
      const gardees = remplacer ? d.seances.filter((s) => remplacer.seances.includes(s.id) && seanceEntamee(s)) : [];
      const precedent = programmeDeLaSemaine(d.programmes, addDays(semaine, -7));
      const c = composerSemaine(semaine, today, d.situation, { ...(precedent ? { precedent } : {}), occupes: new Set(gardees.map((g) => g.date)) });
      await enregistrerSemaine(c, { ...(remplacer ? { remplacer } : {}), gardees });
    } catch (err) {
      void log('error', 'programme', 'Semaine non enregistrée', err);
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Reglages d={d} />
      {courant ? <CarteSemaine d={d} programme={courant} occupe={occupe || sansFiches} onRefaire={() => void preparer(lundi, courant)} /> : null}
      {suivant ? <CarteSemaine d={d} programme={suivant} occupe={occupe || sansFiches} onRefaire={() => void preparer(suivant.semaine, suivant)} /> : null}
      {peutPreparer ? (
        <Card tone="raised">
          <Eyebrow>{titreSemaine(cible)}</Eyebrow>
          <Apercu d={d} lundi={cible} />
          {sansFiches ? (
            <Banner tone="info" icon={<InfoIcon size={18} />}>
              Les fiches de la Bibliothèque ne sont pas encore là : ta semaine se prépare dès qu’elles arrivent.
            </Banner>
          ) : (
            <Button variant="primary" className="min-h-12" disabled={occupe} onClick={() => void preparer(cible)}>
              {cible === lundi ? 'Préparer ma semaine' : 'Préparer la semaine prochaine'}
            </Button>
          )}
          <span className="text-xs leading-snug text-faint">
            Séances à la maison, composées avec tes chantiers et ton ressenti. Tu peux toujours lancer autre chose depuis « Aujourd’hui ».
          </span>
        </Card>
      ) : null}
      {!courant && !peutPreparer ? (
        <LinkButton href={href('programme')} className="self-start">
          Composer une séance pour aujourd’hui
        </LinkButton>
      ) : null}
    </div>
  );
}
