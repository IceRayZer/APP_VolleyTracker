import { useEffect, useId, useRef, useState } from 'react';
import {
  countData,
  exportBackup,
  importBackup,
  lastBackup,
  MIN_PASSPHRASE_LENGTH,
  readBackupInfo,
  type DataCounts,
} from '../lib/backup/backup';
import { BackupError, type BackupHeader } from '../lib/backup/format';
import { log } from '../lib/log/techlog';
import { formatBytes } from '../lib/platform/device';
import { rechargerApresImport } from '../lib/backup/recharger';
import { DownloadIcon, ShareIcon, UploadIcon } from './icons';
import { Button, Field, inputClass } from './ui';

type Feedback = { tone: 'ok' | 'danger' | 'info'; text: string } | null;

const TONES = { ok: 'text-ok', danger: 'text-danger', info: 'text-muted' } as const;

function plural(n: number, one: string, many: string) {
  return `${n} ${n > 1 ? many : one}`;
}

function describeCounts(c: DataCounts): string {
  return [
    plural(c.notes, 'note', 'notes'),
    plural(c.audios, 'audio', 'audios'),
    plural(c.chantiers, 'chantier', 'chantiers'),
    plural(c.seances, 'séance', 'séances'),
    plural(c.fichesPerso + c.favoris, 'fiche perso ou favorite', 'fiches perso ou favorites'),
  ].join(', ');
}

function formatDate(at: number) {
  return new Date(at).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function errorText(err: unknown): string {
  if (err instanceof BackupError) return err.message;
  void log('error', 'sauvegarde', 'Opération impossible', err);
  return 'Opération impossible. Le détail est dans le journal technique.';
}

function Message({ value }: { value: Feedback }) {
  if (!value) return null;
  return (
    <p role="status" className={`m-0 text-sm leading-snug ${TONES[value.tone]}`}>
      {value.text}
    </p>
  );
}

/** Sauvegarde chiffrée dans un fichier, et restauration (Réglages → Mes données). */
export function BackupCard() {
  const [counts, setCounts] = useState<DataCounts | null>(null);
  const [last, setLast] = useState<{ at: number; bytes: number } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    void countData().then(setCounts);
    void lastBackup().then(setLast);
  }, [version]);

  return (
    <div className="flex flex-col gap-4" data-testid="sauvegarde">
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-[15px] leading-relaxed text-soft">
          Un fichier chiffré avec tout ton suivi : notes, audios, chantiers, programme et réglages. Ta clé IA n’y est
          jamais. Il sert à passer du téléphone à l’ordinateur, ou à tout retrouver si tu changes d’appareil.
        </p>
        {counts ? <p className="m-0 text-sm text-muted">Sur cet appareil : {describeCounts(counts)}.</p> : null}
        <p className="m-0 text-sm text-muted">
          Dernière sauvegarde : {last ? `le ${formatDate(last.at)} (${formatBytes(last.bytes)})` : 'jamais'}.
        </p>
      </div>
      <ExportForm onDone={() => setVersion((v) => v + 1)} />
      <div className="h-px bg-line" />
      <ImportForm onDone={() => setVersion((v) => v + 1)} />
    </div>
  );
}

