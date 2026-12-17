import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { href, useSubPath } from '../app/router';
import { ChampDicte } from '../components/ChampDicte';
import { PartageRecap } from '../components/PartageRecap';
import { CourbeMental } from '../components/graphes/CourbeMental';
import { FriseSaison, niveau } from '../components/graphes/FriseSaison';
import { AlertIcon, BackIcon, ChevronIcon, SparkIcon } from '../components/icons';
import { Screen } from '../components/Shell';
import { Banner, Button, Card, Chip, cx, Eyebrow, LinkButton, Segmented } from '../components/ui';
import { useAIMode } from '../lib/ai';
import { useBase } from '../lib/base/load';
import { rechercherMots } from '../lib/base/recherche';
import { addDays, isoDay, jourEnClair } from '../lib/data/dates';
import type { Chantier, Note, Seance } from '../lib/data/schemas';
import type { Preuve, Tendance, TrendRow } from '../lib/data/trends';
import { ETIQUETTE_LABELS, LOCUTEUR_LABELS, SUJET_LABELS } from '../lib/data/vocab';
import { saveNote } from '../lib/journal/notes';
import { questionsOf } from '../lib/journal/search';
import { log } from '../lib/log/techlog';
import { creerChantier } from '../lib/programme/store';
import { chantiers, notes as notesStore, seances as seancesStore } from '../lib/store/entities';
import { useLiveQuery } from '../lib/store/live';
import { chargerProfil, useProfil } from '../lib/store/profil';
import {
  bornesMois,
  bornesSemaine,
  calculerSynthese,
  frise,
  lignesRecapSemaine,
  MIN_NOTES_ANALYSEES,
  recap,
  type Recap,
  type SyntheseCalculee,
} from '../lib/synthese/calcul';
import { journalExemple } from '../lib/synthese/exemple';
import { chargerSynthese, dossierSynthese, rediger, useRedaction, useSyntheseGardee, type SyntheseIA } from '../lib/synthese/redaction';
import { FicheCard } from './bibliotheque/parts';

/**
 * La Synthèse : ce que ton journal dit de ton jeu. Les chiffres et les preuves sont calculés sur
 * l'appareil (hors ligne compris) ; l'IA, quand elle est là, les met en mots.
 * #/synthese[/semaine|/mois|/saison], et #/synthese/exemple/… sur un journal d'exemple.
 */

type Vue = 'maintenant' | 'semaine' | 'mois' | 'saison';
const VUES: Array<{ value: Vue; label: string }> = [
  { value: 'maintenant', label: 'Maintenant' },
  { value: 'semaine', label: 'Semaine' },
  { value: 'mois', label: 'Mois' },
  { value: 'saison', label: 'Saison' },
];

const TENDANCE: Record<Tendance, { texte: string; ton: 'ok' | 'danger' | 'neutral' | 'info' }> = {
  progresse: { texte: 'En progrès', ton: 'ok' },
  recule: { texte: 'Recule', ton: 'danger' },
  stable: { texte: 'Stable', ton: 'neutral' },
  nouveau: { texte: 'Nouveau', ton: 'info' },
  'pas-assez': { texte: 'Pas assez de notes', ton: 'neutral' },
};

function questionAuCoach(texte: string): string {
  return `${href('coach')}?q=${encodeURIComponent(texte)}`;
}

function Bloc({ titre, children, id }: { titre: string; children: ReactNode; id?: string }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <h2 id={id} className="m-0 font-display text-xl font-semibold">
        {titre}
      </h2>
      {children}
    </section>
  );
}

function TexteIA({ texte }: { texte: string | undefined }) {
  if (!texte?.trim()) return null;
  return <p className="m-0 text-[15px] leading-relaxed text-soft">{texte}</p>;
}

