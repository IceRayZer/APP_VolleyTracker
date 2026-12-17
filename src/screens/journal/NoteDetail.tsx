import { useEffect, useId, useState } from 'react';
import { href } from '../../app/router';
import { CheckIcon, ChevronIcon, PencilIcon, RefreshIcon, TrashIcon } from '../../components/icons';
import { Screen } from '../../components/Shell';
import { Banner, Button, Card, cx, Eyebrow, inputClass } from '../../components/ui';
import { useAIMode } from '../../lib/ai';
import { isoDay } from '../../lib/data/dates';
import type { Job, Note, Segment } from '../../lib/data/schemas';
import {
  ETIQUETTE_LABELS,
  ETIQUETTES,
  LOCUTEUR_LABELS,
  LOCUTEURS,
  POSTE_LABELS,
  SUJET_LABELS,
  SUJETS,
  type Etiquette,
  type Locuteur,
  type Sujet,
} from '../../lib/data/vocab';
import { formatDuration } from '../../lib/journal/audio';
import {
  deleteNote,
  deleteSegment,
  editNoteInfo,
  editNoteText,
  editSegment,
  getAudio,
  reanalyse,
  retryNote,
  setQuestionResolved,
  useNote,
} from '../../lib/journal/notes';
import { findLoose } from '../../lib/journal/text';
import { useOnline } from '../../lib/platform/online';
import { db } from '../../lib/store/db';
import { useLiveQuery } from '../../lib/store/live';
import { ContextFields, formatDayLong, noteTypeLabel, StatusChip, tagClass } from './parts';

/** Une note : écouter, corriger le texte, retoucher les étiquettes, marquer une question résolue. */