function ExportForm({ onDone }: { onDone: () => void }) {
  const phraseId = useId();
  const confirmId = useId();
  const [phrase, setPhrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [file, setFile] = useState<{ url: string; name: string; partage: File | null } | null>(null);

  useEffect(() => () => {
    if (file) URL.revokeObjectURL(file.url);
  }, [file]);

  async function run() {
    setBusy(true);
    setFeedback({ tone: 'info', text: 'Chiffrement en cours…' });
    try {
      const out = await exportBackup(phrase);
      const url = URL.createObjectURL(out.blob);
      // Sur téléphone : le menu Partager (Drive, Fichiers, WhatsApp, AirDrop…). Sinon : téléchargement.
      const fichier = new File([out.blob], out.fileName, { type: 'application/octet-stream' });
      const partage = typeof navigator.canShare === 'function' && navigator.canShare({ files: [fichier] }) ? fichier : null;
      setFile({ url, name: out.fileName, partage });
      if (!partage) {
        const a = document.createElement('a');
        a.href = url;
        a.download = out.fileName;
        a.click();
      }
      setFeedback({
        tone: 'ok',
        text: `Sauvegarde créée (${formatBytes(out.bytes)}). ${
          partage ? 'Touche « Envoyer le fichier » pour le ranger dans Drive ou Fichiers, ou te l’envoyer.' : 'Range le fichier dans Drive ou Fichiers, ou envoie-le-toi.'
        } Garde ta phrase : sans elle, personne ne peut l’ouvrir, toi compris.`,
      });
      setPhrase('');
      setConfirm('');
      onDone();
    } catch (err) {
      setFeedback({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  const tooShort = phrase.length < MIN_PASSPHRASE_LENGTH;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="m-0 flex items-center gap-2 font-display text-[17px] font-semibold">
        <DownloadIcon size={18} /> Créer une sauvegarde
      </h3>
      <Field
        label="Phrase secrète"
        htmlFor={phraseId}
        hint={`Au moins ${MIN_PASSPHRASE_LENGTH} caractères. Une petite phrase se retient mieux qu’un code, par exemple « ballon jaune au filet ».`}
      >
        <input
          id={phraseId}
          type="password"
          autoComplete="new-password"
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Retape la phrase" htmlFor={confirmId}>
        <input
          id={confirmId}
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputClass}
        />
      </Field>
      {confirm.length > 0 && confirm !== phrase ? (
        <p className="m-0 text-xs text-faint">Les deux phrases ne sont pas identiques.</p>
      ) : null}
      <Button variant="primary" className="self-start" disabled={busy || tooShort || phrase !== confirm} onClick={() => void run()}>
        <DownloadIcon size={18} /> Créer la sauvegarde
      </Button>
      <Message value={feedback} />
      {file && !busy && file.partage ? (
        <Button
          variant="primary"
          className="self-start"
          onClick={() =>
            void navigator.share({ files: [file.partage!], title: 'Sauvegarde VolleyTracker' }).catch((err: unknown) => {
              if (!(err instanceof DOMException && err.name === 'AbortError')) void log('warn', 'sauvegarde', 'Partage du fichier impossible', err);
            })
          }
        >
          <ShareIcon size={18} /> Envoyer le fichier
        </Button>
      ) : null}
      {file && !busy ? (
        <a href={file.url} download={file.name} className="self-start text-sm font-semibold text-info-text underline">
          {file.partage ? `Ou le télécharger : ${file.name}` : `Télécharger encore ${file.name}`}
        </a>
      ) : null}
    </div>
  );
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const phraseId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [header, setHeader] = useState<BackupHeader | null>(null);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  function reset() {
    setFile(null);
    setHeader(null);
    setPhrase('');
    if (inputRef.current) inputRef.current.value = '';
  }

  async function choose(chosen: File | undefined) {
    setFeedback(null);
    setHeader(null);
    setFile(chosen ?? null);
    if (!chosen) return;
    try {
      setHeader(await readBackupInfo(chosen));
    } catch (err) {
      setFeedback({ tone: 'danger', text: errorText(err) });
      reset();
    }
  }

  async function run() {
    if (!file) return;
    setBusy(true);
    setFeedback({ tone: 'info', text: 'Déchiffrement et fusion en cours…' });
    try {
      const summary = await importBackup(file, phrase);
      await rechargerApresImport(summary);
      const changed =
        summary.changed + summary.kvUpdated.length === 0
          ? 'Tout était déjà à jour sur cet appareil.'
          : `${plural(summary.changed, 'élément ajouté ou mis à jour', 'éléments ajoutés ou mis à jour')}${
              summary.kvUpdated.length ? ', réglages compris' : ''
            }.`;
      const invalid = summary.invalid
        ? ` ${plural(summary.invalid, 'élément abîmé ignoré', 'éléments abîmés ignorés')} (détail dans le journal technique).`
        : '';
      setFeedback({ tone: 'ok', text: `Restauration terminée : ${changed}${invalid}` });
      reset();
      onDone();
    } catch (err) {
      setFeedback({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="m-0 flex items-center gap-2 font-display text-[17px] font-semibold">
        <UploadIcon size={18} /> Restaurer une sauvegarde
      </h3>
      <p className="m-0 text-sm leading-snug text-muted">
        Rien n’est effacé : pour chaque note, chantier ou réglage, la version la plus récente est gardée.
      </p>
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        aria-label="Fichier de sauvegarde"
        data-testid="fichier-sauvegarde"
        onChange={(e) => void choose(e.target.files?.[0])}
      />
      {!header ? (
        <Button className="self-start" disabled={busy} onClick={() => inputRef.current?.click()}>
          <UploadIcon size={18} /> Choisir le fichier
        </Button>
      ) : (
        <>
          <p className="m-0 text-sm text-soft">
            Sauvegarde du {formatDate(header.createdAt)}, faite avec la version {header.appVersion} de l’app.
          </p>
          <Field label="Phrase secrète de la sauvegarde" htmlFor={phraseId}>
            <input
              id={phraseId}
              type="password"
              autoComplete="current-password"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy || phrase.length === 0} onClick={() => void run()}>
              Restaurer
            </Button>
            <Button variant="ghost" disabled={busy} onClick={reset}>
              Annuler
            </Button>
          </div>
        </>
      )}
      <Message value={feedback} />
    </div>
  );
}
