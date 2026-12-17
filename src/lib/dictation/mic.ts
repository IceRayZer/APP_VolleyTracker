import { DictationError } from './types';
import workletUrl from './pcm-worklet.js?url';

/** Capture du micro en PCM 16 bits, 16 kHz, mono, par paquets de 100 ms. */

export interface MicCapture {
  /** Fréquence réelle du contexte audio (le paquet envoyé est toujours en 16 kHz). */
  contextRate: number;
  /** Envoie le dernier paquet incomplet, puis coupe le micro. */
  stop(): Promise<void>;
}

export interface MicOptions {
  /**
   * Reçoit le flux du micro dès qu'il est ouvert : le Journal s'en sert pour garder l'audio
   * d'origine (même flux, donc une seule demande d'accès au micro, y compris sur iPhone).
   */
  onStream?: (stream: MediaStream) => void;
}

export type MicFactory = (onChunk: (pcm: ArrayBuffer) => void, opts?: MicOptions) => Promise<MicCapture>;

export const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const startMic: MicFactory = async (onChunk, opts) => {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
    throw new DictationError('unsupported', 'Ce navigateur ne permet pas d’enregistrer le micro.');
  }
  // Le contexte audio est créé tout de suite, pendant le geste de l'utilisateur (exigé sur iPhone).
  let ctx = createContext(16000);
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
  } catch (err) {
    void ctx.close();
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new DictationError('permission', 'L’accès au micro a été refusé.', name);
    }
    throw new DictationError('unsupported', 'Micro introuvable ou indisponible.', name || String(err));
  }
  opts?.onStream?.(stream);
  let source: MediaStreamAudioSourceNode;
  try {
    source = ctx.createMediaStreamSource(stream);
  } catch {
    // Certains navigateurs refusent un contexte à 16 kHz relié au micro : on garde leur fréquence.
    void ctx.close();
    ctx = createContext();
    source = ctx.createMediaStreamSource(stream);
  }
  await ctx.audioWorklet.addModule(workletUrl);
  const node = new AudioWorkletNode(ctx, 'pcm16-capture', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    processorOptions: { targetRate: 16000, chunkSamples: 1600 },
  });
  node.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => onChunk(ev.data);
  // La sortie du processeur est muette ; la relier fait tourner le graphe audio partout.
  source.connect(node);
  node.connect(ctx.destination);
  if (ctx.state !== 'running') await ctx.resume();

  return {
    contextRate: ctx.sampleRate,
    async stop() {
      node.port.postMessage('flush');
      await new Promise((r) => setTimeout(r, 30));
      source.disconnect();
      node.disconnect();
      for (const track of stream.getTracks()) track.stop();
      await ctx.close().catch(() => {});
    },
  };
};

function createContext(sampleRate?: number): AudioContext {
  const Ctor: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  try {
    return sampleRate ? new Ctor({ sampleRate, latencyHint: 'interactive' }) : new Ctor({ latencyHint: 'interactive' });
  } catch {
    return new Ctor();
  }
}
