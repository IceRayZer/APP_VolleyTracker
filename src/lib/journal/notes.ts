import { newId } from '../data/ids';
import {
  mediaSchema,
  noteSchema,
  type Contexte,
  type Note,
  type Segment,
} from '../data/schemas';
import { sujetsOf } from './analyse';
import { db } from '../store/db';
import { notes } from '../store/entities';
import { nextStamp } from '../store/entities';
import { enqueue } from '../store/queue';
import { useLiveQuery } from '../store/live';
import { compareNotes } from './search';
import type { Recording } from './audio';

/**
 * Le journal de bord côté données : enregistrer une note tout de suite (texte, audio, contexte),
 * puis laisser la file d'attente faire la transcription et l'analyse dès que possible.
 * Une note n'attend jamais le réseau pour être gardée.
 */

/** Appelé après chaque ajout dans la file : le moteur de la file se réveille (branché au démarrage). */
let wake: () => void = () => {};
export function onQueueChange(fn: () => void): void {
  wake = fn;
}

export interface NoteDraft {
  kind: Note['kind'];
  day: string;
  text: string;
  /** Vrai si tu as retouché le texte dicté. */
  edited?: boolean;
  transcript?: Note['transcript'];
  contexte?: Contexte;
  match?: Note['match'];
  /** Audio d'origine. */
  recording?: Recording;
  /** L'audio n'a pas encore été transcrit (enregistré sans réseau ou sans clé). */
  needsTranscription?: boolean;
  /** Bilan d'une séance faite en mode séance : la séance garde le lien vers la note. */
  seanceId?: string;
}

function clean<T extends Record<string, unknown>>(obj: T | undefined): T | undefined {
  if (!obj) return undefined;
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}

export async function saveNote(draft: NoteDraft, now = Date.now()): Promise<Note> {
  const id = newId('note', now);
  const text = draft.text.trim();
  const transcribe = Boolean(draft.recording && draft.needsTranscription);
  let audio: Note['audio'];
  let media: unknown;
  if (draft.recording) {
    const r = draft.recording;
    const mediaId = newId('media', now);
    media = mediaSchema.parse({
      id: mediaId,
      createdAt: now,
      updatedAt: now,
      kind: 'audio',
      ownerId: id,
      mimeType: r.mimeType,
      bytes: r.blob.size,
      durationMs: Math.round(r.durationMs),
      data: r.blob,
    });
    audio = { mediaId, mimeType: r.mimeType, durationMs: Math.round(r.durationMs), bytes: r.blob.size };
  }
  const contexte = clean(draft.contexte);
  const match = clean(draft.match);
  const note = noteSchema.parse({
    id,
    createdAt: now,
    updatedAt: now,
    kind: draft.kind,
    day: draft.day,
    text,
    edited: draft.edited ?? false,
    ...(draft.transcript ? { transcript: draft.transcript } : {}),
    ...(audio ? { audio } : {}),
    ...(contexte ? { contexte } : {}),
    ...(match ? { match } : {}),
    ...(draft.seanceId ? { links: { fiches: [], chantiers: [], seanceId: draft.seanceId } } : {}),
    pipeline: {
      transcription: transcribe ? 'en-attente' : 'sans-objet',
      analyse: transcribe || text ? 'en-attente' : 'sans-objet',
    },
  });
  await db.transaction('rw', [db.notes, db.media, db.jobs, db.seances], async () => {
    if (media) await db.media.put(media as never);
    await db.notes.put(note);
    if (draft.seanceId) {
      const seance = await db.seances.get(draft.seanceId);
      if (seance) await db.seances.put({ ...seance, noteId: id, updatedAt: Math.max(now, seance.updatedAt + 1) });
    }
    if (transcribe) await enqueue('transcription', id, now);
    else if (text) await enqueue('analyse', id, now);
  });
  wake();
  return note;
}

/** Nouveau texte (corrigé à la main) : l'analyse est refaite, sauf si tu avais retouché les étiquettes. */
export async function editNoteText(id: string, text: string): Promise<Note> {
  const trimmed = text.trim();
  let reanalyse = false;
  const note = await notes.update(id, (cur) => {
    if (cur.text === trimmed) return cur;
    const manual = cur.analysis?.editedAt !== undefined;
    reanalyse = Boolean(trimmed) && !manual && cur.pipeline.transcription !== 'en-attente';
    return {
      ...cur,
      text: trimmed,
      edited: true,
      pipeline: {
        ...cur.pipeline,
        analyse: !trimmed ? 'sans-objet' : reanalyse ? 'en-attente' : cur.analysis ? 'faite' : 'en-attente',
      },
    };
  });
  if (reanalyse) {
    await enqueue('analyse', id);
    wake();
  }
  return note;
}

