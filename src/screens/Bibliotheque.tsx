import { useEffect, useMemo, useState } from 'react';
import { href, useSubPath } from '../app/router';
import { AlertIcon, CheckIcon, ChevronIcon, CopyIcon, InfoIcon, SearchIcon } from '../components/icons';
import { Screen } from '../components/Shell';
import { Banner, Button, Card, cx, inputClass } from '../components/ui';
import { DOMAINE_COURT, DOMAINE_LABELS } from '../lib/base/labels';
import { useBase, type BaseLue } from '../lib/base/load';
import type { PackLu } from '../lib/base/pack';
import { rechercherMots, rechercherSens, type EtatSens } from '../lib/base/recherche';
import { useOnline } from '../lib/platform/online';
import { secretsStore } from '../lib/store/secrets';
import { avisActuel, chargerRelecture, progression, rapportRelecture, useRelecture, type Relecture } from '../lib/base/relecture';
import { DOMAINES, type Fiche } from '../lib/data/schemas';
import { observable, useObservable } from '../lib/store/observable';
import { FicheDetail } from './bibliotheque/FicheDetail';
import { GestesEcran, LiensOutils, TerrainEcran } from './bibliotheque/Outils';
import { GaleriePlacements, PlacementEcran } from './bibliotheque/Placements';
import { estFormat, placement } from '../lib/visuels/placements';
import { correspond, FicheCard } from './bibliotheque/parts';
import { ToggleChip } from './journal/parts';

/**
 * Bibliothèque : toutes les fiches de la base (un pack par domaine), avec la recherche par les mots
 * (hors ligne compris) et par le sens (en ligne, avec ta clé Gemini). Le jeu de validation (une
 * cinquantaine de fiches à relire avant la génération complète) reste à part, sous
 * #/bibliotheque/validation ; tant que la base complète n'existe pas, c'est lui qui s'affiche.
 */

type Domaine = Fiche['domaine'];
type FiltreStatut = 'toutes' | 'a-relire' | 'a-revoir';

interface Filtres {
  domaine: Domaine | 'tous';
  statut: FiltreStatut;
  recherche: string;
}

/** Les filtres restent quand on ouvre une fiche puis qu'on revient à la liste. */
const filtresStore = observable<Filtres>({ domaine: 'tous', statut: 'toutes', recherche: '' });
/** Ordre de la liste affichée : le bouton « Fiche suivante » le suit. */
let ordreAffiche: string[] = [];

function filtrer(pack: PackLu, relecture: Relecture, filtres: Filtres): Fiche[] {
  return pack.fiches.filter((f) => {
    if (filtres.domaine !== 'tous' && f.domaine !== filtres.domaine) return false;
    const avis = avisActuel(relecture, f);
    if (filtres.statut === 'a-relire' && avis) return false;
    if (filtres.statut === 'a-revoir' && avis?.avis !== 'a-revoir') return false;
    return correspond(f, filtres.recherche);
  });
}

function CopierAvis({ pack, relecture }: { pack: PackLu; relecture: Relecture }) {
  const [etat, setEtat] = useState<'repos' | 'copie' | 'manuel'>('repos');
  const texte = rapportRelecture(pack, relecture);
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texte);
      setEtat('copie');
    } catch {
      setEtat('manuel');
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <Button variant="primary" onClick={() => void copier()}>
        <CopyIcon size={18} /> Copier mon avis
      </Button>
      {etat === 'copie' ? (
        <p role="status" className="m-0 text-sm text-ok">
          Copié. Colle-le dans la conversation avec Claude.
        </p>
      ) : null}
      {etat === 'manuel' ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm text-soft">La copie automatique est bloquée : sélectionne ce texte et copie-le.</span>
          <textarea readOnly value={texte} rows={8} className={cx(inputClass, 'h-auto py-3 text-sm')} onFocus={(e) => e.target.select()} />
        </label>
      ) : null}
    </div>
  );
}

