import { useEffect, useMemo, useRef, useState } from 'react';
import { href, useSubPath } from '../app/router';
import { ChampDicte, type ChampDicteHandle } from '../components/ChampDicte';
import { CheckIcon, SparkIcon, TrashIcon } from '../components/icons';
import { Screen } from '../components/Shell';
import { Banner, Button, Chip, cx, Eyebrow, LinkButton } from '../components/ui';
import { useBase } from '../lib/base/load';
import { chargerCoach, effacerConversation, modifierTour, QUESTIONS_TYPES, seanceDepuisTour, useCoach, type CoachTour } from '../lib/coach/coach';
import { demanderAuCoach } from '../lib/coach/demander';
import type { Fiche } from '../lib/data/schemas';
import { log } from '../lib/log/techlog';
import { seances } from '../lib/store/entities';
import { chargerProfil, profilEnClair, useProfil } from '../lib/store/profil';
import { BoutonsProgramme } from '../components/BoutonsProgramme';
import { Rappels } from '../components/Rappels';
import { FicheCard } from './bibliotheque/parts';
import EssaiCoach from './coach/Essai';

/**
 * Le Coach : une conversation. Tu poses ta question (micro ou clavier), il cherche dans les fiches
 * de l'app, puis répond avec des cartes exercice cliquables et, si tu demandes une séance, une séance
 * à enregistrer en un geste.
 */

