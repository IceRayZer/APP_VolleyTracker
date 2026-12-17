import { AUDIO_CONSTRAINTS } from '../dictation/mic';
import { DictationError } from '../dictation/types';

/**
 * Audio d'origine des notes vocales.
 * - Avec la dictée en direct, on enregistre le même flux micro que celui envoyé à Gemini.
 * - Sans réseau (ou sans clé), on enregistre seulement l'audio : il sera transcrit au retour du réseau.
 * Format compressé du navigateur (Opus en WebM sur Android et ordinateur, AAC en MP4 sur iPhone),
 * environ 0,25 Mo par minute.
 */

export interface Recording {
  blob: Blob;
  mimeType: string;
  durationMs: number;
}

const CANDIDATES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];
const BITRATE = 32_000;

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

export function recorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return CANDIDATES.find((t) => MediaRecorder.isTypeSupported?.(t));
}

export interface Recorder {
  /** Arrête l'enregistrement et rend l'audio (null s'il est vide). */
  stop(): Promise<Recording | null>;
  /** Le flux s'est arrêté tout seul (micro coupé par le moteur de dictée) : l'audio est prêt. */
  done: Promise<Recording | null>;
}

/** Enregistre un flux micro déjà ouvert. `owns` : couper le micro à l'arrêt. */
export function recordStream(stream: MediaStream, opts: { owns?: boolean } = {}): Recorder {
  const preferred = recorderMimeType();
  const recorder = new MediaRecorder(stream, {
    ...(preferred ? { mimeType: preferred } : {}),
    audioBitsPerSecond: BITRATE,
  });
  const chunks: Blob[] = [];
  const started = performance.now();
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  const done = new Promise<Recording | null>((resolve) => {
    recorder.onstop = () => {
      const mimeType = recorder.mimeType || preferred || 'audio/webm';
      const blob = new Blob(chunks, { type: mimeType });
      if (opts.owns) for (const t of stream.getTracks()) t.stop();
      resolve(blob.size > 0 ? { blob, mimeType, durationMs: performance.now() - started } : null);
    };
    recorder.onerror = () => recorder.state !== 'inactive' && recorder.stop();
  });
  // Un morceau chaque seconde : rien n'est perdu si le micro est coupé brutalement.
  recorder.start(1000);
  return {
    done,
    stop() {
      if (recorder.state !== 'inactive') recorder.stop();
      return done;
    },
  };
}

/** Ouvre le micro et enregistre seulement l'audio (mode hors ligne). */
export async function recordMicOnly(): Promise<Recorder> {
  if (!canRecord()) {
    throw new DictationError('unsupported', 'Ce navigateur ne permet pas d’enregistrer le micro.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new DictationError('permission', 'L’accès au micro a été refusé.', name);
    }
    throw new DictationError('unsupported', 'Micro introuvable ou indisponible.', name || String(err));
  }
  return recordStream(stream, { owns: true });
}

const MERGE_RATE = 16_000;
const GAP_SECONDS = 0.4;

/**
 * Plusieurs enregistrements pour une même note (micro arrêté puis relancé) : on les met bout à bout
 * dans un seul fichier WAV 16 kHz mono, lisible partout et accepté par les services de transcription.
 * Un seul enregistrement est gardé tel quel, compressé.
 */
export async function mergeRecordings(parts: Recording[]): Promise<Recording | null> {
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0] ?? null;
  const decoded: Float32Array[] = [];
  for (const part of parts) {
    const ctx = new OfflineAudioContext(1, 1, MERGE_RATE);
    const buffer = await ctx.decodeAudioData(await part.blob.arrayBuffer());
    decoded.push(downmix(buffer));
  }
  const gap = Math.round(GAP_SECONDS * MERGE_RATE);
  const total = decoded.reduce((n, d) => n + d.length, 0) + gap * (decoded.length - 1);
  const samples = new Float32Array(total);
  let offset = 0;
  decoded.forEach((d, i) => {
    samples.set(d, offset);
    offset += d.length + (i < decoded.length - 1 ? gap : 0);
  });
  return { blob: encodeWav(samples, MERGE_RATE), mimeType: 'audio/wav', durationMs: (total / MERGE_RATE) * 1000 };
}

function downmix(buffer: AudioBuffer): Float32Array {
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0).slice();
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) + (data[i] ?? 0) / buffer.numberOfChannels;
  }
  return out;
}

/** WAV PCM 16 bits mono. */
export function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
