import { z } from 'zod';
import { formatBytes, isStandalone, platform, storageInfo } from '../platform/device';
import { db } from '../store/db';
import { observable } from '../store/observable';
import { recognitionCtor } from './web-speech';

/** Essais du banc de dictée, gardés sur l'appareil pour choisir le meilleur moteur. */

export const trialSchema = z.object({
  id: z.string(),
  at: z.number(),
  engine: z.enum(['gemini-live', 'web-speech']),
  mode: z.enum(['SMART', 'VERBATIM']).optional(),
  model: z.string().optional(),
  /** Durée d'écoute, en ms. */
  durationMs: z.number(),
  /** Du toucher sur le micro aux premiers mots affichés, en ms. */
  firstTextMs: z.number().nullable(),
  finals: z.number(),
  words: z.number(),
  edits: z.number(),
  rating: z.number().min(1).max(5).nullable(),
  context: z.enum(['calme', 'essouffle', 'bruit']).nullable(),
  error: z.string().optional(),
  text: z.string(),
  debug: z.array(z.string()),
});

export type Trial = z.infer<typeof trialSchema>;

const KEY = 'banc-dictee';
const MAX_TRIALS = 60;

export const trialsStore = observable<Trial[]>([]);

export async function loadTrials(): Promise<Trial[]> {
  const rec = await db.kv.get(KEY);
  const parsed = z.array(trialSchema).safeParse(rec?.value ?? []);
  const trials = parsed.success ? parsed.data : [];
  trialsStore.set(trials);
  return trials;
}

async function persist(trials: Trial[]) {
  trialsStore.set(trials);
  await db.kv.put({ key: KEY, value: trials, updatedAt: Date.now() });
}

export async function saveTrial(trial: Trial): Promise<void> {
  const others = trialsStore.get().filter((t) => t.id !== trial.id);
  await persist([trial, ...others].slice(0, MAX_TRIALS));
}

export async function clearTrials(): Promise<void> {
  await persist([]);
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export interface EngineSummary {
  engine: Trial['engine'];
  count: number;
  avgRating: number | null;
  medianFirstTextMs: number | null;
  editsPer100Words: number | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? null) : Math.round(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
}

export function summarize(trials: Trial[]): EngineSummary[] {
  return (['gemini-live', 'web-speech'] as const)
    .map((engine) => {
      const list = trials.filter((t) => t.engine === engine && !t.error);
      const rated = list.map((t) => t.rating).filter((r): r is number => r !== null);
      const words = list.reduce((n, t) => n + t.words, 0);
      const edits = list.reduce((n, t) => n + t.edits, 0);
      return {
        engine,
        count: list.length,
        avgRating: rated.length ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : null,
        medianFirstTextMs: median(list.map((t) => t.firstTextMs).filter((v): v is number => v !== null)),
        editsPer100Words: words > 0 ? Math.round((edits / words) * 1000) / 10 : null,
      };
    })
    .filter((s) => s.count > 0);
}

export interface Capabilities {
  platform: string;
  standalone: boolean;
  userAgent: string;
  webSpeech: boolean;
  audioWorklet: boolean;
  webGpu: 'oui' | 'non' | 'adaptateur absent';
  deviceMemoryGb: number | null;
  cores: number | null;
  storagePersisted: boolean | null;
  storageQuota: string;
}

export async function detectCapabilities(): Promise<Capabilities> {
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> }; deviceMemory?: number };
  let webGpu: Capabilities['webGpu'] = 'non';
  if (nav.gpu) {
    try {
      webGpu = (await nav.gpu.requestAdapter()) ? 'oui' : 'adaptateur absent';
    } catch {
      webGpu = 'adaptateur absent';
    }
  }
  const storage = await storageInfo();
  return {
    platform: platform(),
    standalone: isStandalone(),
    userAgent: navigator.userAgent,
    webSpeech: recognitionCtor() !== null,
    audioWorklet: typeof AudioWorkletNode !== 'undefined',
    webGpu,
    deviceMemoryGb: nav.deviceMemory ?? null,
    cores: navigator.hardwareConcurrency ?? null,
    storagePersisted: storage.persisted,
    storageQuota: formatBytes(storage.quota),
  };
}

const ENGINE_NAMES = { 'gemini-live': 'Gemini en direct', 'web-speech': 'Navigateur' } as const;
const CONTEXTS = { calme: 'au calme', essouffle: 'essoufflé', bruit: 'avec du bruit' } as const;

export function buildBenchReport(trials: Trial[], caps: Capabilities | null): string {
  const lines = ['Banc d’essai de la dictée', `Date : ${new Date().toISOString()}`];
  if (caps) {
    lines.push(
      `Appareil : ${caps.platform}${caps.standalone ? ' (app installée)' : ''}, ${caps.cores ?? '?'} cœurs, ${
        caps.deviceMemoryGb ?? '?'
      } Go de mémoire annoncés`,
      `Navigateur : ${caps.userAgent}`,
      `Dictée du navigateur : ${caps.webSpeech ? 'oui' : 'non'} · AudioWorklet : ${caps.audioWorklet ? 'oui' : 'non'} · WebGPU : ${caps.webGpu}`,
      `Stockage : ${caps.storageQuota} disponibles, persistant : ${
        caps.storagePersisted === null ? 'inconnu' : caps.storagePersisted ? 'oui' : 'non'
      }`,
    );
  }
  lines.push('', 'Résumé par moteur :');
  for (const s of summarize(trials)) {
    lines.push(
      `- ${ENGINE_NAMES[s.engine]} : ${s.count} essai(s), note moyenne ${s.avgRating ?? '–'}/5, premiers mots en ${
        s.medianFirstTextMs ?? '–'
      } ms (médiane), ${s.editsPer100Words ?? '–'} corrections pour 100 mots`,
    );
  }
  lines.push('', 'Essais :');
  for (const t of trials) {
    lines.push(
      `## ${new Date(t.at).toISOString().slice(0, 16)} · ${ENGINE_NAMES[t.engine]}${t.mode ? ` (${t.mode})` : ''}${
        t.model ? ` · ${t.model}` : ''
      }`,
      `Contexte : ${t.context ? CONTEXTS[t.context] : '–'} · note ${t.rating ?? '–'}/5 · ${Math.round(t.durationMs / 1000)} s · premiers mots ${
        t.firstTextMs ?? '–'
      } ms · ${t.words} mots · ${t.edits} corrections${t.error ? ` · erreur : ${t.error}` : ''}`,
      `Texte : ${t.text || '(vide)'}`,
    );
    if (t.debug.length) lines.push('Messages du service :', ...t.debug.map((d) => `  ${d}`));
    lines.push('');
  }
  return lines.join('\n');
}
