import Dexie from 'dexie';
import { ai } from '../ai';
import { pickModel } from '../ai/models';
import { createTranscriber } from '../ai/transcribe';
import { VOLLEY_VOCABULARY } from '../dictation/vocabulary';
import { log } from '../log/techlog';
import { onlineStore } from '../platform/online';
import { db } from '../store/db';
import { wakeUp } from '../store/queue';
import { getKey, secretsStore } from '../store/secrets';
import { settingsStore } from '../store/settings';
import { analyseNote } from './analyse';
import { onQueueChange } from './notes';
import { createJournalHandlers, markGivenUp } from './pipeline';
import { createQueueWorker } from './worker';

/**
 * Branchement de la file d'attente du journal dans l'app : elle tourne en arrière-plan tant que
 * l'app est ouverte, et repart au retour du réseau, quand une clé est ajoutée ou déverrouillée,
 * et quand l'app revient au premier plan.
 */

const journalLog = (level: 'info' | 'warn' | 'error', message: string, detail?: unknown) =>
  void log(level, 'journal', message, detail);

export const transcribe = createTranscriber({
  getKey,
  keyState: (p) => secretsStore.get().keys[p].state,
  isOnline: () => onlineStore.get(),
  fallbackModel: () => {
    const s = settingsStore.get();
    return pickModel('gemini', 'analyse', s.modelOverrides.gemini, s.resolvedModels.gemini);
  },
  log: journalLog,
});

const owner = `onglet_${Math.random().toString(36).slice(2, 10)}`;

export const journalWorker = createQueueWorker({
  owner,
  handlers: createJournalHandlers({
    analyse: (note, signal) => analyseNote(note, ai, { signal }),
    transcribe,
    mode: () => settingsStore.get().dictation.mode,
    vocabulary: VOLLEY_VOCABULARY,
  }),
  onGiveUp: markGivenUp,
  log: journalLog,
});

const MIN_DELAY = 1_000;
const MAX_DELAY = 10 * 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Prochain réveil : la tâche en attente la plus proche, ou un verrou qui expire. */
async function scheduleNext(): Promise<void> {
  clearTimeout(timer);
  const next = await db.jobs
    .where('[status+notBefore]')
    .between(['en-attente', Dexie.minKey], ['en-attente', Dexie.maxKey])
    .first();
  const lease = await db.jobs
    .where('[status+notBefore]')
    .between(['en-cours', Dexie.minKey], ['en-cours', Dexie.maxKey])
    .toArray();
  const times = [next?.notBefore, ...lease.map((j) => j.lease?.until)].filter((t): t is number => t !== undefined);
  if (times.length === 0) return;
  const delay = Math.min(MAX_DELAY, Math.max(MIN_DELAY, Math.min(...times) - Date.now()));
  timer = setTimeout(() => void run(), delay);
}

async function run(): Promise<void> {
  try {
    await journalWorker.drain();
    await scheduleNext();
  } catch (err) {
    journalLog('error', 'File d’attente du journal', err);
  }
}

/** Relance tout de suite ce qui attendait (réseau revenu, clé ajoutée). */
async function wakeAndRun(): Promise<void> {
  await wakeUp();
  await run();
}

let started = false;

export function startJournalQueue(): void {
  if (started) return;
  started = true;
  onQueueChange(() => void run());
  window.addEventListener('online', () => void wakeAndRun());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void run();
  });
  let previous = secretsStore.get().keys;
  secretsStore.subscribe(() => {
    const keys = secretsStore.get().keys;
    const newlyReady = (['gemini', 'groq'] as const).some(
      (p) => keys[p].state === 'ready' && previous[p].state !== 'ready',
    );
    previous = keys;
    if (newlyReady) void wakeAndRun();
  });
  setTimeout(() => void run(), 1_500);
}
