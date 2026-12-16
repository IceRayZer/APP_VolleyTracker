import { useId, useState } from 'react';
import { testKey } from '../lib/ai';
import type { ProviderId } from '../lib/store/db';
import { deleteKey, getKey, saveKey, SecretsError, useSecrets } from '../lib/store/secrets';
import { ExternalIcon, KeyIcon, LockIcon } from './icons';
import { Button, Chip, Field, inputClass, LinkButton } from './ui';

const INFO: Record<
  ProviderId,
  { title: string; role: string; url: string; urlLabel: string; placeholder: string; steps: string[] }
> = {
  gemini: {
    title: 'Clé Google Gemini',
    role: 'IA principale : Coach, analyse du journal, synthèse et programme.',
    url: 'https://aistudio.google.com/apikey',
    urlLabel: 'Créer ma clé sur Google AI Studio',
    placeholder: 'AIza…',
    steps: [
      'Ouvre Google AI Studio et connecte-toi avec ton compte Google.',
      'Touche « Create API key », puis copie la clé.',
      'Colle-la ici : l’app la teste avant de l’enregistrer.',
    ],
  },
  groq: {
    title: 'Clé Groq (secours, facultative)',
    role: 'Prend le relais quand le quota gratuit de Gemini est atteint.',
    url: 'https://console.groq.com/keys',
    urlLabel: 'Créer ma clé sur la console Groq',
    placeholder: 'gsk_…',
    steps: [
      'Ouvre la console Groq et crée un compte gratuit.',
      'Touche « Create API Key », puis copie la clé.',
      'Colle-la ici.',
    ],
  },
};

type Feedback = { tone: 'ok' | 'danger' | 'info'; text: string } | null;

export function KeyCard({ provider, compact = false }: { provider: ProviderId; compact?: boolean }) {
  const secrets = useSecrets();
  const info = INFO[provider];
  const state = secrets.keys[provider];
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [failedOnce, setFailedOnce] = useState(false);

  const showForm = state.state === 'absent' || editing;

  async function submit(force = false) {
    const trimmed = value.trim();
    if (!trimmed) {
      setFeedback({ tone: 'danger', text: 'Colle d’abord ta clé.' });
      return;
    }
    setBusy(true);
    setFeedback({ tone: 'info', text: 'Test de la clé en cours…' });
    try {
      if (!force) {
        const result = await testKey(provider, trimmed);
        if (!result.ok) {
          setFeedback({ tone: 'danger', text: result.message });
          setFailedOnce(true);
          return;
        }
        setFeedback({ tone: 'ok', text: result.message });
      } else {
        setFeedback({ tone: 'info', text: 'Clé enregistrée sans test : elle sera vérifiée au premier usage.' });
      }
      await saveKey(provider, trimmed);
      setValue('');
      setEditing(false);
      setFailedOnce(false);
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof SecretsError ? err.message : 'Enregistrement impossible.' });
    } finally {
      setBusy(false);
    }
  }

  async function retest() {
    setBusy(true);
    setFeedback({ tone: 'info', text: 'Test en cours…' });
    const key = getKey(provider);
    const result = key ? await testKey(provider, key) : { ok: false, message: 'Clé indisponible.' };
    setFeedback({ tone: result.ok ? 'ok' : 'danger', text: result.message });
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3" data-testid={`cle-${provider}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="m-0 flex items-center gap-2 font-display text-[17px] font-semibold">
            <KeyIcon size={18} /> {info.title}
          </h3>
          {!compact ? <p className="m-0 text-sm leading-snug text-muted">{info.role}</p> : null}
        </div>
        {state.state === 'ready' ? <Chip tone="ok">Prête ••••{state.hint}</Chip> : null}
        {state.state === 'locked' ? (
          <Chip tone="accent">
            <span className="inline-flex items-center gap-1">
              <LockIcon size={12} /> Verrouillée
            </span>
          </Chip>
        ) : null}
      </div>

      {showForm ? (
        <>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm leading-snug text-soft">
            {info.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <LinkButton href={info.url} target="_blank" rel="noreferrer noopener" className="self-start">
            {info.urlLabel} <ExternalIcon size={16} />
          </LinkButton>
          <Field
            label="Ta clé"
            htmlFor={inputId}
            hint="Elle reste sur ton appareil, n’est jamais mise dans une sauvegarde et n’est envoyée qu’au service IA."
          >
            <input
              id={inputId}
              type="password"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              inputMode="text"
              placeholder={info.placeholder}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submit();
              }}
              className={inputClass}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy} onClick={() => void submit()}>
              Tester et enregistrer
            </Button>
            {failedOnce ? (
              <Button disabled={busy} onClick={() => void submit(true)}>
                Enregistrer sans tester
              </Button>
            ) : null}
            {editing ? (
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Annuler
              </Button>
            ) : null}
          </div>
        </>
      ) : state.state === 'ready' ? (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void retest()}>
            Tester
          </Button>
          <Button onClick={() => setEditing(true)}>Remplacer</Button>
          <Button variant="danger" onClick={() => void deleteKey(provider)}>
            Supprimer
          </Button>
        </div>
      ) : (
        <p className="m-0 text-sm text-muted">Tape ton code dans « Verrou » pour l’utiliser.</p>
      )}

      {feedback ? (
        <p
          role="status"
          className={
            feedback.tone === 'ok'
              ? 'm-0 text-sm text-ok'
              : feedback.tone === 'danger'
                ? 'm-0 text-sm text-danger'
                : 'm-0 text-sm text-info-text'
          }
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}