function Preuves({ preuves, exemple, ouvert = false }: { preuves: Preuve[]; exemple: boolean; ouvert?: boolean }) {
  if (preuves.length === 0) return null;
  return (
    <details className="group" open={ouvert}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-accent-ink">
        <ChevronIcon size={16} className="transition group-open:rotate-90" />
        {preuves.length === 1 ? 'La preuve' : `Les ${preuves.length} preuves`}
      </summary>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 pt-1">
        {preuves.map((p) => (
          <li key={`${p.noteId}-${p.segment}`}>
            {exemple ? (
              <span className="flex flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2">
                <Citation p={p} />
              </span>
            ) : (
              <a href={href('journal', 'note', p.noteId)} className="flex flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2 text-text no-underline hover:brightness-110">
                <Citation p={p} />
              </a>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Citation({ p }: { p: Preuve }) {
  return (
    <>
      <span className="text-[15px] leading-snug">« {p.citation} »</span>
      <span className="text-xs text-muted">
        {jourEnClair(p.day)} · {ETIQUETTE_LABELS[p.etiquette]}
      </span>
    </>
  );
}

function LigneSujet({ row, exemple }: { row: TrendRow; exemple: boolean }) {
  const t = TENDANCE[row.tendance];
  return (
    <li className="flex flex-col gap-1 rounded-2xl border border-line bg-surface px-4 py-3" data-testid={`sujet-${row.sujet}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[16px] font-semibold">{SUJET_LABELS[row.sujet]}</span>
        <Chip tone={t.ton}>{t.texte}</Chip>
      </div>
      <span className="text-sm text-muted">
        {row.current.mentions} mention{row.current.mentions > 1 ? 's' : ''} en 2 semaines · {row.current.positifs ? `${row.current.positifs} réussite${row.current.positifs > 1 ? 's' : ''}` : 'aucune réussite'}
        {row.current.negatifs ? `, ${row.current.negatifs} difficulté${row.current.negatifs > 1 ? 's' : ''}` : ''}
      </span>
      <Preuves preuves={row.preuves} exemple={exemple} />
    </li>
  );
}

// --- Maintenant -------------------------------------------------------------------------------

/** « En faire mon chantier » : le Programme en tire un critère de réussite et des exercices. */
function BoutonChantier({ row, phrase, mesChantiers }: { row: TrendRow; phrase: string; mesChantiers: Chantier[] }) {
  const [enCours, setEnCours] = useState(false);
  const ouvert = mesChantiers.find((c) => c.deletedAt === undefined && c.sujet === row.sujet && c.statut !== 'resolu');
  if (ouvert) {
    return (
      <LinkButton href={href('programme', 'chantiers')} className="min-h-11">
        Voir mon chantier
      </LinkButton>
    );
  }
  const creer = async () => {
    setEnCours(true);
    try {
      await creerChantier(row.sujet, { origine: 'synthese', description: phrase, preuves: row.preuves.map((p) => ({ noteId: p.noteId, segment: p.segment })) });
      window.location.hash = href('programme', 'chantiers');
    } catch (err) {
      void log('error', 'programme', 'Chantier non créé', err);
      setEnCours(false);
    }
  };
  return (
    <Button className="min-h-11" disabled={enCours} onClick={() => void creer()}>
      En faire mon chantier
    </Button>
  );
}

function Priorite({ s, ia, exemple, mesChantiers }: { s: SyntheseCalculee; ia: SyntheseIA | null; exemple: boolean; mesChantiers: Chantier[] }) {
  const row = s.trends.rows.find((r) => r.sujet === s.trends.priorite);
  if (!row || !s.phrasePriorite) {
    return (
      <Card tone="raised">
        <Eyebrow>Ta priorité n°1</Eyebrow>
        <p className="m-0 text-[17px] leading-relaxed">Rien ne ressort comme une difficulté sur les 2 dernières semaines. Continue à noter tes séances : la priorité apparaîtra d’elle-même.</p>
      </Card>
    );
  }
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-accent bg-accent-soft p-4" data-testid="priorite">
      <Eyebrow className="text-accent-text">Ta priorité n°1</Eyebrow>
      <p className="m-0 font-display text-[21px] leading-snug font-semibold">{s.phrasePriorite}</p>
      <TexteIA texte={ia?.priorite} />
      <div className="flex flex-wrap gap-2">
        <LinkButton variant="primary" className="min-h-11" href={questionAuCoach(`Donne-moi des exercices pour travailler mon point faible : ${SUJET_LABELS[row.sujet].toLowerCase()}. ${row.preuves[0] ? `Dans mon journal : « ${row.preuves[0].citation} »` : ''}`.trim())}>
          Des exercices pour ça
        </LinkButton>
        {!exemple ? <BoutonChantier row={row} phrase={s.phrasePriorite} mesChantiers={mesChantiers} /> : null}
      </div>
      <Preuves preuves={row.preuves} exemple={exemple} />
    </section>
  );
}

function QuestionsOuvertes({ notes, exemple }: { notes: Note[]; exemple: boolean }) {
  const etat = useBase();
  const fiches = etat.status === 'pret' ? etat.base.fiches : [];
  const ouvertes = questionsOf(notes).open.slice(0, 5);
  if (ouvertes.length === 0) return null;
  return (
    <Bloc titre="Tes questions ouvertes">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {ouvertes.map((q) => {
          const fiche = rechercherMots(fiches, q.segment.citation).fiches[0];
          return (
            <li key={`${q.note.id}-${q.index}`} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4" data-testid="question-ouverte">
              <span className="text-[15px] leading-snug font-semibold">« {q.segment.citation} »</span>
              <span className="text-xs text-muted">{jourEnClair(q.note.day)}</span>
              {fiche ? (
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-soft">Une fiche qui y répond peut-être :</span>
                  <FicheCard fiche={fiche} avis={undefined} relecture={false} />
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <LinkButton href={questionAuCoach(q.segment.citation)} className="min-h-11">
                  Demander au Coach
                </LinkButton>
                {!exemple ? (
                  <LinkButton variant="ghost" href={href('journal', 'note', q.note.id)} className="min-h-11">
                    La note
                  </LinkButton>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Bloc>
  );
}

function Sante({ s, ia }: { s: SyntheseCalculee; ia: SyntheseIA | null }) {
  const { douleurs, fatigue, charge } = s.sante;
  const rien = douleurs.length === 0 && fatigue.actuelle === null && charge.cetteSemaine === 0 && charge.moyenneAvant === 0;
  if (rien) return null;
  return (
    <Bloc titre="Physique et santé">
      <TexteIA texte={ia?.sante} />
      {douleurs.map((d) => (
        <div key={d.zone} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface px-4 py-3" data-testid="douleur">
          <span className="text-[15px] font-semibold first-letter:uppercase">{d.zone}</span>
          <span className="text-sm text-muted">
            {d.fois} fois en 4 semaines, jusqu’à {d.intensiteMax}/10, la dernière {jourEnClair(d.derniere)}
          </span>
          {d.voirUnPro ? (
            <Banner tone="danger" icon={<AlertIcon size={18} />}>
              Elle revient souvent ou elle est forte : parles-en à un professionnel de santé avant de forcer.
            </Banner>
          ) : d.revient ? (
            <Banner tone="warn" icon={<AlertIcon size={18} />}>
              Elle revient : surveille-la, et échauffe bien cette zone.
            </Banner>
          ) : null}
        </div>
      ))}
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px] text-soft">
        {fatigue.actuelle !== null ? (
          <li>
            Fatigue moyenne : {fatigue.actuelle.toLocaleString('fr-FR')}/5{fatigue.avant !== null ? ` (${fatigue.avant.toLocaleString('fr-FR')}/5 les 2 semaines d’avant)` : ''}
          </li>
        ) : null}
        <li>
          {charge.cetteSemaine} jour{charge.cetteSemaine > 1 ? 's' : ''} de volley ou de séance cette semaine ({charge.moyenneAvant.toLocaleString('fr-FR')} en moyenne avant)
          {charge.lourde ? ' : semaine chargée, pense à récupérer.' : '.'}
        </li>
      </ul>
    </Bloc>
  );
}

function Mental({ s, ia, exemple }: { s: SyntheseCalculee; ia: SyntheseIA | null; exemple: boolean }) {
  const m = s.mental;
  if (m.serie.length === 0 && m.difficultes.length === 0) return null;
  const fmt = (v: number | null) => (v === null ? '–' : v.toLocaleString('fr-FR'));
  return (
    <Bloc titre="Mental">
      <TexteIA texte={ia?.mental} />
      {m.confiance.actuelle !== null || m.humeur.actuelle !== null ? (
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ['Confiance', m.confiance],
              ['Humeur', m.humeur],
            ] as const
          ).map(([nom, v]) => (
            <div key={nom} className="flex flex-col gap-0.5 rounded-2xl bg-surface-2 px-4 py-3">
              <span className="text-sm text-muted">{nom}</span>
              <span className="font-display text-2xl font-bold">{fmt(v.actuelle)}/5</span>
              <span className="text-xs text-muted">2 semaines d’avant : {fmt(v.avant)}/5</span>
            </div>
          ))}
        </div>
      ) : null}
      {m.serie.length > 1 ? <CourbeMental serie={m.serie} /> : null}
      {m.difficultes.length ? (
        <>
          <span className="text-sm font-semibold text-soft">Ce que tu notes de difficile sur le mental</span>
          <Preuves preuves={m.difficultes} exemple={exemple} ouvert />
        </>
      ) : null}
    </Bloc>
  );
}

function Dialogue() {
  const [envoye, setEnvoye] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const garder = async (texte: string) => {
    setOccupe(true);
    try {
      await saveNote({ kind: 'rapide', day: isoDay(), text: texte });
      setEnvoye(true);
    } catch (err) {
      void log('error', 'synthese', 'Précision non gardée', err);
    } finally {
      setOccupe(false);
    }
  };
  return (
    <Card>
      <span className="text-[16px] font-semibold">Pas d’accord, ou quelque chose à préciser ?</span>
      <span className="text-sm leading-snug text-muted">Dis-le comme tu le dirais à ton entraîneur (« La réception va mieux depuis mardi »). C’est ajouté à ton journal, et la Synthèse en tient compte.</span>
      <ChampDicte
        onEnvoyer={(t) => void garder(t)}
        occupe={occupe}
        placeholder="Ta précision…"
        label="Ta précision sur la Synthèse"
        testId="precision-synthese"
        bouton="Ajouter"
        pleineLargeur={false}
      />
      {envoye ? (
        <p role="status" className="m-0 text-sm font-semibold text-ok">
          Ajouté à ton journal. La Synthèse se met à jour dès que la note est analysée.
        </p>
      ) : null}
    </Card>
  );
}

function VueMaintenant({ s, notes, ia, exemple, mesChantiers }: { s: SyntheseCalculee; notes: Note[]; ia: SyntheseIA | null; exemple: boolean; mesChantiers: Chantier[] }) {
  const forces = s.trends.forces.map((f) => s.trends.rows.find((r) => r.sujet === f)!);
  const aTravailler = s.trends.aTravailler.filter((x) => x !== s.trends.priorite).map((f) => s.trends.rows.find((r) => r.sujet === f)!);
  const autres = s.trends.rows.filter((r) => r.current.mentions > 0 && !s.trends.forces.includes(r.sujet) && !s.trends.aTravailler.includes(r.sujet) && r.sujet !== 'autre');
  return (
    <>
      <Priorite s={s} ia={ia} exemple={exemple} mesChantiers={mesChantiers} />
      {forces.length ? (
        <Bloc titre="Tes forces">
          <TexteIA texte={ia?.forces} />
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {forces.map((r) => (
              <LigneSujet key={r.sujet} row={r} exemple={exemple} />
            ))}
          </ul>
        </Bloc>
      ) : null}
      {aTravailler.length ? (
        <Bloc titre="Aussi à travailler">
          <TexteIA texte={ia?.aTravailler} />
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {aTravailler.map((r) => (
              <LigneSujet key={r.sujet} row={r} exemple={exemple} />
            ))}
          </ul>
        </Bloc>
      ) : null}
      {autres.length ? (
        <p className="m-0 text-sm leading-relaxed text-muted">
          Aussi dans ton journal, sans tendance nette pour l’instant :{' '}
          {autres.map((r) => `${SUJET_LABELS[r.sujet].toLowerCase()} (${r.current.mentions})`).join(', ')}.
        </p>
      ) : null}
      {s.dits.length ? (
        <Bloc titre="Ce qu’on te dit">
          <TexteIA texte={ia?.ceQuOnTeDit} />
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {s.dits.slice(0, 5).map((d) => (
              <li key={d.sujet} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface px-4 py-3" data-testid="ce-quon-te-dit">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[16px] font-semibold">{SUJET_LABELS[d.sujet]}</span>
                  {d.plusieurs ? <Chip tone="accent">Dit par plusieurs</Chip> : null}
                  {d.tuLeDisAussi ? <Chip tone="info">Tu le notes aussi</Chip> : null}
                </div>
                <span className="text-sm text-muted">{d.locuteurs.map((l) => LOCUTEUR_LABELS[l]).join(', ')}</span>
                <Preuves preuves={d.preuves} exemple={exemple} />
              </li>
            ))}
          </ul>
        </Bloc>
      ) : null}
      <QuestionsOuvertes notes={notes} exemple={exemple} />
      <Sante s={s} ia={ia} />
      <Mental s={s} ia={ia} exemple={exemple} />
      {!exemple ? <Dialogue /> : null}
    </>
  );
}

// --- Semaine, mois, saison --------------------------------------------------------------------

function Navigation({ libelle, avant, apres, peutAvancer }: { libelle: string; avant: () => void; apres: () => void; peutAvancer: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <button type="button" aria-label="Période précédente" onClick={avant} className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface">
        <BackIcon size={18} />
      </button>
      <span className="text-center text-[15px] font-semibold first-letter:uppercase" data-testid="periode">
        {libelle}
      </span>
      <button
        type="button"
        aria-label="Période suivante"
        onClick={apres}
        disabled={!peutAvancer}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface disabled:opacity-30"
      >
        <ChevronIcon size={18} />
      </button>
    </div>
  );
}

function Tuiles({ r }: { r: Recap }) {
  const tuiles: Array<[string, string, string]> = [
    ['Notes', String(r.notes), ''],
    ['Jours de volley', String(r.seances), ''],
    ['Matchs', String(r.matchs.joues), r.matchs.joues ? `${r.matchs.victoires} gagné${r.matchs.victoires > 1 ? 's' : ''}` : ''],
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {tuiles.map(([nom, v, detail]) => (
        <div key={nom} className="flex flex-col gap-0.5 rounded-2xl bg-surface-2 px-3 py-3">
          <span className="text-xs text-muted">{nom}</span>
          <span className="font-display text-xl font-bold">{v}</span>
          {detail ? <span className="text-xs text-muted">{detail}</span> : null}
        </div>
      ))}
    </div>
  );
}

function Lignes({ lignes, ia }: { lignes: string[]; ia: boolean }) {
  return (
    <Card>
      {ia ? (
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <SparkIcon size={14} /> Rédigé par l’IA à partir de tes chiffres
        </span>
      ) : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="recap">
        {lignes.map((l) => (
          <li key={l} className="text-[15px] leading-relaxed">
            {l}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function VueSemaine({ notes, seances, today, ia }: { notes: Note[]; seances: Seance[]; today: string; ia: SyntheseIA | null }) {
  const [decalage, setDecalage] = useState(0);
  const jour = addDays(today, -7 * decalage);
  const [du, au] = bornesSemaine(jour);
  const r = recap(notes, seances, du, au, today);
  const fmt = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const lignesIA = decalage === 0 && ia?.semaine.length ? ia.semaine.slice(0, 5) : null;
  return (
    <>
      <Navigation libelle={decalage === 0 ? 'Cette semaine' : `Semaine du ${fmt(du)} au ${fmt(au)}`} avant={() => setDecalage((d) => d + 1)} apres={() => setDecalage((d) => Math.max(0, d - 1))} peutAvancer={decalage > 0} />
      <Tuiles r={r} />
      <Lignes lignes={lignesIA ?? lignesRecapSemaine(r)} ia={Boolean(lignesIA)} />
      {r.notes > 0 ? <PartageRecap r={r} periode="semaine" /> : null}
    </>
  );
}

function VueMois({ notes, seances, today, resolus }: { notes: Note[]; seances: Seance[]; today: string; resolus: Chantier[] }) {
  const [decalage, setDecalage] = useState(0);
  const [y, m] = today.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 - decalage, 1));
  const premier = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const [du, au] = bornesMois(premier);
  const r = recap(notes, seances, du, au, today);
  const nom = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
  const resolusDuMois = resolus.filter((c) => c.resoluLe && isoDay(c.resoluLe) >= du && isoDay(c.resoluLe) <= au);
  return (
    <>
      <Navigation libelle={nom} avant={() => setDecalage((x) => x + 1)} apres={() => setDecalage((x) => Math.max(0, x - 1))} peutAvancer={decalage > 0} />
      <Tuiles r={r} />
      <Lignes lignes={lignesRecapSemaine(r, 'mois')} ia={false} />
      {r.notes > 0 ? <PartageRecap r={r} periode="mois" /> : null}
      {r.evolution.length ? (
        <Bloc titre="Progression par sujet">
          <p className="m-0 text-sm text-muted">Le mois d’avant, puis ce mois-ci : bleu quand c’est plutôt réussi, rouge quand c’est plutôt difficile.</p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {r.evolution.map((e) => {
              const a = niveau(e.avant);
              const b = niveau(e.apres);
              return (
                <li key={e.sujet} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5" data-testid={`evolution-${e.sujet}`}>
                  <span className="min-w-0 flex-1 text-[15px]">{SUJET_LABELS[e.sujet]}</span>
                  <span className="flex items-center gap-1.5 text-xs">
                    <span className="flex h-7 min-w-14 items-center justify-center rounded px-1.5" style={{ background: a.fond, color: a.encre, outline: e.avant === null ? '1px dashed var(--vt-line)' : 'none' }}>
                      {e.avant === null ? '–' : a.mot}
                    </span>
                    <ChevronIcon size={14} className="text-muted" />
                    <span className="flex h-7 min-w-14 items-center justify-center rounded px-1.5 font-semibold" style={{ background: b.fond, color: b.encre }}>
                      {b.mot}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Bloc>
      ) : null}
      <Bloc titre="Chantiers résolus">
        {resolusDuMois.length ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {resolusDuMois.map((c) => (
              <li key={c.id} className="rounded-xl bg-ok-soft px-3 py-2.5 text-[15px] text-ok">
                {c.titre}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-muted">Aucun chantier résolu ce mois-là.</p>
        )}
      </Bloc>
    </>
  );
}

function VueSaison({ notes, today }: { notes: Note[]; today: string }) {
  const f = frise(notes, today, 6);
  return (
    <>
      <p className="m-0 text-[15px] leading-relaxed text-soft">Les 6 derniers mois, sujet par sujet : touche une case pour son détail.</p>
      {f.lignes.length ? <FriseSaison mois={f.mois} lignes={f.lignes} /> : <p className="m-0 text-muted">Pas encore de notes analysées sur cette période.</p>}
    </>
  );
}

// --- L'écran ----------------------------------------------------------------------------------

function Vide({ analysees, enAttente }: { analysees: number; enAttente: number }) {
  return (
    <Card tone="raised">
      <Eyebrow>Ta Synthèse se remplit avec ton journal</Eyebrow>
      <p className="m-0 text-[17px] leading-relaxed">
        Elle a besoin d’au moins {MIN_NOTES_ANALYSEES} notes analysées pour dire quelque chose de juste. Tu en as {analysees}
        {enAttente ? `, et ${enAttente} en attente d’analyse` : ''}.
      </p>
      <div className="flex flex-wrap gap-2">
        <LinkButton variant="primary" href={href('journal', 'nouvelle', 'bilan')}>
          Faire un bilan de séance
        </LinkButton>
        <LinkButton href={href('synthese', 'exemple')}>Voir un exemple</LinkButton>
      </div>
    </Card>
  );
}

export default function Synthese() {
  const sub = useSubPath();
  const exemple = sub[0] === 'exemple';
  const vue = ((exemple ? sub[1] : sub[0]) ?? 'maintenant') as Vue;
  const vueSure: Vue = VUES.some((v) => v.value === vue) ? vue : 'maintenant';
  const mesNotes = useLiveQuery(() => notesStore.all(), []);
  const mesSeances = useLiveQuery(() => seancesStore.all(), []);
  const mesChantiers = useLiveQuery(() => chantiers.all(), []);
  const profil = useProfil();
  const gardee = useSyntheseGardee();
  const redaction = useRedaction();
  const mode = useAIMode();
  const [now] = useState(() => Date.now());

  const notes = useMemo(() => (exemple ? journalExemple(now) : (mesNotes ?? [])), [exemple, mesNotes, now]);
  const seances = exemple ? [] : (mesSeances ?? []);
  const s = useMemo(() => calculerSynthese(notes, seances, now), [notes, seances, now]);
  const assez = s.analysees >= MIN_NOTES_ANALYSEES;
  const dossier = useMemo(() => (assez && !exemple ? dossierSynthese(s, profil) : null), [assez, exemple, s, profil]);

  useEffect(() => {
    void chargerProfil();
    void chargerSynthese();
  }, []);

  // La rédaction se refait toute seule quand le journal a changé (et que l'IA est là).
  useEffect(() => {
    if (dossier && mode.level !== 'degrade') void rediger(dossier);
  }, [dossier, mode.level]);

  const ia = !exemple && gardee ? gardee.texte : null;
  const changerVue = (v: Vue) => {
    const chemin = [...(exemple ? ['exemple'] : []), ...(v === 'maintenant' ? [] : [v])];
    window.location.hash = href('synthese', ...chemin);
  };
  const charge = !exemple && (mesNotes === undefined || mesSeances === undefined);

  return (
    <Screen title="Synthèse" route="synthese" {...(exemple ? { subtitle: 'Exemple sur un journal fictif' } : {})}>
      {exemple ? (
        <Banner
          tone="info"
          action={
            <a href={href('synthese')} className="shrink-0 font-semibold text-info-text underline">
              Ma Synthèse
            </a>
          }
        >
          Exemple : 4 semaines d’un joueur fictif. Rien n’est ajouté à ton journal.
        </Banner>
      ) : null}
      {charge ? null : !assez && !exemple ? (
        <Vide analysees={s.analysees} enAttente={s.enAttente} />
      ) : (
        <>
          <Segmented label="Période" value={vueSure} options={VUES} onChange={changerVue} />
          {!exemple && redaction.status === 'en-cours' ? (
            <p role="status" className="m-0 flex items-center gap-2 text-sm text-muted">
              <SparkIcon size={16} className="animate-pulse" /> L’IA met la synthèse en mots…
            </p>
          ) : null}
          {!exemple && redaction.status === 'erreur' && vueSure === 'maintenant' ? (
            <p className="m-0 text-sm text-muted">Rédaction par l’IA impossible pour l’instant ({redaction.message}). Les chiffres et les preuves restent justes.</p>
          ) : null}
          <div className={cx('flex flex-col gap-6')}>
            {vueSure === 'maintenant' ? <VueMaintenant s={s} notes={notes} ia={ia} exemple={exemple} mesChantiers={mesChantiers ?? []} /> : null}
            {vueSure === 'semaine' ? <VueSemaine notes={notes} seances={seances} today={s.today} ia={ia} /> : null}
            {vueSure === 'mois' ? <VueMois notes={notes} seances={seances} today={s.today} resolus={exemple ? [] : (mesChantiers ?? [])} /> : null}
            {vueSure === 'saison' ? <VueSaison notes={notes} today={s.today} /> : null}
          </div>
          {s.enAttente && !exemple ? (
            <p className="m-0 text-sm text-muted">
              Notes en attente d’analyse : {s.enAttente}. Elles compteront dès que l’IA les aura lues.
            </p>
          ) : null}
        </>
      )}
    </Screen>
  );
}
