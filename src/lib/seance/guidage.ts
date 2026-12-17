import { log } from '../log/techlog';

/**
 * Guidage pendant la séance : la voix du téléphone (synthèse vocale du navigateur, hors ligne sur
 * la plupart des appareils), des bips pour le compte à rebours, et l'écran maintenu allumé.
 */

let voixFr: SpeechSynthesisVoice | null | undefined;

function choisirVoix(): SpeechSynthesisVoice | null {
  if (voixFr !== undefined && voixFr !== null) return voixFr;
  const voix = window.speechSynthesis.getVoices();
  if (voix.length === 0) return null;
  // Une voix française locale d'abord (elle marche sans réseau).
  voixFr = voix.find((v) => v.lang.startsWith('fr') && v.localService) ?? voix.find((v) => v.lang.startsWith('fr')) ?? null;
  return voixFr;
}

export function voixDisponible(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function parler(texte: string): void {
  if (!voixDisponible() || !texte) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR';
    const v = choisirVoix();
    if (v) u.voice = v;
    u.rate = 1;
    synth.speak(u);
  } catch (err) {
    void log('warn', 'seance', 'Voix indisponible', err);
  }
}

export function taire(): void {
  if (voixDisponible()) window.speechSynthesis.cancel();
}

let audio: AudioContext | null = null;

/** À appeler sur un geste (le premier « Suivant ») : sans geste, le navigateur bloque le son. */
export function preparerSon(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    audio = null;
  }
}

/** Un bip court ; plus aigu et plus long pour le dernier. */
export function bip(final = false): void {
  if (!audio) return;
  try {
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = final ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (final ? 0.45 : 0.15));
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + (final ? 0.5 : 0.2));
  } catch {
    // Pas de son : le minuteur reste visible.
  }
}

/** Petite vibration, si le téléphone sait faire. */
export function vibrer(motif: number | number[]): void {
  try {
    navigator.vibrate?.(motif);
  } catch {
    // ignoré
  }
}

export type EtatEcran = 'allume' | 'indisponible' | 'refuse';

/** Garde l'écran allumé tant que `actif` ; redemande au retour sur l'app (le verrou tombe quand on la quitte). */
export function garderEcranAllume(onEtat: (e: EtatEcran) => void): () => void {
  if (!('wakeLock' in navigator)) {
    onEtat('indisponible');
    return () => undefined;
  }
  let verrou: WakeLockSentinel | null = null;
  let fini = false;
  const demander = async () => {
    if (fini || document.visibilityState !== 'visible') return;
    try {
      verrou = await navigator.wakeLock.request('screen');
      onEtat('allume');
    } catch (err) {
      onEtat('refuse');
      void log('info', 'seance', 'Écran allumé refusé', err);
    }
  };
  const auRetour = () => void demander();
  document.addEventListener('visibilitychange', auRetour);
  void demander();
  return () => {
    fini = true;
    document.removeEventListener('visibilitychange', auRetour);
    void verrou?.release().catch(() => undefined);
  };
}
