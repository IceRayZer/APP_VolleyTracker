import { beforeEach, describe, expect, it } from 'vitest';
import { AIError } from '../ai/errors';
import type { TranscribeRequest, TranscribeResult } from '../ai/transcribe';
import type { Analysis, Note } from '../data/schemas';
import { db } from '../store/db';
import { notes, seances } from '../store/entities';
import { MAX_ATTEMPTS } from '../store/queue';
import {
  deleteNote,
  editNoteText,
  editSegment,
  reanalyse,
  retryNote,
  saveNote,
  setQuestionResolved,
} from './notes';
import { createJournalHandlers, markGivenUp, type PipelineDeps } from './pipeline';
import { createQueueWorker } from './worker';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const recording = { blob: new Blob([new Uint8Array([9, 9, 9])], { type: 'audio/webm' }), mimeType: 'audio/webm', durationMs: 4200 };

function analysisFor(note: Note): Analysis {
  const first = note.text.split(/[.!?]/)[0] ?? note.text;
  return {
    at: Date.now(),
    provider: 'gemini',
    model: 'test',
    promptVersion: 1,
    resume: 'Résumé.',
    segments: [{ etiquette: 'positif', sujet: 'service', locuteur: 'moi', citation: first }],
  };
}

function setup(over: Partial<PipelineDeps> = {}) {
  const seen = { transcribe: [] as TranscribeRequest[], analyse: [] as string[] };
  const deps: PipelineDeps = {
    analyse: async (note) => {
      seen.analyse.push(note.text);
      return analysisFor(note);
    },
    transcribe: async (req): Promise<TranscribeResult> => {
      seen.transcribe.push(req);
      return { text: 'Mes services passaient bien.', provider: 'gemini', model: 'gemini-3.5-transcribe', engine: 'gemini-transcribe' };
    },
    mode: () => 'SMART',
    vocabulary: ['manchette'],
    ...over,
  };
  let offset = 0;
  const worker = createQueueWorker({
    owner: 'onglet-test',
    handlers: createJournalHandlers(deps),
    onGiveUp: markGivenUp,
    log: () => {},
    now: () => Date.now() + offset,
  });
  return { worker, seen, advance: (ms: number) => (offset += ms) };
}