function BandeauValidation({ pack, relecture }: { pack: PackLu; relecture: Relecture }) {
  const p = progression(pack, relecture);
  const fini = p.relues === p.total;
  return (
    <Card tone="raised">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[17px] font-semibold">Jeu de validation à relire</h2>
        <p className="m-0 text-sm leading-snug text-soft">
          Ces fiches ont été rédigées automatiquement par l’IA gratuite. Pour chacune, dis si elle est juste ou à revoir : tes
          remarques servent à régler les consignes avant de générer toute la base.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold" data-testid="progression">
            {p.relues} / {p.total} relues
          </span>
          <span className="text-muted">
            {p.justes} justes · {p.aRevoir} à revoir
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface" aria-hidden="true">
          <div className="h-full rounded-full bg-accent" style={{ width: `${p.total ? (p.relues / p.total) * 100 : 0}%` }} />
        </div>
      </div>
      {p.relues > 0 ? <CopierAvis pack={pack} relecture={relecture} /> : null}
      {fini ? (
        <p className="m-0 flex items-center gap-2 text-sm text-ok">
          <CheckIcon size={18} /> Tout est relu. Copie ton avis et envoie-le-moi.
        </p>
      ) : null}
    </Card>
  );
}

function ListeValidation({ pack, chemin }: { pack: PackLu; chemin: string[] }) {
  const relecture = useRelecture();
  const filtres = useObservable(filtresStore);
  const set = (patch: Partial<Filtres>) => filtresStore.set((f) => ({ ...f, ...patch }));
  const liste = useMemo(() => filtrer(pack, relecture, filtres), [pack, relecture, filtres]);
  const enValidation = pack.lot === 'validation';
  useEffect(() => {
    ordreAffiche = liste.map((f) => f.id);
  }, [liste]);

  const parDomaine = DOMAINES.map((d) => ({ domaine: d, fiches: liste.filter((f) => f.domaine === d) })).filter((g) => g.fiches.length > 0);

  return (
    <Screen
      title={chemin.length ? 'Jeu de validation' : 'Bibliothèque'}
      subtitle={`${pack.fiches.length} fiches`}
      route="bibliotheque"
      back
      {...(chemin.length ? { onBack: () => window.location.assign(href('bibliotheque')) } : {})}
      showAI={false}
    >
      {chemin.length === 0 ? <LiensOutils /> : null}
      {enValidation ? <BandeauValidation pack={pack} relecture={relecture} /> : null}
      {pack.ecartees > 0 ? (
        <Banner tone="warn" icon={<AlertIcon size={20} />}>
          {pack.ecartees} fiche(s) abîmée(s) ont été écartées.
        </Banner>
      ) : null}

      <div className="relative">
        <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          aria-label="Chercher une fiche"
          placeholder="Chercher : manchette, épaule, élastique…"
          value={filtres.recherche}
          onChange={(e) => set({ recherche: e.target.value })}
          className={cx(inputClass, 'pl-11')}
        />
      </div>
      <div className="vt-noscroll -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Filtrer par domaine">
        <ToggleChip pressed={filtres.domaine === 'tous'} onClick={() => set({ domaine: 'tous' })}>
          Toutes
        </ToggleChip>
        {DOMAINES.map((d) => (
          <ToggleChip key={d} pressed={filtres.domaine === d} onClick={() => set({ domaine: d })}>
            {DOMAINE_COURT[d]}
          </ToggleChip>
        ))}
      </div>
      {enValidation ? (
        <div className="flex gap-2" role="group" aria-label="Filtrer par relecture">
          {(
            [
              ['toutes', 'Tous les avis'],
              ['a-relire', 'À relire'],
              ['a-revoir', 'À revoir'],
            ] as const
          ).map(([v, label]) => (
            <ToggleChip key={v} pressed={filtres.statut === v} onClick={() => set({ statut: v })}>
              {label}
            </ToggleChip>
          ))}
        </div>
      ) : null}

      {liste.length === 0 ? <p className="m-0 py-6 text-center text-muted">Aucune fiche ne correspond.</p> : null}
      {parDomaine.map((g) => (
        <section key={g.domaine} className="flex flex-col gap-2" aria-label={DOMAINE_LABELS[g.domaine]}>
          <h2 className="m-0 mt-1 text-xs font-semibold tracking-[0.06em] text-muted uppercase">
            {DOMAINE_LABELS[g.domaine]} · {g.fiches.length}
          </h2>
          {g.fiches.map((f) => (
            <FicheCard key={f.id} fiche={f} avis={avisActuel(relecture, f)} relecture={enValidation} chemin={chemin} />
          ))}
        </section>
      ))}
    </Screen>
  );
}

