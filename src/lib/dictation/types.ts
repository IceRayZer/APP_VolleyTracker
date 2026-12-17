/** Contrat commun des moteurs de dictée en direct. */

export type EngineId = 'gemini-live' | 'web-speech';

export type DictationState = 'idle' | 'connecting' | 'listening' | 'reconnecting' | 'stopping';

export type DictationErrorKind =
  | 'unsupported'
  | 'permission'
  | 'no-key'
  | 'locked'
  | 'offline'
  | 'auth'
  | 'quota'
  | 'model'
  | 'network'
  | 'unknown';

export class DictationError extends Error {
  constructor(
    public readonly kind: DictationErrorKind,
    message: string,
    public readonly detail?: string,
  ) {
    super(message);
    this.name = 'DictationError';
  }
}

export interface DictationHandlers {
  /** Texte provisoire de la phrase en cours : remplace le précédent. */
  onInterim(text: string): void;
  /**
   * Texte définitif. `continuation` vaut true quand il prolonge une phrase déjà commencée
   * dans le même tour de parole : il garde alors ses propres espaces.
   */
  onFinal(text: string, continuation: boolean): void;
  onState(state: DictationState): void;
  onError(error: DictationError): void;
  /** Messages bruts du service, pour le rapport du banc d'essai. */
  onDebug?(line: string): void;
  /**
   * Flux du micro, quand le moteur l'ouvre lui-même (Gemini en direct) : permet d'enregistrer
   * l'audio d'origine en parallèle. La dictée du navigateur ne le fournit pas.
   */
  onStream?(stream: MediaStream): void;
}

export interface DictationSession {
  /** Arrête le micro et attend les derniers mots (quelques secondes au plus). */
  stop(): Promise<void>;
}

export interface DictationEngine {
  id: EngineId;
  label: string;
  start(handlers: DictationHandlers): Promise<DictationSession>;
}
