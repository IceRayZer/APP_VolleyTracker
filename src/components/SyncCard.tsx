import { useEffect, useId, useState } from 'react';
import { MIN_PASSPHRASE_LENGTH } from '../lib/backup/backup';
import { LIEN_JETON } from '../lib/sync/gist';
import { activerSynchro, chargerEtatSynchro, ConfigSynchroError, configuration, desactiverSynchro, synchroniser, useSynchro } from '../lib/sync/synchro';
import { useSecrets } from '../lib/store/secrets';
import { ExternalIcon, RefreshIcon } from './icons';
import { Button, Chip, Field, inputClass } from './ui';

/**
 * Synchronisation entre tes appareils par un Gist secret (Réglages → Mes données). Option avancée,
 * pour qui a un compte GitHub ; le fichier de sauvegarde reste la méthode simple pour tous.
 */

function quand(at: number): string {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  return new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

/**
 * Le formulaire reste affiché pendant la première synchronisation (le jeton est déjà enregistré) et
 * après un échec (le jeton est alors retiré), pour que le message reste lisible.
 */
function Activation({ enCours }: { enCours: (oui: boolean) => void }) {
  const ids = { jeton: useId(), phrase: useId(), confirme: useId() };
  const [ouvert, setOuvert] = useState(false);
  const [jeton, setJeton] = useState('');
  const [phrase, setPhrase] = useState('');
  const [confirme, setConfirme] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ton: 'ok' | 'danger'; texte: string } | null>(null);

  if (!ouvert) {
    return (
      <Button className="self-start" onClick={() => setOuvert(true)}>
        Activer la synchronisation
      </Button>
    );
  }

  const activer = async () => {
    setOccupe(true);
    enCours(true);
    setMessage(null);
    try {
      const r = await activerSynchro(jeton, phrase);
      if (r.statut === 'erreur') setMessage({ ton: 'danger', texte: r.message });
      else {
        setJeton('');
        setPhrase('');
        setConfirme('');
      }
    } catch (err) {
      setMessage({ ton: 'danger', texte: err instanceof ConfigSynchroError ? err.message : 'Activation impossible. Le détail est dans le journal technique.' });
    } finally {
      setOccupe(false);
      enCours(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-soft">
        <li>
          Sur GitHub, crée un jeton limité aux Gists :{' '}
          <a href={LIEN_JETON} target="_blank" rel="noreferrer" className="font-semibold text-info-text underline">
            créer le jeton <ExternalIcon size={14} className="inline" />
          </a>{' '}
          (la case « gist » est déjà cochée ; choisis une durée, puis « Generate token »).
        </li>
        <li>Colle-le ici, avec une phrase secrète : la même sur tous tes appareils.</li>
        <li>Fais pareil sur ton autre appareil : il retrouve tout seul la copie.</li>
      </ol>
      <Field label="Jeton GitHub" htmlFor={ids.jeton} hint="Il reste sur cet appareil, jamais dans une sauvegarde, et sous ton verrou s’il est activé.">
        <input id={ids.jeton} type="password" autoComplete="off" value={jeton} onChange={(e) => setJeton(e.target.value)} className={inputClass} placeholder="ghp_…" />
      </Field>
      <Field label="Phrase secrète de la synchronisation" htmlFor={ids.phrase} hint={`Au moins ${MIN_PASSPHRASE_LENGTH} caractères. Elle chiffre tout avant l’envoi : GitHub ne peut rien lire.`}>
        <input id={ids.phrase} type="password" autoComplete="new-password" value={phrase} onChange={(e) => setPhrase(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Retape la phrase" htmlFor={ids.confirme}>
        <input id={ids.confirme} type="password" autoComplete="new-password" value={confirme} onChange={(e) => setConfirme(e.target.value)} className={inputClass} />
      </Field>
      {confirme.length > 0 && confirme !== phrase ? <p className="m-0 text-xs text-faint">Les deux phrases ne sont pas identiques.</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={occupe || !jeton.trim() || phrase.length < MIN_PASSPHRASE_LENGTH || phrase !== confirme} onClick={() => void activer()}>
          {occupe ? 'Première synchronisation…' : 'Activer'}
        </Button>
        <Button variant="ghost" disabled={occupe} onClick={() => setOuvert(false)}>
          Annuler
        </Button>
      </div>
      {message ? (
        <p role="status" className={`m-0 text-sm leading-snug ${message.ton === 'ok' ? 'text-ok' : 'text-danger'}`}>
          {message.texte}
        </p>
      ) : null}
    </div>
  );
}

export function SyncCard() {
  const secrets = useSecrets();
  const { etat, enCours } = useSynchro();
  const [confirmer, setConfirmer] = useState(false);
  const [activation, setActivation] = useState(false);
  useEffect(() => {
    void chargerEtatSynchro();
  }, []);
  const config = configuration();

  return (
    <div className="flex flex-col gap-3" data-testid="synchro">
      <div className="flex items-center justify-between gap-3">
        <h3 className="m-0 flex items-center gap-2 font-display text-[17px] font-semibold">
          <RefreshIcon size={18} /> Synchroniser mes appareils
        </h3>
        <Chip tone={config === 'prete' ? 'ok' : config === 'verrouillee' ? 'warn' : 'neutral'}>
          {config === 'prete' ? 'Active' : config === 'verrouillee' ? 'Verrouillée' : 'Option avancée'}
        </Chip>
      </div>
      <p className="m-0 text-[15px] leading-relaxed text-soft">
        Avec un compte GitHub : une copie chiffrée de ton suivi dans un Gist secret (non listé), que ton téléphone et ton ordinateur fusionnent à chaque ouverture. Les audios et
        photos n’y vont pas (trop lourds) : ils passent par le fichier de sauvegarde.
      </p>
      {!secrets.loaded ? null : config === 'absente' || activation ? (
        <Activation enCours={setActivation} />
      ) : config === 'verrouillee' ? (
        <p className="m-0 text-sm text-muted">Déverrouille tes clés (Intelligence artificielle → Verrou) pour reprendre la synchronisation.</p>
      ) : (
        <>
          <p className="m-0 text-sm text-muted" role="status" data-testid="etat-synchro">
            {enCours
              ? 'Synchronisation en cours…'
              : etat.erreur && (!etat.derniere || etat.erreur.at > etat.derniere.at)
                ? etat.erreur.message
                : etat.derniere
                  ? `Dernière synchronisation ${quand(etat.derniere.at)} : ${etat.derniere.recus} élément${etat.derniere.recus > 1 ? 's' : ''} reçu${etat.derniere.recus > 1 ? 's' : ''}, ${etat.derniere.envoye ? 'copie envoyée' : 'rien à envoyer'}.`
                  : 'Pas encore synchronisé.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={enCours} onClick={() => void synchroniser()}>
              <RefreshIcon size={16} /> Synchroniser maintenant
            </Button>
            <Button variant="ghost" onClick={() => (confirmer ? void desactiverSynchro().then(() => setConfirmer(false)) : setConfirmer(true))}>
              {confirmer ? 'Toucher encore pour arrêter' : 'Arrêter sur cet appareil'}
            </Button>
          </div>
          {secrets.keys.github.hint ? <p className="m-0 text-xs text-faint">Jeton …{secrets.keys.github.hint}. Le Gist reste sur GitHub si tu arrêtes.</p> : null}
        </>
      )}
    </div>
  );
}