function PasEncore() {
  return (
    <Screen title="Bibliothèque" route="bibliotheque" back showAI={false}>
      <LiensOutils />
      <Card>
        <h2 className="m-0 text-[17px] font-semibold">Les premières fiches arrivent bientôt</h2>
        <p className="m-0 text-[15px] leading-relaxed text-soft">
          Un premier lot d’une cinquantaine de fiches (gestes, placement, renfo, détente, prévention, mental et règles) est en
          préparation. Il apparaîtra ici pour que tu le relises, avant de générer toute la base.
        </p>
      </Card>
    </Screen>
  );
}

// --- Base complète ---------------------------------------------------------------------------

interface FiltresBase {
  domaine: Domaine | 'tous';
  maison: boolean;
  ballon: boolean;
  recherche: string;
}

const filtresBaseStore = observable<FiltresBase>({ domaine: 'tous', maison: false, ballon: false, recherche: '' });
const PAR_PAGE = 40;
const APERCU = 6;

type Sens = EtatSens | { status: 'en-cours' };

/** Recherche par le sens, lancée un instant après la dernière frappe. */
function useRechercheSens(base: BaseLue, recherche: string, fiches: Fiche[]): Sens {
  const enLigne = useOnline();
  const cle = useObservable(secretsStore).keys.gemini.state;
  const [etat, setEtat] = useState<Sens>({ status: 'inactif' });
  useEffect(() => {
    const requete = recherche.trim();
    if (requete.length < 3 || base.vecteurs.length === 0) {
      setEtat({ status: 'inactif' });
      return;
    }
    if (!enLigne) {
      setEtat({ status: 'hors-ligne' });
      return;
    }
    const controle = new AbortController();
    setEtat({ status: 'en-cours' });
    const minuteur = setTimeout(() => {
      void rechercherSens({ fiches, lots: base.vecteurs, requete, signal: controle.signal }).then((e) => {
        if (!controle.signal.aborted) setEtat(e);
      });
    }, 700);
    return () => {
      clearTimeout(minuteur);
      controle.abort();
    };
  }, [base.vecteurs, recherche, fiches, enLigne, cle]);
  return etat;
}

function filtrerBase(fiches: Fiche[], f: FiltresBase): Fiche[] {
  return fiches.filter(
    (x) => (f.domaine === 'tous' || x.domaine === f.domaine) && (!f.maison || x.lieux.includes('maison')) && (!f.ballon || x.avecBallon),
  );
}

function ResultatsSens({ sens, dejaMontrees }: { sens: Sens; dejaMontrees: Set<string> }) {
  if (sens.status === 'inactif' || sens.status === 'indisponible') return null;
  const note = (texte: React.ReactNode) => <p className="m-0 text-sm text-muted">{texte}</p>;
  let contenu: React.ReactNode;
  if (sens.status === 'en-cours') contenu = note('Recherche par le sens…');
  else if (sens.status === 'hors-ligne') contenu = note('Hors ligne : recherche par les mots seulement.');
  else if (sens.status === 'sans-cle')
    contenu = note(
      <>
        Pour chercher aussi par le sens, ajoute ta clé Gemini dans les{' '}
        <a href={href('reglages')} className="font-semibold text-accent-text underline">
          réglages
        </a>
        .
      </>,
    );
  else if (sens.status === 'erreur') contenu = note(`Recherche par le sens impossible pour le moment (${sens.message}).`);
  else {
    const autres = sens.resultats.filter((r) => !dejaMontrees.has(r.fiche.id));
    if (autres.length === 0) return null;
    contenu = autres.map((r) => <FicheCard key={r.fiche.id} fiche={r.fiche} avis={undefined} relecture={false} />);
  }
  return (
    <section className="flex flex-col gap-2" aria-label="Par le sens" data-testid="resultats-sens">
      <h2 className="m-0 mt-1 text-xs font-semibold tracking-[0.06em] text-muted uppercase">Proches par le sens</h2>
      {contenu}
    </section>
  );
}

