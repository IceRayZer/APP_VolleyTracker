import { rechargerRelecture, RELECTURE_KEY } from '../base/relecture';
import { COACH_KEY, rechargerCoach } from '../coach/coach';
import { loadTrials } from '../dictation/bench';
import { PROFIL_KEY, rechargerProfil } from '../store/profil';
import { loadSettings } from '../store/settings';
import type { ImportSummary } from './backup';

/** Après une restauration ou une synchronisation : relit ce qui a changé dans les réglages gardés en mémoire. */
export async function rechargerApresImport(summary: Pick<ImportSummary, 'kvUpdated'>): Promise<void> {
  if (summary.kvUpdated.includes('settings')) await loadSettings();
  if (summary.kvUpdated.includes('banc-dictee')) await loadTrials();
  if (summary.kvUpdated.includes(RELECTURE_KEY)) await rechargerRelecture();
  if (summary.kvUpdated.includes(COACH_KEY)) await rechargerCoach();
  if (summary.kvUpdated.includes(PROFIL_KEY)) await rechargerProfil();
}
