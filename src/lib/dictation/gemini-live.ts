import { toBase64 } from '../crypto/vault';
import { stripCommittedPrefix } from './text';
import {
  DictationError,
  type DictationEngine,
  type DictationHandlers,
  type DictationSession,
} from './types';
import type { MicFactory } from './mic';

/**
 * Dictée en direct avec Gemini 3.5 Transcribe Live (API Live de Google, WebSocket).
 * Le micro part tout de suite ; le son est gardé en mémoire le temps que la connexion
 * s'ouvre, pour ne perdre aucun mot. Les mots provisoires arrivent pendant qu'on parle,
 * le texte définitif à chaque pause. Une session dure 10 minutes au plus : l'app en ouvre
 * une nouvelle sans couper la dictée.
 */

export const LIVE_ENDPOINT =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const DEFAULT_LIVE_MODEL = 'gemini-3.5-transcribe-live';

/** Une nouvelle connexion est ouverte avant la limite des 10 minutes. */
const ROTATE_AFTER_MS = 9 * 60 * 1000;
const MAX_RECONNECTS = 3;
/** Au-delà, le son en attente est trop vieux pour être utile (60 s). */
const MAX_PENDING_CHUNKS = 600;
const STOP_QUIET_MS = 1200;
const STOP_MAX_MS = 4000;
const MAX_DEBUG_LINES = 40;

