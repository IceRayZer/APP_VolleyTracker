import { useEffect, useState } from 'react';
import { href } from '../../app/router';
import { AlertIcon, CheckIcon, ChevronIcon, CrossIcon, ExternalIcon, EyeIcon, InfoIcon, PlayIcon } from '../../components/icons';
import { Screen } from '../../components/Shell';
import { Banner, Button, Card, Chip, cx, inputClass } from '../../components/ui';
import {
  DOMAINE_LABELS,
  LIEU_LABELS,
  MATERIEL_LABELS,
  NIVEAU_LABELS,
  TYPE_LABELS,
  VERIFICATION_LABELS,
  joueursLabel,
} from '../../lib/base/labels';
import { urlMedia } from '../../lib/base/load';
import type { PackLu, Revue } from '../../lib/base/pack';
import {
  PROBLEMES,
  PROBLEME_LABELS,
  avisActuel,
  chargerRelecture,
  donnerAvis,
  useRelecture,
  type Avis,
  type Probleme,
} from '../../lib/base/relecture';
import { isoDay } from '../../lib/data/dates';
import type { Fiche } from '../../lib/data/schemas';
import { BoutonsProgramme } from '../../components/BoutonsProgramme';
import { log } from '../../lib/log/techlog';
import { seances } from '../../lib/store/entities';
import { POSTE_LABELS, SUJET_LABELS } from '../../lib/data/vocab';
import { PostureAnimee } from '../../components/visuels/Posture';
import { Silhouette } from '../../components/visuels/Silhouette';
import { Terrain } from '../../components/visuels/Terrain';
import { visuelsPourFiche, type Visuel } from '../../lib/visuels/choix';
import { POSTURES } from '../../lib/visuels/postures';
import { ToggleChip } from '../journal/parts';
import { Section } from './parts';

/** Fiche détaillée, avec la relecture du jeu de validation en bas d'écran. */

