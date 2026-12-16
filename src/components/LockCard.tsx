import { useId, useState } from 'react';
import { MIN_CODE_LENGTH } from '../lib/crypto/vault';
import {
  disableLock,
  enableLock,
  lockNow,
  resetVault,
  SecretsError,
  unlock,
  useSecrets,
} from '../lib/store/secrets';
import { AlertIcon, LockIcon } from './icons';
import { Button, Field, inputClass } from './ui';

export function LockCard() {
  const secrets = useSecrets();
  const codeId = useId();
  const confirmId = useId();
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [askReset, setAskReset] = useState(false);
  const [removing, setRemoving] = useState(false);

  const hasKey = secrets.keys.gemini.state !== 'absent' || secrets.keys.groq.state !== 'absent';

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, text: success });
      setCode('');
      setConfirm('');
      setRemoving(false);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof SecretsError ? err.message : 'Opération impossible.' });
    } finally {
      setBusy(false);
    }
  }

  const codeInput = (label: string) => (
    <Field label={label} htmlFor={codeId}>
      <input
        id={codeId}
        type="password"
        autoComplete="off"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className={inputClass}
      />
    </Field>
  );

  return (
    <div className="flex flex-col gap-3" data-testid="verrou">
      <h3 className="m-0 flex items-center gap-2 font-display text-[17px] font-semibold">
        <LockIcon size={18} /> Verrou des clés
      </h3>

      {!secrets.lockEnabled ? (
        <>
          {hasKey ? (
            <p className="m-0 flex gap-2 text-sm leading-snug text-accent-text">
              <AlertIcon size={18} className="shrink-0" />
              Sans verrou, quelqu’un qui ouvre ton navigateur déverrouillé peut lire ta clé.
            </p>
          ) : null}
          <p className="m-0 text-sm leading-snug text-muted">
            Avec un code d’au moins {MIN_CODE_LENGTH} caractères, tes clés sont chiffrées sur l’appareil. Tu le
            tapes une fois à chaque ouverture de l’app.
          </p>
          {codeInput('Choisis un code')}
          <Field label="Retape le code" htmlFor={confirmId}>
            <input
              id={confirmId}
              type="password"
              autoComplete="off"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Button
            variant="primary"
            className="self-start"
            disabled={busy || code.length < MIN_CODE_LENGTH || code !== confirm}
            onClick={() => void run(() => enableLock(code), 'Verrou activé.')}
          >
            Activer le verrou
          </Button>
          {code.length > 0 && code.length < MIN_CODE_LENGTH ? (
            <p className="m-0 text-xs text-faint">Encore {MIN_CODE_LENGTH - code.length} caractère(s).</p>
          ) : null}
        </>
      ) : secrets.unlocked ? (
        <>
          <p className="m-0 text-sm leading-snug text-muted">
            Verrou activé. Tes clés sont ouvertes jusqu’à la fermeture de l’app.
          </p>
          {removing ? (
            <>
              {codeInput('Ton code, pour retirer le verrou')}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  disabled={busy || !code}
                  onClick={() => void run(() => disableLock(code), 'Verrou retiré.')}
                >
                  Retirer le verrou
                </Button>
                <Button variant="ghost" onClick={() => setRemoving(false)}>
                  Annuler
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void run(lockNow, 'Clés verrouillées.')}>Verrouiller maintenant</Button>
              <Button variant="ghost" onClick={() => setRemoving(true)}>
                Retirer le verrou
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="m-0 text-sm leading-snug text-muted">Tes clés sont verrouillées. Tape ton code pour réveiller l’IA.</p>
          {codeInput('Ton code')}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy || !code}
              onClick={() => void run(() => unlock(code), 'Clés déverrouillées.')}
            >
              Déverrouiller
            </Button>
            <Button variant="ghost" onClick={() => setAskReset(true)}>
              Code oublié ?
            </Button>
          </div>
          {askReset ? (
            <div className="flex flex-col gap-2 rounded-xl bg-danger-soft p-3">
              <p className="m-0 text-sm leading-snug text-danger">
                Sans le code, les clés ne peuvent pas être lues. Tu peux les effacer et les recoller (ton journal
                n’est pas touché).
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" onClick={() => void run(resetVault, 'Clés effacées : recolle-les plus haut.')}>
                  Effacer les clés
                </Button>
                <Button variant="ghost" onClick={() => setAskReset(false)}>
                  Annuler
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {message ? (
        <p role="status" className={message.ok ? 'm-0 text-sm text-ok' : 'm-0 text-sm text-danger'}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
