import { useEffect, useMemo, useState } from 'react';
import { useSubPath } from '../app/router';
import { AlertIcon, CheckIcon, CopyIcon, InfoIcon, SearchIcon } from '../components/icons';
import { Screen } from '../components/Shell';
import { Banner, Button, Card, cx, inputClass } from '../components/ui';
import { DOMAINE_COURT, DOMAINE_LABELS } from '../lib/base/labels';
import { useLot } from '../lib/base/load';
import type { PackLu } from '../lib/base/pack';
import { avisActuel, chargerRelecture, progression, rapportRelecture, useRelecture, type Relecture } from '../lib/base/relecture';
import { DOMAINES, type Fiche } from '../lib/data/schemas';
import { observable, useObservable } from '../lib/store/observable';
import { FicheDetail } from './bibliotheque/FicheDetail';
import { correspond, FicheCard } from './bibliotheque/parts';
import { ToggleChip } from './journal/parts';

/**
 * Bibliothèque. Pour l'étape 5, elle montre le jeu de validation : une cinquantaine de fiches
 * générées automatiquement, à relire une par une avant de lancer la génération complète.
 */

const LOT = 'validation';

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

function Liste({ pack }: { pack: PackLu }) {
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
    <Screen title="Bibliothèque" subtitle={`${pack.fiches.length} fiches`} route="bibliotheque" back showAI={false}>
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
            <FicheCard key={f.id} fiche={f} avis={avisActuel(relecture, f)} relecture={enValidation} />
          ))}
        </section>
      ))}
    </Screen>
  );
}

function PasEncore() {
  return (
    <Screen title="Bibliothèque" route="bibliotheque" back showAI={false}>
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

export default function Bibliotheque() {
  const sub = useSubPath();
  const etat = useLot(LOT);
  useEffect(() => {
    void chargerRelecture();
  }, []);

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
  const pack = etat.pack;
  if (sub[0] === 'fiche' && sub[1]) {
    const suivante = (id: string) => {
      const ordre = ordreAffiche.length ? ordreAffiche : pack.fiches.map((f) => f.id);
      const i = ordre.indexOf(id);
      return i >= 0 ? ordre[i + 1] : undefined;
    };
    return <FicheDetail key={sub[1]} id={sub[1]} pack={pack} suivante={suivante} />;
  }
  return <Liste pack={pack} />;
}
