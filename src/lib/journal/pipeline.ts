import type { TranscribeRequest, TranscribeResult } from '../ai/transcribe';
import type { Analysis, Job, JobKind, Note } from '../data/schemas';
import { notes } from '../store/entities';
import { enqueue, type JobFailure } from '../store/queue';
import { sujetsOf } from './analyse';
import { getAudio } from './notes';
import type { JobHandler } from './worker';

/**
 * Ce que fait la file d'attente pour le journal :
 * - transcription : l'audio gardé sans réseau devient du texte, ajouté à la suite de la note ;
 * - analyse : étiquettes, sujets et résumé posés sur la note.
 * Si la note a changé pendant le travail, le résultat est jeté et une nouvelle analyse passe.
 */

export interface PipelineDeps {
  analyse(note: Note, signal: AbortSignal): Promise<Analysis>;
  transcribe(req: TranscribeRequest): Promise<TranscribeResult>;
  mode(): 'SMART' | 'VERBATIM';
  vocabulary: string[];
  now?(): number;
}

export function createJournalHandlers(deps: PipelineDeps): Partial<Record<JobKind, JobHandler>> {
  const now = deps.now ?? (() => Date.now());
  return {
    async transcription(job, { signal }) {
      const note = await notes.get(job.targetId);
      if (!note || !note.audio || note.pipeline.transcription !== 'en-attente') return;
      const audio = await getAudio(note.audio.mediaId);
      if (!audio) {
        await notes.update(note.id, (cur) => ({ ...cur, pipeline: { ...cur.pipeline, transcription: 'echec' } }));
        return;
      }
      const mode = deps.mode();
      const result = await deps.transcribe({
        audio,
        mimeType: note.audio.mimeType,
        mode,
        vocabulary: deps.vocabulary,
        signal,
      });
      let analyse = false;
      await notes.update(note.id, (cur) => {
        const text = [cur.text.trim(), result.text.trim()].filter(Boolean).join('\n\n');
        analyse = text.length > 0;
        return {
          ...cur,
          text,
          transcript: {
            engine: result.engine,
            model: result.model,
            ...(result.engine === 'gemini-transcribe' ? { mode } : {}),
            at: now(),
            clean: result.text,
          },
          pipeline: { transcription: 'faite', analyse: analyse ? 'en-attente' : 'sans-objet' },
        };
      });
      if (analyse) await enqueue('analyse', note.id, now());
    },

    async analyse(job, { signal }) {
      const note = await notes.get(job.targetId);
      // La transcription relancera l'analyse quand le texte sera là.
      if (!note || note.pipeline.transcription === 'en-attente') return;
      if (!note.text.trim()) {
        await notes.update(note.id, (cur) => ({ ...cur, pipeline: { ...cur.pipeline, analyse: 'sans-objet' } }));
        return;
      }
      const analysis = await deps.analyse(note, signal);
      await notes.update(note.id, (cur) => {
        // Texte retouché entre-temps : une nouvelle analyse est déjà dans la file.
        if (cur.text !== note.text) return cur;
        return {
          ...cur,
          analysis,
          sujets: sujetsOf(analysis.segments),
          pipeline: { ...cur.pipeline, analyse: 'faite' },
        };
      });
    },
  };
}

/** Après trop d'échecs : la note l'affiche, avec un bouton « Réessayer ». */
export async function markGivenUp(job: Job, _failure: JobFailure): Promise<void> {
  if (job.kind !== 'transcription' && job.kind !== 'analyse') return;
  const note = await notes.get(job.targetId);
  if (!note) return;
  await notes.update(note.id, (cur) => ({
    ...cur,
    pipeline: { ...cur.pipeline, [job.kind]: 'echec' },
  }));
}
