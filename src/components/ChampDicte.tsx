import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { DictationError, engineAvailability, ENGINES, type DictationSession, type DictationState, type EngineId } from '../lib/dictation';
import { log } from '../lib/log/techlog';
import { useOnline } from '../lib/platform/online';
import { useSecrets } from '../lib/store/secrets';
import { useSettings } from '../lib/store/settings';
import { MicIcon, StopIcon } from './icons';
import { LiveEditor, type LiveEditorHandle } from './LiveEditor';
import { cx } from './ui';

/**
 * Une question à dicter ou à écrire, avec le même rendu que le journal : les mots s'affichent pendant
 * que tu parles, et tu peux corriger à tout moment. Sert au Coach.
 */

export interface ChampDicteHandle {
  remplir(texte: string): void;
}

const ACTIFS: DictationState[] = ['connecting', 'listening', 'reconnecting', 'stopping'];

export function ChampDicte({
  ref,
  onEnvoyer,
  occupe,
  placeholder,
  label = 'Ta question au Coach',
  testId = 'question-coach',
  bouton = 'Demander',
  pleineLargeur = true,
}: {
  ref?: Ref<ChampDicteHandle>;
  onEnvoyer: (texte: string) => void;
  /** Une réponse est en cours : on attend avant d'envoyer la suite. */
  occupe: boolean;
  placeholder: string;
  label?: string;
  testId?: string;
  /** Texte du bouton d'envoi. */
  bouton?: string;
  /** Faux : sans marges, pour un champ dans une carte. */
  pleineLargeur?: boolean;
}) {
  const editeur = useRef<LiveEditorHandle>(null);
  const session = useRef<DictationSession | null>(null);
  const [etat, setEtat] = useState<DictationState>('idle');
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const online = useOnline();
  const secrets = useSecrets();
  const settings = useSettings();
  const ordre: EngineId[] = settings.dictation.engine === 'gemini-live' ? ['gemini-live', 'web-speech'] : ['web-speech', 'gemini-live'];
  const moteur = ordre.find((e) => engineAvailability(e, { online, geminiKey: secrets.keys.gemini.state }).ok) ?? null;
  const actif = ACTIFS.includes(etat);

  useImperativeHandle(ref, () => ({
    remplir: (t: string) => {
      editeur.current?.clear();
      editeur.current?.commit(t, false);
    },
  }));

  useEffect(() => () => void session.current?.stop(), []);

  const demarrer = async () => {
    if (!moteur) return;
    setErreur(null);
    try {
      session.current = await ENGINES[moteur].start({
        onInterim: (t) => editeur.current?.setInterim(t),
        onFinal: (t, suite) => editeur.current?.commit(t, suite),
        onState: (s) => {
          setEtat(s);
          if (s === 'idle') session.current = null;
        },
        onError: (e) => {
          setErreur(e.message);
          void log('warn', 'coach', e.message, e.detail);
        },
      });
    } catch (err) {
      setErreur(err instanceof DictationError ? err.message : 'Impossible de démarrer le micro.');
      setEtat('idle');
    }
  };

  const arreter = async () => {
    await session.current?.stop();
  };

  const envoyer = async () => {
    if (actif) await arreter();
    const t = (editeur.current?.getText() ?? texte).trim();
    if (!t || occupe) return;
    onEnvoyer(t);
    editeur.current?.clear();
  };

  return (
    <div className={cx('flex w-full flex-col gap-2', pleineLargeur && 'mx-auto max-w-2xl px-5 py-3')}>
      {erreur ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {erreur}
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <LiveEditor
            ref={editeur}
            placeholder={placeholder}
            label={label}
            testId={testId}
            ligne
            onTextChange={setTexte}
            onEnter={() => void envoyer()}
          />
        </div>
        {moteur ? (
          <button
            type="button"
            aria-label={actif ? 'Arrêter la dictée' : `Dicter : ${label.toLowerCase()}`}
            aria-pressed={actif}
            onClick={() => void (actif ? arreter() : demarrer())}
            className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', actif ? 'bg-danger text-white' : 'border border-line bg-surface text-text')}
          >
            {actif ? <StopIcon size={20} /> : <MicIcon size={22} />}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void envoyer()}
          disabled={occupe || (!texte.trim() && !actif)}
          className="flex h-12 shrink-0 items-center justify-center rounded-xl bg-accent px-4 font-semibold text-on-accent disabled:opacity-40"
        >
          {bouton}
        </button>
      </div>
    </div>
  );
}