function BandeauRelecture({ pack }: { pack: PackLu }) {
  const relecture = useRelecture();
  const p = progression(pack, relecture);
  if (p.total === 0) return null;
  return (
    <a
      href={href('bibliotheque', 'validation')}
      className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-text no-underline hover:bg-surface-2/60"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">Jeu de validation</span>
        <span className="text-[13px] text-muted">
          {p.relues} / {p.total} fiches relues
        </span>
      </span>
      <ChevronIcon size={20} className="text-faint" />
    </a>
  );
}

function ListeBase({ base }: { base: BaseLue }) {
  const filtres = useObservable(filtresBaseStore);
  const set = (patch: Partial<FiltresBase>) => {
    filtresBaseStore.set((f) => ({ ...f, ...patch }));
    setPages(1);
  };
  const [pages, setPages] = useState(1);
  const filtrees = useMemo(() => filtrerBase(base.fiches, filtres), [base.fiches, filtres]);
  const mots = useMemo(() => rechercherMots(filtrees, filtres.recherche), [filtrees, filtres.recherche]);
  const sens = useRechercheSens(base, filtres.recherche, filtrees);
  const cherche = filtres.recherche.trim().length > 0;
  const montrees = mots.fiches.slice(0, pages * PAR_PAGE);
  useEffect(() => {
    ordreAffiche = montrees.map((f) => f.id);
  }, [montrees]);

  const groupes = DOMAINES.map((d) => ({ domaine: d, fiches: filtrees.filter((f) => f.domaine === d) })).filter((g) => g.fiches.length > 0);

  return (
    <Screen title="Bibliothèque" subtitle={`${base.fiches.length} fiches`} route="bibliotheque" back showAI={false}>
      <LiensOutils />
      {base.validation ? <BandeauRelecture pack={base.validation} /> : null}
      {base.ecartees > 0 ? (
        <Banner tone="warn" icon={<AlertIcon size={20} />}>
          {base.ecartees} fiche(s) abîmée(s) ont été écartées.
        </Banner>
      ) : null}

      <div className="relative">
        <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          aria-label="Chercher une fiche"
          placeholder="Chercher : manchette, épaule, mal aux genoux…"
          value={filtres.recherche}
          onChange={(e) => set({ recherche: e.target.value })}
          className={cx(inputClass, 'pl-11')}
        />
      </div>
      <div className="vt-noscroll -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Filtrer par domaine">
        <ToggleChip pressed={filtres.domaine === 'tous'} onClick={() => set({ domaine: 'tous' })}>
          Toutes
        </ToggleChip>
        {DOMAINES.map((d) => (
          <ToggleChip key={d} pressed={filtres.domaine === d} onClick={() => set({ domaine: d })}>
            {DOMAINE_COURT[d]}
          </ToggleChip>
        ))}
      </div>
      <div className="flex gap-2" role="group" aria-label="Autres filtres">
        <ToggleChip pressed={filtres.maison} onClick={() => set({ maison: !filtres.maison })}>
          À la maison
        </ToggleChip>
        <ToggleChip pressed={filtres.ballon} onClick={() => set({ ballon: !filtres.ballon })}>
          Avec ballon
        </ToggleChip>
      </div>

      {cherche || filtres.domaine !== 'tous' ? (
        <>
          {cherche ? (
            <p className="m-0 text-sm text-muted" role="status">
              {mots.fiches.length === 0
                ? 'Aucune fiche ne contient ces mots.'
                : mots.partiel
                  ? 'Aucune fiche ne contient tous ces mots : voici celles qui en contiennent le plus.'
                  : `${mots.fiches.length} fiche(s) trouvée(s).`}
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            {montrees.map((f) => (
              <FicheCard key={f.id} fiche={f} avis={undefined} relecture={false} />
            ))}
          </div>
          {mots.fiches.length > montrees.length ? (
            <Button onClick={() => setPages((p) => p + 1)}>Afficher plus ({mots.fiches.length - montrees.length} restantes)</Button>
          ) : null}
          {cherche ? <ResultatsSens sens={sens} dejaMontrees={new Set(montrees.map((f) => f.id))} /> : null}
        </>
      ) : (
        groupes.map((g) => (
          <section key={g.domaine} className="flex flex-col gap-2" aria-label={DOMAINE_LABELS[g.domaine]}>
            <h2 className="m-0 mt-1 text-xs font-semibold tracking-[0.06em] text-muted uppercase">
              {DOMAINE_LABELS[g.domaine]} · {g.fiches.length}
            </h2>
            {g.fiches.slice(0, APERCU).map((f) => (
              <FicheCard key={f.id} fiche={f} avis={undefined} relecture={false} />
            ))}
            {g.fiches.length > APERCU ? (
              <Button variant="ghost" onClick={() => set({ domaine: g.domaine })}>
                Voir les {g.fiches.length} fiches
              </Button>
            ) : null}
          </section>
        ))
      )}
    </Screen>
  );
}

export default function Bibliotheque() {
  const sub = useSubPath();
  const etat = useBase();
  useEffect(() => {
    void chargerRelecture();
  }, []);

  if (sub[0] === 'terrain') return <TerrainEcran />;
  if (sub[0] === 'gestes') return <GestesEcran />;
  if (sub[0] === 'placements') {
    if (sub[1] && placement(sub[1])) return <PlacementEcran key={sub[1]} id={sub[1]} />;
    return <GaleriePlacements format={estFormat(sub[1]) ? sub[1] : '6'} />;
  }
  if (etat.status === 'chargement') return <Screen title="Bibliothèque" route="bibliotheque" back showAI={false}>{null}</Screen>;
  if (etat.status === 'absent') return <PasEncore />;
  if (etat.status === 'erreur') {
    return (
      <Screen title="Bibliothèque" route="bibliotheque" back showAI={false}>
        <Banner tone="danger" icon={<InfoIcon size={20} />}>
          {etat.message}
        </Banner>
      </Screen>
    );
  }
  const base = etat.base;
  const complete = base.packs.length > 0;
  const suivante = (fiches: Fiche[]) => (id: string) => {
    const ordre = ordreAffiche.length ? ordreAffiche : fiches.map((f) => f.id);
    const i = ordre.indexOf(id);
    return i >= 0 ? ordre[i + 1] : undefined;
  };

  // Le jeu de validation, à part, quand la base complète existe.
  if (complete && sub[0] === 'validation' && base.validation) {
    const pack = base.validation;
    if (sub[1] === 'fiche' && sub[2]) {
      return <FicheDetail key={sub[2]} id={sub[2]} pack={pack} suivante={suivante(pack.fiches)} chemin={['validation']} />;
    }
    return <ListeValidation pack={pack} chemin={['validation']} />;
  }

  if (!complete) {
    const pack = base.validation;
    if (!pack) return <PasEncore />;
    if (sub[0] === 'fiche' && sub[1]) return <FicheDetail key={sub[1]} id={sub[1]} pack={pack} suivante={suivante(pack.fiches)} />;
    return <ListeValidation pack={pack} chemin={[]} />;
  }

  if (sub[0] === 'fiche' && sub[1]) {
    // Une fiche du jeu de validation pas encore reprise dans un pack se lit quand même.
    const enPlus = (base.validation?.fiches ?? []).filter((f) => !base.fiches.some((x) => x.id === f.id));
    const pack: PackLu = {
      lot: 'base',
      consignes: 0,
      modele: '',
      genereLe: '',
      fiches: [...base.fiches, ...enPlus],
      revue: base.revue,
      ecartees: 0,
    };
    return <FicheDetail key={sub[1]} id={sub[1]} pack={pack} suivante={suivante(base.fiches)} />;
  }
  return <ListeBase base={base} />;
}