describe('journal : enregistrement et file d’attente', () => {
  it('note écrite : gardée tout de suite, puis analysée', async () => {
    const { worker, seen } = setup();
    const note = await saveNote({ kind: 'rapide', day: '2026-12-15', text: '  Service au top. Réception moyenne.  ' });
    expect(note.text).toBe('Service au top. Réception moyenne.');
    expect(note.pipeline).toEqual({ transcription: 'sans-objet', analyse: 'en-attente' });
    await worker.drain();
    const after = await notes.get(note.id);
    expect(after?.pipeline.analyse).toBe('faite');
    expect(after?.sujets).toEqual(['service']);
    expect(after?.analysis?.segments[0]?.citation).toBe('Service au top');
    expect(seen.analyse).toEqual(['Service au top. Réception moyenne.']);
    expect(await db.jobs.count()).toBe(0);
  });

  it('note vocale sans réseau : audio gardé, transcrit puis analysé au retour du réseau', async () => {
    let online = false;
    const { worker, seen, advance } = setup({
      transcribe: async (req) => {
        if (!online) throw new AIError('offline');
        seen.transcribe.push(req);
        return { text: 'Mes services passaient bien.', provider: 'groq', model: 'whisper-large-v3-turbo', engine: 'groq-whisper' };
      },
    });
    const note = await saveNote({ kind: 'bilan', day: '2026-12-15', text: 'Ce qui a coincé : la réception.', recording, needsTranscription: true });
    expect(note.audio).toMatchObject({ mimeType: 'audio/webm', bytes: 3, durationMs: 4200 });
    expect(note.pipeline).toEqual({ transcription: 'en-attente', analyse: 'en-attente' });
    const media = await db.media.get(note.audio!.mediaId);
    expect(media?.ownerId).toBe(note.id);

    await worker.drain();
    expect((await notes.get(note.id))?.pipeline.transcription).toBe('en-attente');
    const job = (await db.jobs.toArray())[0];
    expect(job).toMatchObject({ kind: 'transcription', status: 'en-attente', attempts: 0 });

    online = true;
    advance(61_000);
    await worker.drain();
    const after = await notes.get(note.id);
    expect(after?.text).toBe('Ce qui a coincé : la réception.\n\nMes services passaient bien.');
    expect(after?.transcript).toMatchObject({ engine: 'groq-whisper', clean: 'Mes services passaient bien.' });
    expect(after?.pipeline).toEqual({ transcription: 'faite', analyse: 'faite' });
    expect(seen.transcribe[0]?.mimeType).toBe('audio/webm');
    expect(await db.jobs.count()).toBe(0);
  });

  it('échecs répétés : la note passe en échec, « Réessayer » la relance', async () => {
    let broken = true;
    const { worker, advance } = setup({
      analyse: async (note) => {
        if (broken) throw new AIError('server', { provider: 'gemini' });
        return analysisFor(note);
      },
    });
    const note = await saveNote({ kind: 'rapide', day: '2026-12-15', text: 'Bonne séance.' });
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await worker.drain();
      advance(2 * 60 * 60_000);
    }
    expect((await notes.get(note.id))?.pipeline.analyse).toBe('echec');
    expect((await db.jobs.toArray())[0]?.status).toBe('echec');
    broken = false;
    await retryNote(note.id);
    await worker.drain();
    expect((await notes.get(note.id))?.pipeline.analyse).toBe('faite');
  });

  it('texte corrigé : nouvelle analyse, sauf si tu as retouché les étiquettes', async () => {
    const { worker, seen } = setup();
    const note = await saveNote({ kind: 'rapide', day: '2026-12-15', text: 'Service raté.' });
    await worker.drain();
    await editNoteText(note.id, 'Service réussi.');
    expect((await notes.get(note.id))?.edited).toBe(true);
    await worker.drain();
    expect(seen.analyse).toEqual(['Service raté.', 'Service réussi.']);

    await editSegment(note.id, 0, { etiquette: 'a-travailler' });
    await editNoteText(note.id, 'Service réussi, enfin.');
    await worker.drain();
    expect(seen.analyse).toHaveLength(2);
    const after = await notes.get(note.id);
    expect(after?.analysis?.segments[0]?.etiquette).toBe('a-travailler');
    expect(after?.analysis?.editedAt).toBeTypeOf('number');

    await reanalyse(note.id);
    await worker.drain();
    expect(seen.analyse).toHaveLength(3);
  });

  it('texte changé pendant l’analyse : le résultat périmé est jeté, la bonne version est analysée', async () => {
    let editDuring = true;
    let noteId = '';
    const { worker, seen } = setup({
      analyse: async (note) => {
        seen.analyse.push(note.text);
        if (editDuring) {
          editDuring = false;
          await editNoteText(noteId, 'Version corrigée.');
        }
        return analysisFor(note);
      },
    });
    noteId = (await saveNote({ kind: 'rapide', day: '2026-12-15', text: 'Première version.' })).id;
    await worker.drain();
    expect(seen.analyse).toEqual(['Première version.', 'Version corrigée.']);
    expect((await notes.get(noteId))?.analysis?.segments[0]?.citation).toBe('Version corrigée');
  });

  it('question résolue, puis note supprimée avec son audio et ses tâches', async () => {
    const note = await saveNote({ kind: 'rapide', day: '2026-12-15', text: 'Faut-il sauter ?', recording, needsTranscription: true });
    await notes.update(note.id, (cur) => ({
      ...cur,
      analysis: { at: 1, provider: 'p', model: 'm', promptVersion: 1, segments: [{ etiquette: 'question', sujet: 'service', locuteur: 'moi', citation: 'Faut-il sauter ?' }] },
    }));
    await setQuestionResolved(note.id, 0, true);
    expect((await notes.get(note.id))?.analysis?.segments[0]?.resolueLe).toBeTypeOf('number');
    await setQuestionResolved(note.id, 0, false);
    expect((await notes.get(note.id))?.analysis?.segments[0]?.resolueLe).toBeUndefined();

    await deleteNote(note.id);
    expect(await notes.get(note.id)).toBeUndefined();
    expect((await db.media.get(note.audio!.mediaId))?.deletedAt).toBeTypeOf('number');
    expect(await db.jobs.count()).toBe(0);
  });

  it('rien à analyser dans une note vide', async () => {
    const note = await saveNote({ kind: 'rapide', day: '2026-12-15', text: '   ' });
    expect(note.pipeline).toEqual({ transcription: 'sans-objet', analyse: 'sans-objet' });
    expect(await db.jobs.count()).toBe(0);
  });
});

describe('bilan d’une séance', () => {
  it('relie la note et la séance dans les deux sens', async () => {
    const seance = await seances.create({ date: '2026-12-17', titre: 'Renfo', origine: 'coach', blocs: [], statut: 'faite' });
    const note = await saveNote({ kind: 'bilan', day: '2026-12-17', text: 'Bonne séance.', seanceId: seance.id });
    expect(note.links.seanceId).toBe(seance.id);
    const relue = await seances.get(seance.id);
    expect(relue?.noteId).toBe(note.id);
    expect(relue!.updatedAt).toBeGreaterThan(seance.updatedAt - 1);
  });
});
