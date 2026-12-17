import { useMemo, useState } from 'react';
import { href } from '../../app/router';
import { CheckIcon, InfoIcon, PlayIcon, RefreshIcon } from '../../components/icons';
import { Banner, Button, Card, Chip, Eyebrow, LinkButton, Segmented } from '../../components/ui';
import { addDays, isoDay } from '../../lib/data/dates';
import type { Profil } from '../../lib/data/schemas';
import type { Lieu } from '../../lib/data/vocab';
import { log } from '../../lib/log/techlog';
import { BUT_LABELS, composerSeance, estJourDeVolley, type But } from '../../lib/programme/composer';
import { enregistrerSeanceDuJour } from '../../lib/programme/store';
import { dureePrevueMin, itemsDe } from '../../lib/seance/deroule';
import { updateSettings, useSettings } from '../../lib/store/settings';
import { ToggleChip } from '../journal/parts';
import { ApercuSeance } from './ApercuSeance';
import { MesSeances } from './MesSeances';
import type { DonneesProgramme } from './useProgramme';

/** Aujourd'hui : la séance prévue par ta semaine, ou une séance composée selon le lieu et le temps. */

const DUREES = [10, 15, 20, 30, 45, 60] as const;
const BUTS: But[] = ['complete', 'legere', 'avant-match', 'recup'];

export function butDuJour(day: string, profil: Profil): But {
  if (estJourDeVolley(day, profil)) return 'avant-match';
  if (estJourDeVolley(addDays(day, 1), profil)) return 'legere';
  if (estJourDeVolley(addDays(day, -1), profil)) return 'recup';
  return 'complete';
}

function AuProgramme({ d, today }: { d: DonneesProgramme; today: string }) {
  const prevues = d.seances.filter((s) => s.origine === 'programme' && s.date === today && s.programmeId);
  if (prevues.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-label="Au programme aujourd’hui">
      {prevues.map((s) => {
        const faite = s.statut === 'faite';
        const faits = itemsDe(s).filter((i) => i.fait).length;
        return (
          <div key={s.id} className="flex flex-col gap-3 rounded-2xl border border-accent bg-accent-soft p-4" data-testid="au-programme">
            <Eyebrow className="text-accent-text">Au programme aujourd’hui</Eyebrow>
            <div className="flex items-start justify-between gap-3">
              <span className="font-display text-[19px] leading-snug font-semibold">{s.titre}</span>
              {faite ? <Chip tone="ok">Faite</Chip> : null}
            </div>
            <span className="text-sm text-soft">
              {itemsDe(s).length} exercices · environ {dureePrevueMin(s)} min
            </span>
            <LinkButton variant={faite ? 'secondary' : 'primary'} href={href('seance', s.id)} className="min-h-12">
              {faite ? <CheckIcon size={18} /> : <PlayIcon size={18} />} {faite ? 'Refaire' : faits ? 'Reprendre' : 'Lancer'}
            </LinkButton>
          </div>
        );
      })}
    </section>
  );
}