/** Relance l'analyse (bouton « Relancer l'analyse » ou après un échec). Tes retouches sont remplacées. */
export async function reanalyse(id: string): Promise<void> {
  await notes.update(id, (cur) => ({ ...cur, pipeline: { ...cur.pipeline, analyse: 'en-attente' } }));
  await enqueue('analyse', id);
  wake();
}

/** Relance ce qui a échoué sur cette note (transcription ou analyse). */
export async function retryNote(id: string): Promise<void> {
  const note = await notes.get(id);
  if (!note) return;
  const kind = note.pipeline.transcription === 'echec' ? 'transcription' : 'analyse';
  await notes.update(id, (cur) => ({
    ...cur,
    pipeline: {
      transcription: cur.pipeline.transcription === 'echec' ? 'en-attente' : cur.pipeline.transcription,
      analyse: cur.pipeline.analyse === 'echec' || kind === 'transcription' ? 'en-attente' : cur.pipeline.analyse,
    },
  }));
  await enqueue(kind, id);
  wake();
}

function changeSegments(id: string, fn: (segments: Segment[]) => Segment[]): Promise<Note> {
  return notes.update(id, (cur) => {
    if (!cur.analysis) return cur;
    const segments = fn(cur.analysis.segments);
    return {
      ...cur,
      analysis: { ...cur.analysis, segments, editedAt: nextStamp(cur.analysis.editedAt) },
      sujets: sujetsOf(segments),
    };
  });
}

export function editSegment(id: string, index: number, patch: Partial<Segment>): Promise<Note> {
  return changeSegments(id, (segs) => segs.map((s, i) => (i === index ? { ...s, ...patch } : s)));
}

export function deleteSegment(id: string, index: number): Promise<Note> {
  return changeSegments(id, (segs) => segs.filter((_, i) => i !== index));
}

/** Marque une question résolue (ou la rouvre) : elle quitte « Mes questions » sans changer l'analyse. */
export function setQuestionResolved(id: string, index: number, resolved: boolean): Promise<Note> {
  return notes.update(id, (cur) => {
    if (!cur.analysis) return cur;
    const segments = cur.analysis.segments.map((s, i) => {
      if (i !== index) return s;
      const { resolueLe: _old, ...rest } = s;
      return resolved ? { ...rest, resolueLe: Date.now() } : rest;
    });
    return { ...cur, analysis: { ...cur.analysis, segments } };
  });
}

/** Change le contexte, le jour ou les infos de match d'une note. */
export function editNoteInfo(
  id: string,
  change: { day?: string; contexte?: Contexte | undefined; match?: Note['match'] | undefined },
): Promise<Note> {
  return notes.update(id, (cur) => {
    const next: Note = { ...cur, ...(change.day ? { day: change.day } : {}) };
    if ('contexte' in change) {
      const c = clean(change.contexte);
      if (c) next.contexte = c;
      else delete next.contexte;
    }
    if ('match' in change) {
      const m = clean(change.match);
      if (m) next.match = m;
      else delete next.match;
    }
    return next;
  });
}

/** Suppression douce de la note et de son audio ; ses tâches en attente sont retirées. */
export async function deleteNote(id: string): Promise<void> {
  await db.transaction('rw', [db.notes, db.media, db.jobs], async () => {
    await notes.remove(id);
    const now = Date.now();
    await db.media
      .where('ownerId')
      .equals(id)
      .modify((m) => {
        if (m.deletedAt === undefined) {
          m.deletedAt = Math.max(now, m.updatedAt + 1);
          m.updatedAt = m.deletedAt;
        }
      });
    await db.jobs.filter((j) => j.targetId === id).delete();
  });
}

export async function getAudio(mediaId: string): Promise<Blob | null> {
  const media = await db.media.get(mediaId);
  return media && media.deletedAt === undefined ? media.data : null;
}

/** Toutes les notes, de la plus récente à la plus ancienne, mises à jour en direct. */
export function useNotes(): Note[] | undefined {
  return useLiveQuery(async () => (await notes.all()).sort(compareNotes), []);
}

export function useNote(id: string): Note | null | undefined {
  return useLiveQuery(async () => (await notes.get(id)) ?? null, [id]);
}

/** Tâches en attente pour le journal : sert au bandeau « 1 note attend le réseau ». */
export function useJournalJobs() {
  return useLiveQuery(
    () => db.jobs.filter((j) => j.kind === 'transcription' || j.kind === 'analyse').toArray(),
    [],
  );
}