function AudioPlayer({ mediaId, durationMs }: { mediaId: string; durationMs: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    void getAudio(mediaId).then((blob) => {
      if (cancelled) return;
      if (!blob) {
        setMissing(true);
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mediaId]);
  if (missing) return <p className="m-0 text-sm text-muted">L’audio de cette note n’est plus sur cet appareil.</p>;
  return (
    <div className="flex flex-col gap-1">
      {url ? (
        <audio controls preload="metadata" src={url} className="w-full" data-testid="audio-note">
          <track kind="captions" />
        </audio>
      ) : (
        <div className="h-[54px] rounded-full bg-surface-2" />
      )}
      <span className="text-xs text-faint">Audio d’origine · {formatDuration(durationMs)}</span>
    </div>
  );
}

function reasonFor(job: Job | undefined, online: boolean, aiReason: string | undefined): string {
  const kind = job?.lastError?.kind;
  if (!online || kind === 'offline') return 'Hors ligne : ça repartira tout seul au retour du réseau.';
  if (aiReason === 'no-key' || kind === 'no-key') return 'Ajoute ta clé IA gratuite dans les réglages : ça partira tout seul ensuite.';
  if (aiReason === 'locked' || kind === 'locked') return 'Ta clé IA est verrouillée : tape ton code dans les réglages.';
  if (aiReason === 'quota' || kind === 'quota') return 'Quota gratuit atteint pour le moment : ça repartira tout seul plus tard.';
  if (kind) return `Nouvel essai bientôt (${job?.lastError?.message ?? kind}).`;
  return '';
}

function PipelineBanner({ note, jobs }: { note: Note; jobs: Job[] }) {
  const online = useOnline();
  const ai = useAIMode();
  const { transcription, analyse } = note.pipeline;
  const step = transcription === 'echec' || transcription === 'en-attente' ? 'transcription' : 'analyse';
  const state = step === 'transcription' ? transcription : analyse;
  const job = jobs.find((j) => j.kind === step);
  const what = step === 'transcription' ? 'La transcription de l’audio' : 'L’analyse';
  if (state === 'echec') {
    return (
      <Banner
        tone="danger"
        action={
          <button type="button" className="min-h-11 shrink-0 font-semibold underline" onClick={() => void retryNote(note.id)}>
            Réessayer
          </button>
        }
      >
        {what} a échoué{job?.lastError ? ` : ${job.lastError.message}` : '.'}
      </Banner>
    );
  }
  if (state !== 'en-attente') return null;
  const reason = reasonFor(job, online, ai.level === 'degrade' ? ai.reason : undefined);
  const waiting = Boolean(reason);
  const label = step === 'transcription' ? 'Transcription de l’audio' : 'Analyse';
  const needsSettings = reason.includes('réglages');
  return (
    <Banner
      tone={waiting ? 'warn' : 'info'}
      action={
        needsSettings ? (
          <a href={href('reglages')} className="shrink-0 font-semibold underline">
            Réglages
          </a>
        ) : undefined
      }
    >
      {waiting ? `${label} en attente. ${reason}` : `${label} en cours…`}
    </Banner>
  );
}

/** Petite étiquette qui ouvre la liste native du téléphone quand on la touche. */
function ChipSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  className: string;
}) {
  return (
    <span
      className={cx(
        'relative inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-xs font-semibold focus-within:outline-2 focus-within:outline-accent',
        className,
      )}
    >
      {options.find((o) => o.value === value)?.label ?? value}
      <ChevronIcon size={12} className="rotate-90 opacity-70" />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

function SegmentRow({ note, segment, index }: { note: Note; segment: Segment; index: number }) {
  return (
    <li className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3" data-testid="morceau">
      <p className={cx('m-0 text-[15px] leading-relaxed', segment.resolueLe !== undefined && 'text-muted line-through')}>
        « {segment.citation} »
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <ChipSelect
          label="Étiquette"
          value={segment.etiquette}
          options={ETIQUETTES.map((t) => ({ value: t, label: ETIQUETTE_LABELS[t] }))}
          onChange={(etiquette: Etiquette) => void editSegment(note.id, index, { etiquette })}
          className={tagClass(segment.etiquette)}
        />
        <ChipSelect
          label="Sujet"
          value={segment.sujet}
          options={SUJETS.map((s) => ({ value: s, label: SUJET_LABELS[s] }))}
          onChange={(sujet: Sujet) => void editSegment(note.id, index, { sujet })}
          className="bg-surface text-soft"
        />
        <ChipSelect
          label="Qui parle"
          value={segment.locuteur}
          options={LOCUTEURS.map((l) => ({ value: l, label: LOCUTEUR_LABELS[l] }))}
          onChange={(locuteur: Locuteur) => void editSegment(note.id, index, { locuteur })}
          className="bg-surface text-soft"
        />
        <span className="flex-1" />
        {segment.etiquette === 'question' ? (
          <button
            type="button"
            onClick={() => void setQuestionResolved(note.id, index, segment.resolueLe === undefined)}
            className="flex min-h-10 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-soft"
          >
            {segment.resolueLe === undefined ? (
              <>
                <CheckIcon size={14} /> Résolue
              </>
            ) : (
              'Rouvrir'
            )}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Retirer ce morceau"
          onClick={() => void deleteSegment(note.id, index)}
          className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:text-danger"
        >
          <TrashIcon size={16} />
        </button>
      </div>
    </li>
  );
}

function TextCard({ note }: { note: Note }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.text);
  if (editing) {
    return (
      <Card>
        <textarea
          aria-label="Texte de la note"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={Math.min(16, Math.max(5, draft.split('\n').length + 2))}
          className="w-full resize-y rounded-xl border border-line bg-bg p-3 text-[16px] leading-relaxed text-text focus:border-accent focus:outline-none"
        />
        <div className="flex gap-2">
          <Button
            variant="primary"
            onClick={() => {
              void editNoteText(note.id, draft).then(() => setEditing(false));
            }}
          >
            Enregistrer
          </Button>
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Annuler
          </Button>
        </div>
      </Card>
    );
  }
  return (
    <Card>
      {note.text ? (
        <p className="m-0 text-[16px] leading-relaxed whitespace-pre-wrap" data-testid="texte-note">
          {note.text}
        </p>
      ) : (
        <p className="m-0 text-[15px] text-muted italic">
          {note.pipeline.transcription === 'en-attente' ? 'Le texte arrivera après la transcription de l’audio.' : 'Note vide.'}
        </p>
      )}
      <div>
        <Button
          variant="ghost"
          className="min-h-10 px-0"
          onClick={() => {
            setDraft(note.text);
            setEditing(true);
          }}
        >
          <PencilIcon size={16} /> Corriger le texte
        </Button>
      </div>
    </Card>
  );
}

function InfoCard({ note }: { note: Note }) {
  const id = useId();
  return (
    <details className="rounded-2xl border border-line bg-surface p-4">
      <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Jour et contexte</summary>
      <div className="mt-3 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <label htmlFor={`${id}-jour`} className="shrink-0 text-sm text-soft">
            Jour de la séance
          </label>
          <input
            id={`${id}-jour`}
            type="date"
            value={note.day}
            max={isoDay()}
            onChange={(e) => e.target.value && void editNoteInfo(note.id, { day: e.target.value })}
            className={cx(inputClass, 'h-11 w-auto flex-1')}
          />
        </div>
        <ContextFields
          value={note.contexte ?? {}}
          onChange={(c) => void editNoteInfo(note.id, { contexte: c })}
          showSeance={note.kind !== 'match'}
        />
      </div>
    </details>
  );
}

export function NoteDetail({ id }: { id: string }) {
  const note = useNote(id);
  const online = useOnline();
  const ai = useAIMode();
  const jobs = useLiveQuery(() => db.jobs.filter((j) => j.targetId === id).toArray(), [id]) ?? [];
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (note === undefined) {
    return (
      <Screen title="Note" route="journal" back backTo="journal">
        <div className="h-40" />
      </Screen>
    );
  }
  if (note === null) {
    return (
      <Screen title="Note" route="journal" back backTo="journal">
        <Card>
          <p className="m-0 text-[15px] text-soft">Cette note n’existe plus.</p>
        </Card>
      </Screen>
    );
  }

  const segments = note.analysis?.segments ?? [];
  const outdated = Boolean(note.text && segments.some((s) => !findLoose(note.text, s.citation)));
  const m = note.match;
  const matchLine = m
    ? [
        m.adversaire ? `Contre ${m.adversaire}` : '',
        m.score ?? '',
        m.resultat ? { victoire: 'Victoire', defaite: 'Défaite', nul: 'Nul' }[m.resultat] : '',
        m.poste ? `Poste : ${POSTE_LABELS[m.poste]}` : '',
      ].filter(Boolean)
    : [];

  return (
    <Screen
      title={formatDayLong(note.day)}
      subtitle={noteTypeLabel(note)}
      route="journal"
      back
      backTo="journal"
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip note={note} ai={ai} online={online} />
        {matchLine.length ? <span className="text-sm text-muted">{matchLine.join(' · ')}</span> : null}
      </div>

      <PipelineBanner note={note} jobs={jobs} />

      {note.audio ? <AudioPlayer mediaId={note.audio.mediaId} durationMs={note.audio.durationMs} /> : null}

      <TextCard note={note} />

      {note.analysis ? (
        <section className="flex flex-col gap-3" aria-label="Analyse">
          <Eyebrow>Ce que l’IA a relevé</Eyebrow>
          {note.analysis.resume ? (
            <p className="m-0 text-[15px] leading-relaxed text-soft italic" data-testid="resume-note">
              {note.analysis.resume}
            </p>
          ) : null}
          {outdated ? (
            <Banner
              tone="warn"
              action={
                <button type="button" className="min-h-11 shrink-0 font-semibold underline" onClick={() => void reanalyse(note.id)}>
                  Relancer
                </button>
              }
            >
              Le texte a changé depuis l’analyse.
            </Banner>
          ) : null}
          {segments.length ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {segments.map((s, i) => (
                <SegmentRow key={`${i}-${s.citation}`} note={note} segment={s} index={i} />
              ))}
            </ul>
          ) : (
            <p className="m-0 text-sm text-muted">Rien de particulier relevé dans cette note.</p>
          )}
          <p className="m-0 text-xs leading-snug text-faint">
            Touche une étiquette, un sujet ou « qui parle » pour corriger.
            {note.analysis.editedAt ? ' Tu as retouché cette analyse : elle n’est plus refaite automatiquement.' : ''}
          </p>
        </section>
      ) : null}

      <InfoCard note={note} />

      <div className="flex flex-wrap gap-2">
        <Button disabled={!note.text || note.pipeline.analyse === 'en-attente'} onClick={() => void reanalyse(note.id)}>
          <RefreshIcon size={18} /> Relancer l’analyse
        </Button>
        {confirmDelete ? (
          <>
            <Button
              variant="danger"
              onClick={() => {
                void deleteNote(note.id).then(() => {
                  window.location.hash = href('journal');
                });
              }}
            >
              Oui, supprimer
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Annuler
            </Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            <TrashIcon size={18} /> Supprimer la note
          </Button>
        )}
      </div>
    </Screen>
  );
}
