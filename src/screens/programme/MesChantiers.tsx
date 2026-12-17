import { useState } from 'react';
import { href } from '../../app/router';
import { CheckIcon, PauseIcon, PlayIcon } from '../../components/icons';
import { Button, Card, Chip, Eyebrow, LinkButton } from '../../components/ui';
import { isoDay, jourEnClair } from '../../lib/data/dates';
import type { Chantier } from '../../lib/data/schemas';
import { SUJET_LABELS, SUJETS, type Sujet } from '../../lib/data/vocab';
import { log } from '../../lib/log/techlog';
import { chantiersActifs, etatChantier, MAX_CHANTIERS_ACTIFS, prochaineQuestion, progressionEnClair, propositions } from '../../lib/programme/chantiers';
import { materielDe } from '../../lib/programme/composer';
import { fichesPourSujet, historiqueDe, type Cadre } from '../../lib/programme/selection';
import { creerChantier, encoreDesSoucis, marquerResolu, mettreEnPause, passerEnPremier, rouvrir } from '../../lib/programme/store';
import { comptesBruts } from '../../lib/synthese/calcul';
import { FicheCard } from '../bibliotheque/parts';
import { ToggleChip } from '../journal/parts';
import type { DonneesProgramme } from './useProgramme';

/** Mes chantiers : un bloc par point faible, avec son critère de réussite et sa progression. */

async function agir(f: () => Promise<unknown>, quoi: string): Promise<void> {
  try {
    await f();
  } catch (err) {
    void log('error', 'programme', quoi, err);
  }
}

function questionAuCoach(texte: string): string {
  return `${href('coach')}?q=${encodeURIComponent(texte)}`;
}

