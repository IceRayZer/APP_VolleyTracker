import { fusionnerCumulatifs } from './repetitions';
import { DictationError, type DictationEngine, type DictationHandlers, type DictationSession } from './types';

/**
 * Dictée du navigateur (Web Speech API) : gratuite et sans clé.
 * Sur téléphone elle passe par les serveurs de Google (Android) ou d'Apple (iPhone),
 * donc elle a besoin du réseau, et elle ne met en général pas de ponctuation.
 */

interface RecognitionAlternative {
  transcript: string;
  confidence?: number;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  unspokenPunctuation?: boolean;
  onresult: ((ev: RecognitionEvent) => void) | null;
  onerror: ((ev: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => RecognitionLike;

export function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface WebSpeechDeps {
  ctor?: () => RecognitionCtor | null;
  /** Sur Android, le mode continu répète des phrases : on enchaîne des reconnaissances courtes. */
  continuous?: () => boolean;
}

const ERRORS: Record<string, DictationError> = {
  'not-allowed': new DictationError('permission', 'L’accès au micro a été refusé.'),
  'service-not-allowed': new DictationError('unsupported', 'La dictée du navigateur est désactivée sur cet appareil.'),
  network: new DictationError('offline', 'La dictée du navigateur a besoin du réseau.'),
  'language-not-supported': new DictationError('unsupported', 'Le français n’est pas disponible pour la dictée du navigateur.'),
  'audio-capture': new DictationError('unsupported', 'Micro introuvable ou déjà utilisé.'),
};

export function createWebSpeechEngine(deps: WebSpeechDeps = {}): DictationEngine {
  return {
    id: 'web-speech',
    label: 'Dictée du navigateur',
    start: (h) => startSession(deps, h),
  };
}

async function startSession(deps: WebSpeechDeps, h: DictationHandlers): Promise<DictationSession> {
  const Ctor = (deps.ctor ?? recognitionCtor)();
  if (!Ctor) throw new DictationError('unsupported', 'Ce navigateur ne propose pas de dictée intégrée.');
  const continuous = deps.continuous?.() ?? true;

  let stopping = false;
  let rec: RecognitionLike | null = null;
  let resolveStop: (() => void) | null = null;
  let lastInterim = '';
  let failures = 0;
  /** La dictée est finie : ce qui arrive ensuite (iPhone en retard après l'arrêt) n'est plus écrit. */
  let clos = false;

  h.onState('connecting');

  const launch = () => {
    const r = new Ctor();
    rec = r;
    r.lang = 'fr-FR';
    r.continuous = continuous;
    r.interimResults = true;
    r.maxAlternatives = 1;
    if ('unspokenPunctuation' in r) r.unspokenPunctuation = true;
    const committed = new Set<number>();
    r.onstart = () => {
      failures = 0;
      h.onState(stopping ? 'stopping' : 'listening');
    };
    r.onresult = (ev) => {
      if (clos) return;
      if (!continuous) {
        // Android : une reconnaissance = une phrase. Chrome y marque parfois des résultats provisoires
        // comme définitifs (confiance 0) ou renvoie la phrase en double : on garde sa meilleure
        // version, écrite une seule fois quand la phrase se termine (onend).
        let meilleur = '';
        let sur = false;
        for (let i = 0; i < ev.results.length; i++) {
          const res = ev.results[i];
          const alt = res?.[0];
          const text = (alt?.transcript ?? '').trim();
          if (!res || !text) continue;
          const fiable = res.isFinal && (alt?.confidence === undefined || alt.confidence > 0);
          if (fiable || !sur) {
            meilleur = text;
            sur = fiable;
          }
        }
        lastInterim = meilleur;
        h.onInterim(lastInterim);
        return;
      }
      const provisoires: string[] = [];
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const text = res?.[0]?.transcript ?? '';
        if (!res) continue;
        if (res.isFinal) {
          if (!committed.has(i) && text.trim()) {
            committed.add(i);
            h.onFinal(text.trim(), false);
          }
        } else {
          provisoires.push(text);
        }
      }
      // Sur iPhone, chaque résultat peut reprendre tout le texte : pas de bout à bout aveugle.
      lastInterim = fusionnerCumulatifs(provisoires);
      h.onInterim(lastInterim);
    };
    r.onerror = (ev) => {
      if (clos) return;
      h.onDebug?.(`erreur ${ev.error}`);
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      const err = ERRORS[ev.error];
      if (err) {
        stopping = true;
        h.onError(err);
      } else {
        failures += 1;
      }
    };
    r.onend = () => {
      if (clos) return;
      if (lastInterim) {
        h.onFinal(lastInterim, false);
        lastInterim = '';
        h.onInterim('');
      }
      if (!stopping && failures < 3) {
        // La reconnaissance s'arrête d'elle-même après un silence : on relance aussitôt.
        try {
          launch();
          return;
        } catch {
          /* on termine plus bas */
        }
      }
      rec = null;
      clos = true;
      h.onState('idle');
      resolveStop?.();
    };
    r.start();
  };

  launch();

  return {
    async stop() {
      if (!rec) return;
      stopping = true;
      h.onState('stopping');
      await new Promise<void>((resolve) => {
        resolveStop = resolve;
        try {
          rec?.stop();
        } catch {
          resolve();
        }
        setTimeout(resolve, 3000);
      });
      if (!clos) {
        // Le navigateur n'a pas fini à temps : on écrit les derniers mots maintenant, une seule fois,
        // pour qu'ils ne reviennent pas plus tard dans un champ déjà envoyé (le Coach le vide).
        clos = true;
        if (lastInterim) {
          h.onFinal(lastInterim, false);
          lastInterim = '';
          h.onInterim('');
        }
        try {
          rec?.abort();
        } catch {
          /* déjà arrêtée */
        }
        rec = null;
      }
      h.onState('idle');
    },
  };
}