export interface SocketLike {
  binaryType: string;
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface GeminiLiveDeps {
  getKey(): string | null;
  keyLocked(): boolean;
  isOnline(): boolean;
  model(): string;
  mode(): 'SMART' | 'VERBATIM';
  vocabulary: string[];
  mic: MicFactory;
  socket?: (url: string) => SocketLike;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (id: unknown) => void;
}

interface LiveMessage {
  setupComplete?: unknown;
  serverContent?: {
    interimInputTranscription?: { text?: string };
    inputTranscription?: { text?: string };
    turnComplete?: boolean;
  };
  goAway?: { timeLeft?: string };
}

interface Conn {
  ws: SocketLike;
  ready: boolean;
  closing: boolean;
}

export function classifyClose(code: number, reason: string): DictationError | null {
  if (code === 1000) return null;
  const r = reason || '';
  if (/api key|api_key|permission|unauthenticated|unauthorized|forbidden/i.test(r)) {
    return new DictationError('auth', 'Ta clé Gemini est refusée pour la dictée en direct.', r);
  }
  if (/quota|resource_exhausted|rate limit|exceeded/i.test(r)) {
    return new DictationError('quota', 'Quota gratuit de la dictée en direct atteint pour le moment.', r);
  }
  if (/not found|not supported|unsupported|is not available|invalid model|model/i.test(r)) {
    return new DictationError('model', 'Le modèle de dictée en direct n’est pas accessible avec ta clé.', r);
  }
  return new DictationError('network', 'La connexion au service de dictée a été coupée.', `${code} ${r}`.trim());
}

function decode(data: unknown): LiveMessage | null {
  try {
    if (typeof data === 'string') return JSON.parse(data) as LiveMessage;
    if (data instanceof ArrayBuffer) return JSON.parse(new TextDecoder().decode(data)) as LiveMessage;
    if (ArrayBuffer.isView(data)) {
      return JSON.parse(new TextDecoder().decode(data as ArrayBufferView)) as LiveMessage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createGeminiLiveEngine(deps: GeminiLiveDeps): DictationEngine {
  return {
    id: 'gemini-live',
    label: 'Gemini en direct',
    start: (handlers) => startSession(deps, handlers),
  };
}

async function startSession(deps: GeminiLiveDeps, h: DictationHandlers): Promise<DictationSession> {
  const setT = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = deps.clearTimeout ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const makeSocket = deps.socket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);

  if (!deps.isOnline()) {
    throw new DictationError('offline', 'La dictée en direct a besoin du réseau.');
  }
  const key = deps.getKey();
  if (!key) {
    throw deps.keyLocked()
      ? new DictationError('locked', 'Ta clé Gemini est verrouillée : tape ton code dans les réglages.')
      : new DictationError('no-key', 'Ajoute ta clé Gemini gratuite dans les réglages.');
  }

  h.onState('connecting');

  let stopping = false;
  let finished = false;
  let current: Conn | null = null;
  let standby: Conn | null = null;
  const pending: string[] = [];
  let turnText = '';
  let interim = '';
  let reconnects = 0;
  let rotateTimer: unknown = null;
  let debugLines = 0;
  let lastActivity = Date.now();
  let notifyStop: (() => void) | null = null;

  const debug = (line: string) => {
    if (debugLines >= MAX_DEBUG_LINES) return;
    debugLines += 1;
    h.onDebug?.(line.slice(0, 300));
  };

  const setup = {
    setup: {
      model: `models/${deps.model()}`,
      generationConfig: { responseModalities: ['TEXT'] },
      inputAudioTranscription: {
        mode: deps.mode(),
        languageCodes: ['fr-FR'],
        customVocabulary: deps.vocabulary,
      },
    },
  };

  const sendAudio = (conn: Conn, b64: string) => {
    if (conn.ws.readyState !== 1) return;
    conn.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } } }));
  };

  const flushPending = (conn: Conn) => {
    while (pending.length > 0) {
      const b64 = pending.shift();
      if (b64) sendAudio(conn, b64);
    }
  };

  const commitLeftover = () => {
    if (interim.trim()) {
      const continuation = turnText.length > 0;
      h.onFinal(interim, continuation);
    }
    interim = '';
    turnText = '';
  };

  const endConn = (conn: Conn, delayMs: number) => {
    conn.closing = true;
    if (conn.ws.readyState === 1) conn.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    setT(() => {
      try {
        conn.ws.close(1000, 'fin');
      } catch {
        /* déjà fermée */
      }
    }, delayMs);
  };

  const scheduleRotation = () => {
    if (rotateTimer) clearT(rotateTimer);
    rotateTimer = setT(() => {
      if (!stopping && !standby) standby = open(true);
    }, ROTATE_AFTER_MS);
  };

  function onMessage(conn: Conn, raw: unknown) {
    // Après l'arrêt, plus rien n'est écrit : le Coach a déjà vidé le champ et envoyé la question.
    if (finished) return;
    const msg = decode(raw);
    if (!msg) return;
    lastActivity = Date.now();
    if (msg.setupComplete !== undefined) {
      debug('setupComplete');
      conn.ready = true;
      reconnects = 0;
      if (conn === standby) {
        // Relève de session : la nouvelle connexion prend le son, l'ancienne finit sa phrase.
        const old = current;
        current = conn;
        standby = null;
        if (old) endConn(old, 3000);
      }
      if (conn === current) {
        flushPending(conn);
        h.onState(stopping ? 'stopping' : 'listening');
        scheduleRotation();
      }
      return;
    }
    if (msg.goAway) {
      debug(`goAway ${msg.goAway.timeLeft ?? ''}`);
      if (!stopping && !standby && conn === current) standby = open(true);
      return;
    }
    const sc = msg.serverContent;
    if (!sc) return;
    if (sc.interimInputTranscription && typeof sc.interimInputTranscription.text === 'string') {
      debug(`interim: ${sc.interimInputTranscription.text}`);
      interim = stripCommittedPrefix(sc.interimInputTranscription.text, turnText);
      h.onInterim(interim);
    }
    if (sc.inputTranscription && typeof sc.inputTranscription.text === 'string') {
      const text = sc.inputTranscription.text;
      debug(`final: ${text}`);
      if (text.trim()) {
        const continuation = turnText.length > 0;
        turnText += text;
        interim = '';
        h.onFinal(text, continuation);
      }
    }
    if (sc.turnComplete) {
      debug('turnComplete');
      commitLeftover();
      if (stopping) notifyStop?.();
    }
  }

  function open(isStandby = false): Conn {
    const ws = makeSocket(`${LIVE_ENDPOINT}?key=${encodeURIComponent(key ?? '')}`);
    ws.binaryType = 'arraybuffer';
    const conn: Conn = { ws, ready: false, closing: false };
    ws.onopen = () => ws.send(JSON.stringify(setup));
    ws.onmessage = (ev) => onMessage(conn, ev.data);
    ws.onerror = () => {};
    ws.onclose = (ev) => {
      debug(`close ${ev.code} ${ev.reason}`);
      if (conn === standby) standby = null;
      if (conn !== current || conn.closing || finished) return;
      const err = classifyClose(ev.code, ev.reason);
      if (stopping || !err) {
        notifyStop?.();
        return;
      }
      if (err.kind === 'network' && reconnects < MAX_RECONNECTS && !stopping) {
        reconnects += 1;
        commitLeftover();
        h.onState('reconnecting');
        setT(() => {
          if (!stopping) current = open();
        }, 500 * 2 ** (reconnects - 1));
        return;
      }
      h.onError(err);
      void session.stop();
    };
    if (!isStandby) current = conn;
    return conn;
  }

  const mic = await deps.mic(
    (pcm) => {
      const b64 = toBase64(new Uint8Array(pcm));
      if (current?.ready && current.ws.readyState === 1) {
        sendAudio(current, b64);
      } else {
        pending.push(b64);
        if (pending.length > MAX_PENDING_CHUNKS) pending.shift();
      }
    },
    h.onStream ? { onStream: (stream) => h.onStream?.(stream) } : undefined,
  );

  open();

  const session: DictationSession = {
    async stop() {
      if (stopping) return;
      stopping = true;
      if (rotateTimer) clearT(rotateTimer);
      h.onState('stopping');
      await mic.stop();
      const conn = current;
      if (conn && conn.ws.readyState <= 1) {
        // Attend que la connexion soit prête pour envoyer le son en attente, puis la fin du flux.
        const deadline = Date.now() + STOP_MAX_MS;
        while (!conn.ready && conn.ws.readyState <= 1 && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 50));
        }
        if (conn.ready) {
          flushPending(conn);
          conn.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          lastActivity = Date.now();
          await new Promise<void>((resolve) => {
            notifyStop = resolve;
            const started = Date.now();
            const tick = () => {
              const now = Date.now();
              if (now - lastActivity >= STOP_QUIET_MS || now - started >= STOP_MAX_MS) resolve();
              else setTimeout(tick, 100);
            };
            setTimeout(tick, 100);
          });
        }
      }
      finished = true;
      commitLeftover();
      for (const c of [current, standby]) {
        if (!c) continue;
        c.closing = true;
        try {
          c.ws.close(1000, 'fin');
        } catch {
          /* déjà fermée */
        }
      }
      h.onState('idle');
    },
  };
  return session;
}
