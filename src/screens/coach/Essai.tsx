import { useEffect, useRef, useState } from 'react';
import { href } from '../../app/router';
import { CheckIcon, CopyIcon } from '../../components/icons';
import { Screen } from '../../components/Shell';
import { Button, Card, Chip, Eyebrow } from '../../components/ui';
import { useBase } from '../../lib/base/load';
import { QUESTIONS_TYPES } from '../../lib/coach/coach';
import { bilanEssai, effacerEssai, essaiStore, lancerEssai, rapportEssai, verdict, type Verdict } from '../../lib/coach/essai';
import { useObservable } from '../../lib/store/observable';

/** #/coach/essai : les 20 questions types, pour vérifier que le Coach répond avec de vrais exercices. */

const VERDICT: Record<Verdict, { texte: string; ton: 'ok' | 'warn' | 'danger' }> = {
  utile: { texte: 'Avec exercices', ton: 'ok' },
  'sans-fiche': { texte: 'Sans fiche', ton: 'warn' },
  'sans-ia': { texte: 'Sans IA', ton: 'danger' },
};

let controleur: AbortController | null = null;

export default function EssaiCoach() {
  const etatBase = useBase();
  const base = etatBase.status === 'pret' ? etatBase.base : null;
  const essai = useObservable(essaiStore);
  const [copie, setCopie] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const b = bilanEssai(essai.resultats);
  const fini = essai.resultats.length >= QUESTIONS_TYPES.length;

  useEffect(() => {
    if (essai.enCours) fin.current?.scrollIntoView({ block: 'end' });
  }, [essai.resultats.length, essai.enCours]);

  const lancer = () => {
    controleur?.abort();
    controleur = new AbortController();
    void lancerEssai(base, controleur.signal);
  };

  const copier = async () => {
    await navigator.clipboard.writeText(rapportEssai(essai.resultats, base?.fiches.length ?? 0));
    setCopie(true);
    setTimeout(() => setCopie(false), 2500);
  };

  return (
    <Screen title="Essai du Coach" route="coach" back backTo="coach" subtitle="20 questions types">
      <p className="m-0 text-[15px] leading-relaxed text-soft">
        Le Coach répond aux 20 questions types, une à une, comme si tu les posais. L’étape est réussie quand chacune reçoit une réponse utile avec de vrais
        exercices de l’app. Compte environ 3 minutes et 20 appels à ton IA gratuite. Rien n’est ajouté à ta conversation.
      </p>
      <Card tone="raised">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-display text-2xl font-bold" data-testid="score-essai">
            {b.utiles} / {QUESTIONS_TYPES.length}
          </span>
          <span className="text-sm text-muted">
            {essai.resultats.length} posée(s) · {b.seances} séance(s) · {base?.fiches.length ?? 0} fiches
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {essai.enCours ? (
            <Button onClick={() => controleur?.abort()}>Arrêter</Button>
          ) : (
            <Button variant="primary" onClick={lancer} disabled={fini || etatBase.status === 'chargement'}>
              {essai.resultats.length ? 'Continuer l’essai' : 'Lancer les 20 questions'}
            </Button>
          )}
          {essai.resultats.length ? (
            <Button onClick={() => void copier()}>
              {copie ? <CheckIcon size={18} /> : <CopyIcon size={18} />} {copie ? 'Rapport copié' : 'Copier le rapport'}
            </Button>
          ) : null}
          {essai.resultats.length && !essai.enCours ? (
            <Button variant="ghost" onClick={effacerEssai}>
              Recommencer
            </Button>
          ) : null}
        </div>
      </Card>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {QUESTIONS_TYPES.map((q, i) => {
          const r = essai.resultats[i];
          const v = r ? VERDICT[verdict(r.tour)] : null;
          return (
            <li key={q} data-testid="question-essai" className="rounded-2xl border border-line bg-surface p-3.5">
              <div className="flex items-start justify-between gap-3">
                <span className="text-[15px] leading-snug font-semibold">
                  {i + 1}. {q}
                </span>
                {v ? (
                  <Chip tone={v.ton}>{v.texte}</Chip>
                ) : essai.enCours && i === essai.resultats.length ? (
                  <Chip tone="info">En cours…</Chip>
                ) : null}
              </div>
              {r ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-muted">
                    {r.tour.exercices.length} fiche(s){r.tour.seance ? ', une séance' : ''} · {(r.ms / 1000).toFixed(1)} s
                  </summary>
                  <div className="mt-2 flex flex-col gap-2 text-sm leading-relaxed">
                    <p className="m-0 whitespace-pre-wrap">{r.tour.reponse}</p>
                    {r.tour.exercices.map((e) => (
                      <a key={e.ficheId} href={href('bibliotheque', 'fiche', e.ficheId)} className="text-accent-ink">
                        {e.titre}
                      </a>
                    ))}
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ol>
      <Eyebrow className="text-center">Le rapport copié se colle tel quel dans la conversation du projet.</Eyebrow>
      <div ref={fin} />
    </Screen>
  );
}