function paragraphes(texte: string): string[] {
  return texte
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

type ItemSeance = NonNullable<CoachTour['seance']>['items'][number];

function dosageCourt(i: ItemSeance): string {
  const parts = [
    i.series ? `${i.series} × ${i.repetitions ?? i.duree ?? ''}`.trim() : (i.repetitions ?? i.duree ?? ''),
    i.series && i.repetitions && i.duree ? i.duree : '',
    i.dureeMin ? `${i.dureeMin} min` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

/** Quatre suggestions qui changent chaque jour, pour ne pas toujours voir les mêmes. */
function suggestionsDuJour(n = 4): string[] {
  const jour = Math.floor(Date.now() / 86_400_000);
  return Array.from({ length: n }, (_, k) => QUESTIONS_TYPES[(jour * 7 + k * 5) % QUESTIONS_TYPES.length]!);
}

function Exercice({ fiche, titre, pourquoi }: { fiche: Fiche | undefined; titre: string; pourquoi: string }) {
  return (
    <li className="flex flex-col gap-1.5">
      {fiche ? (
        <FicheCard fiche={fiche} avis={undefined} relecture={false} />
      ) : (
        <span className="rounded-2xl border border-dashed border-line px-3 py-2.5 text-sm text-muted">{titre} (fiche plus disponible)</span>
      )}
      {pourquoi ? <span className="px-1 text-sm leading-snug text-soft">{pourquoi}</span> : null}
      {fiche && fiche.type === 'exercice' ? <BoutonsProgramme fiche={fiche} compact /> : null}
    </li>
  );
}

function SeanceProposee({ tour }: { tour: CoachTour }) {
  const [enCours, setEnCours] = useState(false);
  const seance = tour.seance!;
  const total = seance.items.reduce((s, i) => s + (i.dureeMin ?? 0), 0);

  const enregistrer = async () => {
    const brouillon = seanceDepuisTour(tour);
    if (!brouillon) return;
    setEnCours(true);
    try {
      const creee = await seances.create(brouillon);
      await modifierTour(tour.id, { seanceId: creee.id });
    } catch (err) {
      void log('error', 'coach', 'Séance du Coach non enregistrée', err);
    } finally {
      setEnCours(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4" data-testid="seance-coach">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="m-0 font-display text-lg leading-snug font-semibold">{seance.titre}</h3>
        {total ? <span className="shrink-0 text-sm text-muted">{total} min</span> : null}
      </div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {seance.items.map((i, k) => (
          <li key={`${i.ficheId}-${k}`} className="flex items-baseline gap-3 text-[15px] leading-snug">
            <span className="w-5 shrink-0 text-right text-sm text-muted">{k + 1}.</span>
            <a href={href('bibliotheque', 'fiche', i.ficheId)} className="min-w-0 flex-1 text-text">
              {i.titre}
            </a>
            <span className="shrink-0 text-sm text-muted">{dosageCourt(i)}</span>
          </li>
        ))}
      </ol>
      {tour.seanceId ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-ok">
            <CheckIcon size={16} /> Séance enregistrée
          </span>
          <LinkButton variant="primary" href={href('seance', tour.seanceId)} className="min-h-11">
            Lancer la séance
          </LinkButton>
          <LinkButton href={href('programme')} className="min-h-11">
            Voir dans Programme
          </LinkButton>
        </div>
      ) : (
        <Button variant="primary" onClick={() => void enregistrer()} disabled={enCours}>
          Enregistrer la séance
        </Button>
      )}
    </section>
  );
}

function Echange({ tour, fiches }: { tour: CoachTour; fiches: Map<string, Fiche> }) {
  return (
    <article className="flex flex-col gap-3" data-testid="echange-coach">
      <p className="m-0 max-w-[85%] self-end rounded-2xl rounded-br-md bg-accent-soft px-4 py-2.5 text-[15px] leading-snug whitespace-pre-wrap text-accent-text">
        {tour.question}
      </p>
      <div className="flex flex-col gap-3" data-testid="reponse-coach">
        {tour.sansIA ? (
          <div>
            <Chip tone="info">Réponse sans IA</Chip>
          </div>
        ) : null}
        {paragraphes(tour.reponse).map((p, k) => (
          <p key={k} className="m-0 text-[16px] leading-relaxed">
            {p}
          </p>
        ))}
        {tour.exercices.length ? (
          <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Exercices proposés">
            {tour.exercices.map((e) => (
              <Exercice key={e.ficheId} fiche={fiches.get(e.ficheId)} titre={e.titre} pourquoi={e.pourquoi} />
            ))}
          </ul>
        ) : null}
        {tour.seance ? <SeanceProposee tour={tour} /> : null}
        {tour.relance ? <p className="m-0 text-[15px] leading-relaxed text-accent-ink italic">{tour.relance}</p> : null}
      </div>
    </article>
  );
}

function EnAttente({ question }: { question: string }) {
  return (
    <article className="flex flex-col gap-3" aria-busy="true">
      <p className="m-0 max-w-[85%] self-end rounded-2xl rounded-br-md bg-accent-soft px-4 py-2.5 text-[15px] leading-snug whitespace-pre-wrap text-accent-text">
        {question}
      </p>
      <p className="m-0 flex items-center gap-2 text-[15px] text-muted" role="status">
        <SparkIcon size={18} className="animate-pulse" /> Le Coach cherche dans les fiches…
      </p>
    </article>
  );
}

function Accueil({ onChoisir }: { onChoisir: (q: string) => void }) {
  const profil = useProfil();
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-[17px] leading-relaxed">
        Pose ta question à voix haute ou par écrit. Je cherche dans les fiches de l’app et je te réponds avec des exercices précis.
      </p>
      <div className="flex flex-col gap-2">
        <Eyebrow>Par exemple</Eyebrow>
        {suggestionsDuJour().map((q) => (
          <button
            key={q}
            type="button"
            data-testid="suggestion-coach"
            onClick={() => onChoisir(q)}
            className="rounded-2xl border border-line bg-surface px-4 py-3.5 text-left text-[15px] leading-snug text-text hover:bg-surface-2"
          >
            {q}
          </button>
        ))}
      </div>
      <p className="m-0 text-sm leading-relaxed text-muted">
        Le Coach te connaît ainsi : {profilEnClair(profil).replace(/^Joueur loisir /, '')}{' '}
        <a href={href('reglages', 'profil')} className="font-semibold text-accent-ink underline underline-offset-2">
          Modifier mon profil
        </a>
      </p>
    </div>
  );
}

export default function Coach() {
  const sub = useSubPath();
  return sub[0] === 'essai' ? <EssaiCoach /> : <Conversation />;
}

function Conversation() {
  const etatBase = useBase();
  const base = etatBase.status === 'pret' ? etatBase.base : null;
  const { tours } = useCoach();
  const [enCours, setEnCours] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const champ = useRef<ChampDicteHandle>(null);
  const fin = useRef<HTMLDivElement>(null);
  const annuler = useRef<AbortController | null>(null);

  useEffect(() => {
    void chargerCoach();
    void chargerProfil();
    // #/coach?q=… (depuis la Synthèse) : la question est prête dans le champ, à relire avant d'envoyer.
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('q');
    if (q) {
      champ.current?.remplir(q);
      window.history.replaceState(null, '', href('coach'));
    }
    return () => annuler.current?.abort();
  }, []);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' });
  }, [tours.length, enCours]);

  useEffect(() => {
    if (!confirmer) return;
    const t = setTimeout(() => setConfirmer(false), 4000);
    return () => clearTimeout(t);
  }, [confirmer]);

  // Une fiche se retrouve par son identifiant, ou par un ancien identifiant (fusion de doublons).
  const fiches = useMemo(() => {
    const m = new Map<string, Fiche>();
    for (const f of base?.fiches ?? []) {
      m.set(f.id, f);
      for (const a of f.alias) if (!m.has(a)) m.set(a, f);
    }
    return m;
  }, [base]);

  const demander = async (question: string) => {
    annuler.current?.abort();
    const ctrl = new AbortController();
    annuler.current = ctrl;
    setEnCours(question);
    try {
      await demanderAuCoach(question, base, ctrl.signal);
    } catch (err) {
      void log('error', 'coach', 'Question au Coach perdue', err);
    } finally {
      if (annuler.current === ctrl) setEnCours(null);
    }
  };

  const pasDeFiches = etatBase.status === 'absent' || etatBase.status === 'erreur' || (base !== null && base.fiches.length === 0);

  return (
    <Screen
      title="Coach"
      route="coach"
      footer={
        <ChampDicte
          ref={champ}
          onEnvoyer={(q) => void demander(q)}
          occupe={enCours !== null || etatBase.status === 'chargement'}
          placeholder="Ta question…"
        />
      }
    >
      <Rappels />
      {pasDeFiches ? (
        <Banner tone="warn">Les fiches d’exercices ne sont pas encore là : le Coach répondra avec des conseils généraux, sans cartes exercice.</Banner>
      ) : null}
      {tours.length === 0 && !enCours ? <Accueil onChoisir={(q) => champ.current?.remplir(q)} /> : null}
      <div className={cx('flex flex-col gap-8', tours.length === 0 && !enCours && 'hidden')} aria-live="polite">
        {tours.map((t) => (
          <Echange key={t.id} tour={t} fiches={fiches} />
        ))}
        {enCours ? <EnAttente question={enCours} /> : null}
      </div>
      {tours.length > 0 && !enCours ? (
        <div className="flex justify-center pt-2">
          <Button variant="ghost" className="min-h-11 text-sm" onClick={() => (confirmer ? void effacerConversation().then(() => setConfirmer(false)) : setConfirmer(true))}>
            <TrashIcon size={16} /> {confirmer ? 'Toucher encore pour tout effacer' : 'Effacer la conversation'}
          </Button>
        </div>
      ) : null}
      <div ref={fin} />
    </Screen>
  );
}