function Exercices({ d, sujet }: { d: DonneesProgramme; sujet: Sujet }) {
  const profil = d.situation.profil;
  const base = { prefs: d.prefs, histo: historiqueDe(d.seances), niveau: profil.niveau, jour: isoDay() };
  const cadre = (lieu: Cadre['lieu']): Cadre => ({ lieu, partenaire: false, materiel: materielDe(profil), niveau: profil.niveau });
  let fiches = fichesPourSujet(d.fiches, sujet, cadre('maison'), base).slice(0, 3);
  if (fiches.length === 0) fiches = fichesPourSujet(d.fiches, sujet, { ...cadre('salle'), partenaire: true }, base).slice(0, 3);
  return (
    <div className="flex flex-col gap-2">
      {fiches.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label={`Exercices pour : ${SUJET_LABELS[sujet]}`}>
          {fiches.map((f) => (
            <li key={f.id}>
              <FicheCard fiche={f} avis={undefined} relecture={false} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-muted">Pas encore d’exercice dans la Bibliothèque pour ce sujet.</p>
      )}
      <a href={questionAuCoach(`Des exercices pour mon chantier : ${SUJET_LABELS[sujet].toLowerCase()}`)} className="text-sm font-semibold text-accent-ink">
        D’autres idées : demander au Coach
      </a>
    </div>
  );
}

function CarteChantier({ d, chantier, rang }: { d: DonneesProgramme; chantier: Chantier; rang: number }) {
  const today = isoDay();
  const etat = etatChantier(chantier, d.notes, d.seances, today);
  const nom = chantier.titre.toLowerCase();
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="carte-chantier">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Eyebrow>{rang <= MAX_CHANTIERS_ACTIFS ? `Chantier n°${rang}` : `Chantier n°${rang} · en attente`}</Eyebrow>
          <h3 className="m-0 font-display text-[20px] leading-snug font-semibold">{chantier.titre}</h3>
        </div>
        <Chip tone="neutral">{etat.depuisJours === 0 ? 'commencé aujourd’hui' : `depuis ${etat.depuisJours} j`}</Chip>
      </div>
      {chantier.critere ? (
        <p className="m-0 text-[15px] leading-relaxed">
          <span className="font-semibold">Réussi quand : </span>
          {chantier.critere}
        </p>
      ) : null}
      <p className="m-0 text-sm leading-relaxed text-soft" data-testid="progression-chantier">
        {progressionEnClair(etat)}
      </p>
      {etat.aVerifier ? (
        <div className="flex flex-col gap-2 rounded-xl bg-accent-soft p-3.5" data-testid="question-chantier">
          <span className="text-[15px] leading-snug font-semibold text-accent-text">
            Ton journal ne parle plus de difficulté en {nom} depuis 2 semaines. Tu notes encore des soucis en {nom} ?
          </span>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" onClick={() => void agir(() => encoreDesSoucis(chantier.id), 'Réponse au point d’étape non enregistrée')}>
              Oui, encore
            </Button>
            <Button variant="primary" className="min-h-11" onClick={() => void agir(() => marquerResolu(chantier.id), 'Chantier non résolu')}>
              <CheckIcon size={18} /> Non, c’est réglé
            </Button>
          </div>
        </div>
      ) : (
        <p className="m-0 text-xs leading-snug text-faint">
          {etat.difficultesRecentes > 0
            ? 'Je te demanderai si c’est réglé quand ton journal n’en parlera plus comme une difficulté pendant 2 semaines.'
            : `Point d’étape ${jourEnClair(prochaineQuestion(chantier, today), today)}.`}
        </p>
      )}
      <Exercices d={d} sujet={chantier.sujet} />
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {rang > 1 ? (
          <Button variant="ghost" className="min-h-11 text-sm" onClick={() => void agir(() => passerEnPremier(chantier.id), 'Ordre des chantiers non changé')}>
            Passer en n°1
          </Button>
        ) : null}
        <Button variant="ghost" className="min-h-11 text-sm" onClick={() => void agir(() => mettreEnPause(chantier.id, true), 'Chantier non mis en pause')}>
          <PauseIcon size={16} /> Mettre en pause
        </Button>
        {!etat.aVerifier ? (
          <Button variant="ghost" className="min-h-11 text-sm" onClick={() => void agir(() => marquerResolu(chantier.id), 'Chantier non résolu')}>
            <CheckIcon size={16} /> C’est réglé
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function Propositions({ d }: { d: DonneesProgramme }) {
  const sujets = propositions(d.synthese.trends, d.chantiers);
  if (sujets.length === 0) return null;
  const today = d.synthese.today;
  return (
    <Card tone="raised">
      <Eyebrow>Ta Synthèse propose</Eyebrow>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {sujets.map((sujet) => {
          const row = d.synthese.trends.rows.find((r) => r.sujet === sujet);
          const premier = sujet === d.synthese.trends.priorite;
          const bruts = comptesBruts(d.notes, sujet, today);
          const phrase = premier && d.synthese.phrasePriorite ? d.synthese.phrasePriorite : `${bruts.difficultes} difficulté${bruts.difficultes > 1 ? 's' : ''} notée${bruts.difficultes > 1 ? 's' : ''} en 2 semaines.`;
          return (
            <li key={sujet} className="flex flex-col gap-2" data-testid="proposition-chantier">
              <span className="text-[16px] leading-snug font-semibold">
                {SUJET_LABELS[sujet]}
                {premier ? ' · priorité n°1' : ''}
              </span>
              <span className="text-sm leading-relaxed text-soft">{phrase}</span>
              <Button
                variant={premier ? 'primary' : 'secondary'}
                className="min-h-11 self-start"
                onClick={() =>
                  void agir(
                    () =>
                      creerChantier(sujet, {
                        origine: 'synthese',
                        description: phrase,
                        preuves: (row?.preuves ?? []).map((p) => ({ noteId: p.noteId, segment: p.segment })),
                      }),
                    'Chantier non créé',
                  )
                }
              >
                En faire mon chantier
              </Button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Ajouter({ d }: { d: DonneesProgramme }) {
  const [ouvert, setOuvert] = useState(false);
  const ouverts = new Set(d.chantiers.filter((c) => c.deletedAt === undefined && c.statut !== 'resolu').map((c) => c.sujet));
  const libres = SUJETS.filter((s) => s !== 'autre' && !ouverts.has(s));
  if (libres.length === 0) return null;
  if (!ouvert) {
    return (
      <Button className="self-start" onClick={() => setOuvert(true)}>
        Ajouter un chantier moi-même
      </Button>
    );
  }
  return (
    <Card>
      <span className="text-sm font-medium text-soft">Sur quoi veux-tu travailler ?</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Sujet du chantier">
        {libres.map((s) => (
          <ToggleChip
            key={s}
            pressed={false}
            onClick={() => {
              setOuvert(false);
              void agir(() => creerChantier(s, { origine: 'moi' }), 'Chantier non créé');
            }}
          >
            {SUJET_LABELS[s]}
          </ToggleChip>
        ))}
      </div>
    </Card>
  );
}

export function MesChantiers({ d }: { d: DonneesProgramme }) {
  const actifs = chantiersActifs(d.chantiers);
  const enPause = d.chantiers.filter((c) => c.deletedAt === undefined && c.statut === 'en-pause');
  const resolus = d.chantiers
    .filter((c) => c.deletedAt === undefined && c.statut === 'resolu')
    .sort((a, b) => (b.resoluLe ?? 0) - (a.resoluLe ?? 0));
  return (
    <div className="flex flex-col gap-6">
      <Propositions d={d} />
      {actifs.length ? (
        <section className="flex flex-col gap-3" aria-labelledby="chantiers-actifs">
          <h2 id="chantiers-actifs" className="m-0 font-display text-xl font-semibold">
            En cours
          </h2>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {actifs.map((c, i) => (
              <CarteChantier key={c.id} d={d} chantier={c} rang={i + 1} />
            ))}
          </ol>
          {actifs.length > MAX_CHANTIERS_ACTIFS ? (
            <p className="m-0 text-xs text-faint">Les séances travaillent tes {MAX_CHANTIERS_ACTIFS} premiers chantiers ; les suivants attendent leur tour.</p>
          ) : null}
        </section>
      ) : (
        <p className="m-0 text-[15px] leading-relaxed text-muted">
          Aucun chantier en cours. Ils naissent de ta Synthèse (après quelques notes de journal), ou ajoute-en un toi-même.
        </p>
      )}
      <Ajouter d={d} />
      {enPause.length ? (
        <section className="flex flex-col gap-2" aria-labelledby="chantiers-pause">
          <h2 id="chantiers-pause" className="m-0 text-xs font-semibold tracking-[0.06em] text-muted uppercase">
            En pause
          </h2>
          {enPause.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2">
              <span className="text-[15px] font-semibold">{c.titre}</span>
              <Button variant="ghost" className="min-h-11 text-sm" onClick={() => void agir(() => mettreEnPause(c.id, false), 'Chantier non repris')}>
                <PlayIcon size={14} /> Reprendre
              </Button>
            </div>
          ))}
        </section>
      ) : null}
      {resolus.length ? (
        <section className="flex flex-col gap-2" aria-labelledby="chantiers-resolus">
          <h2 id="chantiers-resolus" className="m-0 text-xs font-semibold tracking-[0.06em] text-muted uppercase">
            Réglés
          </h2>
          {resolus.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2" data-testid="chantier-resolu">
              <span className="flex min-w-0 flex-col">
                <span className="text-[15px] font-semibold">
                  <CheckIcon size={16} className="mr-1 inline text-ok" />
                  {c.titre}
                </span>
                {c.resoluLe ? <span className="text-xs text-muted">réglé {jourEnClair(isoDay(c.resoluLe))}</span> : null}
              </span>
              <Button variant="ghost" className="min-h-11 text-sm" onClick={() => void agir(() => rouvrir(c.id), 'Chantier non rouvert')}>
                Rouvrir
              </Button>
            </div>
          ))}
        </section>
      ) : null}
      <LinkButton href={href('synthese')} variant="ghost" className="self-start">
        Voir ma Synthèse
      </LinkButton>
    </div>
  );
}