export function Aujourdhui({ d }: { d: DonneesProgramme }) {
  const today = isoDay();
  const profil = d.situation.profil;
  const reglages = useSettings().seanceDuJour;
  const [but, setBut] = useState<But>(() => butDuJour(today, profil));
  const [variante, setVariante] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [gardee, setGardee] = useState<string | null>(null);
  const volley = estJourDeVolley(today, profil);

  const lieux: Array<{ value: Lieu; label: string }> = [
    { value: 'maison', label: 'Maison' },
    { value: 'salle', label: 'Salle' },
    { value: 'exterieur', label: 'Dehors' },
    ...(profil.pratique !== 'indoor' ? [{ value: 'plage' as const, label: 'Plage' }] : []),
  ];
  const lieu = lieux.some((l) => l.value === reglages.lieu) ? reglages.lieu : 'maison';
  const changer = (patch: Partial<typeof reglages>) => {
    setGardee(null);
    setVariante(0);
    void updateSettings({ seanceDuJour: { ...reglages, ...patch } });
  };

  const composee = useMemo(
    () => composerSeance({ date: today, lieu, minutes: reglages.minutes, partenaire: reglages.partenaire, but, variante }, d.situation),
    [today, lieu, reglages.minutes, reglages.partenaire, but, variante, d.situation],
  );

  const enregistrer = async (lancer: boolean) => {
    setEnCours(true);
    try {
      const s = await enregistrerSeanceDuJour(composee);
      if (lancer) window.location.hash = href('seance', s.id);
      else setGardee(s.titre);
    } catch (err) {
      void log('error', 'programme', 'Séance du jour non enregistrée', err);
    } finally {
      setEnCours(false);
    }
  };

  const sansFiches = d.base.status !== 'pret' || d.fiches.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {volley ? (
        <Banner tone="accent" icon={<InfoIcon size={18} />}>
          Jour de volley : un échauffement de 10 à 15 minutes avant de jouer, c’est le meilleur investissement.
        </Banner>
      ) : null}
      <AuProgramme d={d} today={today} />

      <Card>
        <div className="flex flex-col gap-1">
          <Eyebrow>Ta séance du jour</Eyebrow>
          <h2 className="m-0 font-display text-xl font-semibold">Où, combien de temps, pour quoi ?</h2>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-soft">Où</span>
          <Segmented label="Où" value={lieu} options={lieux} onChange={(l) => changer({ lieu: l })} />
          <div>
            <ToggleChip pressed={reglages.partenaire} onClick={() => changer({ partenaire: !reglages.partenaire })}>
              Avec un partenaire
            </ToggleChip>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-soft">Combien de temps (minutes)</span>
          <Segmented
            label="Durée en minutes"
            value={String(reglages.minutes)}
            options={DUREES.map((m) => ({ value: String(m), label: String(m) }))}
            onChange={(m) => changer({ minutes: Number(m) })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-soft">Pour quoi</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Pour quoi">
            {BUTS.map((b) => (
              <ToggleChip
                key={b}
                pressed={but === b}
                onClick={() => {
                  setBut(b);
                  setGardee(null);
                  setVariante(0);
                }}
              >
                {BUT_LABELS[b]}
              </ToggleChip>
            ))}
          </div>
        </div>
      </Card>

      {sansFiches ? (
        <Banner tone="info" icon={<InfoIcon size={18} />}>
          {d.base.status === 'chargement'
            ? 'Chargement des fiches…'
            : 'Les fiches de la Bibliothèque ne sont pas encore là : la séance du jour se compose dès qu’elles arrivent.'}
        </Banner>
      ) : (
        <section className="flex flex-col gap-3" aria-labelledby="seance-proposee" data-testid="seance-du-jour">
          <div className="flex flex-col gap-0.5">
            <h3 id="seance-proposee" className="m-0 font-display text-lg leading-snug font-semibold">
              {composee.titre}
            </h3>
            {composee.blocs.length ? <span className="text-sm text-muted">Environ {composee.minutes} min · chaque exercice dit pourquoi il est là</span> : null}
          </div>
          <ApercuSeance seance={composee} parId={d.parId} />
          {composee.blocs.length ? (
            <div className="flex flex-col gap-2">
              <Button variant="primary" className="min-h-14 text-[16px]" disabled={enCours} onClick={() => void enregistrer(true)}>
                <PlayIcon size={18} /> Lancer la séance
              </Button>
              <Button disabled={enCours} onClick={() => void enregistrer(false)}>
                Garder pour plus tard
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setVariante((v) => v + 1);
                  setGardee(null);
                }}
              >
                <RefreshIcon size={16} /> Autre proposition
              </Button>
              {gardee ? (
                <p role="status" className="m-0 text-sm text-ok">
                  « {gardee} » est rangée dans Mes séances, juste en dessous.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      )}

      <MesSeances />
    </div>
  );
}