function Infos({ fiche }: { fiche: Fiche }) {
  const lignes: Array<[string, string]> = [
    ['Joueurs', joueursLabel(fiche.joueurs)],
    ...(fiche.dureeMin ? ([['Durée', `${fiche.dureeMin} min`]] as Array<[string, string]>) : []),
    ['Niveau', NIVEAU_LABELS[fiche.niveau]],
    ['Où', fiche.lieux.map((l) => LIEU_LABELS[l]).join(', ')],
    ...(fiche.type === 'theorie' ? [] : ([['Matériel', fiche.materiel.map((m) => MATERIEL_LABELS[m]).join(', ')]] as Array<[string, string]>)),
    ['Postes', fiche.postes.length ? fiche.postes.map((p) => POSTE_LABELS[p]).join(', ') : 'Tous'],
  ];
  return (
    <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-line bg-surface p-4">
      {lignes.map(([k, v]) => (
        <div key={k} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="m-0 text-[15px] leading-snug">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Dosage({ dosage }: { dosage: NonNullable<Fiche['dosage']> }) {
  const cases: Array<[string, string]> = [
    ...(dosage.series ? ([['Séries', String(dosage.series)]] as Array<[string, string]>) : []),
    ...(dosage.repetitions ? ([['Répétitions', dosage.repetitions]] as Array<[string, string]>) : []),
    ...(dosage.duree ? ([['Durée', dosage.duree]] as Array<[string, string]>) : []),
    ...(dosage.repos ? ([['Repos', dosage.repos]] as Array<[string, string]>) : []),
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="dosage">
      {cases.map(([k, v]) => (
        <div key={k} className="flex flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2.5">
          <span className="text-xs text-muted">{k}</span>
          <span className="font-display text-lg leading-tight font-bold">{v}</span>
        </div>
      ))}
    </div>
  );
}

function Photos({ fiche }: { fiche: Fiche }) {
  const images = fiche.medias.flatMap((m) => (m.kind === 'image' ? [m] : []));
  if (images.length === 0) return null;
  const legendes = images.length === 2 ? ['Départ', 'Arrivée'] : [];
  return (
    <figure className="m-0 flex flex-col gap-1.5">
      <div className={cx('grid gap-2', images.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
        {images.map((img, i) => (
          <div key={img.url} className="relative overflow-hidden rounded-2xl bg-surface-2">
            <img src={urlMedia(img.url)} alt={legendes[i] ? `Position : ${legendes[i]}` : fiche.titre} loading="lazy" className="block aspect-[4/3] w-full object-cover" />
            {legendes[i] ? (
              <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{legendes[i]}</span>
            ) : null}
          </div>
        ))}
      </div>
      {images[0]?.attribution ? <figcaption className="text-xs text-faint">{images[0].attribution}</figcaption> : null}
    </figure>
  );
}

function PourRelecture({ revue }: { revue: Revue | undefined }) {
  if (!revue) return null;
  const items = [
    ...revue.avertissements.map((t) => ({ label: 'Contrôle', t })),
    ...revue.doutes.map((t) => ({ label: 'Doute de l’IA sur la source', t })),
    ...revue.ajouts.map((t) => ({ label: 'Ajouté hors source', t })),
    ...revue.fusion.map((t) => ({ label: 'Fusionnée avec', t })),
  ];
  if (items.length === 0) return null;
  return (
    <details className="rounded-2xl border border-line bg-surface p-4" open>
      <summary className="cursor-pointer text-sm font-semibold">À vérifier en relisant ({items.length})</summary>
      <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0 text-sm leading-snug">
        {items.map((i) => (
          <li key={`${i.label}|${i.t}`}>
            <span className="text-muted">{i.label} : </span>
            {i.t}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Sources({ fiche }: { fiche: Fiche }) {
  return (
    <Section titre="Sources">
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {fiche.sources.map((s) => (
          <li key={`${s.id}|${s.originalId}`} className="flex flex-col gap-0.5 text-sm leading-snug">
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-text">
                {s.titre ?? s.id} <ExternalIcon size={14} />
              </a>
            ) : (
              <span className="font-medium">{s.titre ?? s.id}</span>
            )}
            <span className="text-muted">
              {s.licence}
              {s.attribution && s.attribution !== s.licence ? ` · ${s.attribution}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function CeQuiNeVaPas({ fiche, avis }: { fiche: Fiche; avis: Avis }) {
  const [commentaire, setCommentaire] = useState(avis.commentaire ?? '');
  const enregistrer = (patch: Partial<Pick<Avis, 'problemes' | 'commentaire'>>) =>
    void donnerAvis(fiche, {
      avis: 'a-revoir',
      problemes: patch.problemes ?? avis.problemes,
      ...((patch.commentaire ?? commentaire).trim() ? { commentaire: (patch.commentaire ?? commentaire).trim() } : {}),
    });
  const basculer = (p: Probleme) =>
    enregistrer({ problemes: avis.problemes.includes(p) ? avis.problemes.filter((x) => x !== p) : [...avis.problemes, p] });
  return (
    <Card className="scroll-mt-4" tone="surface">
      <div id="relecture" className="flex flex-col gap-3">
        <h3 className="m-0 text-[15px] font-semibold">Qu’est-ce qui ne va pas ?</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Problèmes">
          {PROBLEMES.map((p) => (
            <ToggleChip key={p} pressed={avis.problemes.includes(p)} onClick={() => basculer(p)}>
              {PROBLEME_LABELS[p]}
            </ToggleChip>
          ))}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm text-soft">Ce que tu changerais (facultatif)</span>
          <textarea
            value={commentaire}
            onChange={(e) => setCommentaire(e.target.value)}
            onBlur={() => enregistrer({ commentaire })}
            rows={3}
            placeholder="Par exemple : on ne dit pas « bloc » mais « contre »."
            className={cx(inputClass, 'h-auto min-h-24 py-3 leading-relaxed')}
          />
        </label>
      </div>
    </Card>
  );
}

/** Terrain animé ou posture du geste, en tête de fiche. */
function SchemaFiche({ visuel }: { visuel: Visuel }) {
  if (visuel.kind === 'terrain') {
    return (
      <Section titre="Sur le terrain">
        <Terrain
          systeme={visuel.systeme}
          contexte={visuel.contexte}
          phase={visuel.phase}
          regle={visuel.regle}
          choixSysteme={visuel.choixSysteme}
          anime
        />
      </Section>
    );
  }
  if (visuel.kind === 'posture') {
    return (
      <Section titre={`Le geste : ${POSTURES[visuel.id].titre.toLowerCase()}`}>
        <PostureAnimee id={visuel.id} />
      </Section>
    );
  }
  return null;
}

/** Une séance d'un seul exercice, lancée tout de suite en mode séance. */
function FaireMaintenant({ fiche }: { fiche: Fiche }) {
  const [enCours, setEnCours] = useState(false);
  const lancer = async () => {
    setEnCours(true);
    try {
      const s = await seances.create({
        date: isoDay(),
        titre: fiche.titre,
        origine: 'moi',
        blocs: [
          {
            titre: 'Exercice',
            items: [{ ficheId: fiche.id, titre: fiche.titre, ...(fiche.dosage ? { dosage: fiche.dosage } : {}), ...(fiche.dureeMin ? { dureeMin: fiche.dureeMin } : {}), fait: false }],
          },
        ],
        statut: 'prevue',
      });
      window.location.hash = href('seance', s.id);
    } catch (err) {
      void log('error', 'seance', 'Séance d’un exercice non créée', err);
      setEnCours(false);
    }
  };
  return (
    <Button variant="primary" onClick={() => void lancer()} disabled={enCours}>
      <PlayIcon size={18} /> Faire maintenant
    </Button>
  );
}

export function FicheDetail({
  id,
  pack,
  suivante,
  chemin = [],
}: {
  id: string;
  pack: PackLu;
  suivante: (id: string) => string | undefined;
  /** Sous-partie de la Bibliothèque d'où l'on vient (['validation'] pour le jeu à relire). */
  chemin?: string[];
}) {
  const retour = chemin.length ? { onBack: () => window.location.assign(href('bibliotheque', ...chemin)) } : { backTo: 'bibliotheque' as const };
  const relecture = useRelecture();
  useEffect(() => {
    void chargerRelecture();
  }, []);
  const fiche = pack.fiches.find((f) => f.id === id) ?? pack.fiches.find((f) => f.alias.includes(id));
  if (!fiche) {
    return (
      <Screen title="Fiche" route="bibliotheque" back {...retour}>
        <Banner tone="warn" icon={<AlertIcon size={20} />}>
          Cette fiche n’existe plus dans la base.
        </Banner>
      </Screen>
    );
  }
  const avis = avisActuel(relecture, fiche);
  const visuels = visuelsPourFiche(fiche);
  const enValidation = pack.lot === 'validation';
  const prochaine = suivante(fiche.id);
  const choisir = (valeur: Avis['avis']) => {
    if (avis?.avis === valeur) return;
    void donnerAvis(fiche, { avis: valeur, problemes: valeur === 'a-revoir' ? (avis?.problemes ?? []) : [], ...(avis?.commentaire ? { commentaire: avis.commentaire } : {}) }).then(() => {
      if (valeur === 'a-revoir') requestAnimationFrame(() => document.getElementById('relecture')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    });
  };

  return (
    <Screen
      title="Fiche"
      subtitle={DOMAINE_LABELS[fiche.domaine]}
      route="bibliotheque"
      back
      {...retour}
      banners={false}
      footer={
        enValidation ? (
          <div className="mx-auto grid w-full max-w-2xl grid-cols-[1fr_1fr_auto] gap-2 px-5 py-3">
            <Button
              aria-pressed={avis?.avis === 'juste'}
              onClick={() => choisir('juste')}
              className={cx('min-h-12', avis?.avis === 'juste' && 'border-ok bg-ok-soft font-semibold text-ok')}
            >
              <CheckIcon size={18} /> C’est juste
            </Button>
            <Button
              aria-pressed={avis?.avis === 'a-revoir'}
              onClick={() => choisir('a-revoir')}
              className={cx('min-h-12', avis?.avis === 'a-revoir' && 'border-warn bg-warn-soft font-semibold text-warn')}
            >
              <CrossIcon size={18} /> À revoir
            </Button>
            {prochaine ? (
              <a
                href={href('bibliotheque', ...chemin, 'fiche', prochaine)}
                aria-label="Fiche suivante"
                className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-on-accent"
              >
                <ChevronIcon size={22} strokeWidth={2.4} />
              </a>
            ) : (
              <a
                href={href('bibliotheque', ...chemin)}
                aria-label="Retour à la liste"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface text-text"
              >
                <CheckIcon size={20} />
              </a>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-2">
        <h2 className="m-0 font-display text-[26px] leading-tight font-bold" data-testid="titre-fiche">
          {fiche.titre}
        </h2>
        <div className="flex flex-wrap gap-1.5">
          <Chip tone={fiche.verification === 'verifiee' ? 'ok' : 'neutral'}>{VERIFICATION_LABELS[fiche.verification]}</Chip>
          <Chip>{TYPE_LABELS[fiche.type]}</Chip>
          {fiche.avecBallon ? <Chip tone="accent">Avec ballon</Chip> : null}
          {fiche.gestes.map((g) => (
            <Chip key={g} tone="info">
              {SUJET_LABELS[g]}
            </Chip>
          ))}
        </div>
      </div>

      {visuels
        .filter((v) => v.kind !== 'silhouette')
        .map((v, i) => (
          <SchemaFiche key={i} visuel={v} />
        ))}

      <Photos fiche={fiche} />

      <p className="m-0 text-[16px] leading-relaxed">{fiche.resume}</p>
      {fiche.objectif ? (
        <p className="m-0 text-[15px] leading-relaxed text-soft">
          <span className="font-semibold text-text">Sur le terrain : </span>
          {fiche.objectif}
        </p>
      ) : null}

      <Infos fiche={fiche} />
      {fiche.dosage ? <Dosage dosage={fiche.dosage} /> : null}
      {fiche.type === 'exercice' ? (
        <div className="flex flex-col gap-2">
          <FaireMaintenant fiche={fiche} />
          <BoutonsProgramme fiche={fiche} />
        </div>
      ) : null}

      {fiche.repereVisuel ? (
        <div className="flex gap-3 rounded-2xl bg-accent-soft p-4 text-accent-text" data-testid="repere-visuel">
          <EyeIcon size={22} className="mt-0.5 shrink-0" />
          <p className="m-0 text-[15px] leading-relaxed">
            <span className="font-semibold">Repère : </span>
            {fiche.repereVisuel}
          </p>
        </div>
      ) : null}

      {fiche.etapes.length ? (
        <Section titre={fiche.type === 'theorie' ? 'À comprendre' : 'Étapes'}>
          <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
            {fiche.etapes.map((e, i) => (
              <li key={e} className="flex gap-3 text-[15px] leading-relaxed">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 font-display text-sm font-bold">
                  {i + 1}
                </span>
                <span className="pt-0.5">{e}</span>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {fiche.pointsCles.length ? (
        <Section titre="Points clés">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {fiche.pointsCles.map((p) => (
              <li key={p} className="flex gap-2.5 text-[15px] leading-relaxed">
                <CheckIcon size={18} className="mt-1 shrink-0 text-ok" />
                {p}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {fiche.aEviter.length ? (
        <Section titre="À éviter, à faire">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {fiche.aEviter.map((a) => (
              <li key={a.faute} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface p-3.5 text-[15px] leading-snug">
                <span className="flex gap-2">
                  <CrossIcon size={18} className="mt-0.5 shrink-0 text-danger" />
                  {a.faute}
                </span>
                <span className="flex gap-2">
                  <CheckIcon size={18} className="mt-0.5 shrink-0 text-ok" />
                  {a.correction}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {fiche.variantes.plusFacile.length || fiche.variantes.plusDur.length ? (
        <Section titre="Variantes">
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['Plus facile', fiche.variantes.plusFacile],
                ['Plus dur', fiche.variantes.plusDur],
              ] as const
            ).map(([label, list]) =>
              list.length ? (
                <div key={label} className="flex flex-col gap-1.5 rounded-2xl bg-surface-2 p-3.5">
                  <span className="text-xs font-semibold text-muted">{label}</span>
                  {list.map((v) => (
                    <p key={v} className="m-0 text-[15px] leading-snug">
                      {v}
                    </p>
                  ))}
                </div>
              ) : null,
            )}
          </div>
        </Section>
      ) : null}

      {fiche.precautions.length ? (
        <div className="flex flex-col gap-1.5 rounded-2xl bg-warn-soft p-4 text-warn">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <AlertIcon size={18} /> Précautions
          </span>
          {fiche.precautions.map((p) => (
            <p key={p} className="m-0 text-[15px] leading-snug">
              {p}
            </p>
          ))}
        </div>
      ) : null}

      {fiche.muscles.length ? (
        <Section titre="Muscles">
          {visuels.some((v) => v.kind === 'silhouette') ? (
            <Silhouette muscles={fiche.muscles} />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {fiche.muscles.map((m) => (
                <Chip key={m}>{m}</Chip>
              ))}
            </div>
          )}
        </Section>
      ) : null}

      {enValidation ? <PourRelecture revue={pack.revue[fiche.id]} /> : null}
      {enValidation && avis?.avis === 'a-revoir' ? <CeQuiNeVaPas key={fiche.id} fiche={fiche} avis={avis} /> : null}

      <Sources fiche={fiche} />

      {fiche.verification === 'generee' ? (
        <p className="m-0 flex gap-2 text-xs leading-snug text-faint">
          <InfoIcon size={16} className="shrink-0" />
          Fiche rédigée automatiquement à partir des sources ci-dessus, pas encore relue à la main.
        </p>
      ) : null}
    </Screen>
  );
}
