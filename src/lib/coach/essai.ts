import type { BaseLue } from '../base/load';
import { observable } from '../store/observable';
import { QUESTIONS_TYPES, type CoachTour } from './coach';
import { repondre } from './demander';

/**
 * Essai du Coach : les 20 questions types, posées une à une (chacune sans le contexte des autres).
 * Critère de fin de l'étape 8 : chaque question reçoit une réponse utile avec de vrais exercices.
 * Rien n'est rangé dans la conversation ; le rapport se copie pour être relu.
 */

export interface ResultatEssai {
  question: string;
  tour: CoachTour;
  ms: number;
}

export interface EtatEssai {
  enCours: boolean;
  resultats: ResultatEssai[];
  debut?: number;
}

export const essaiStore = observable<EtatEssai>({ enCours: false, resultats: [] });

/** Pause entre deux questions : le quota gratuit compte les appels par minute. */
export const PAUSE_ESSAI_MS = 4000;

export type Verdict = 'utile' | 'sans-fiche' | 'sans-ia';

export function verdict(t: CoachTour): Verdict {
  if (t.sansIA) return 'sans-ia';
  return t.exercices.length > 0 ? 'utile' : 'sans-fiche';
}

export function bilanEssai(resultats: ResultatEssai[]): { utiles: number; sansFiche: number; sansIA: number; seances: number; total: number } {
  const v = resultats.map((r) => verdict(r.tour));
  return {
    utiles: v.filter((x) => x === 'utile').length,
    sansFiche: v.filter((x) => x === 'sans-fiche').length,
    sansIA: v.filter((x) => x === 'sans-ia').length,
    seances: resultats.filter((r) => r.tour.seance).length,
    total: resultats.length,
  };
}

const VERDICT_TEXTE: Record<Verdict, string> = { utile: 'avec exercices', 'sans-fiche': 'SANS FICHE', 'sans-ia': 'SANS IA' };

export function rapportEssai(resultats: ResultatEssai[], fiches: number): string {
  const b = bilanEssai(resultats);
  const lignes = [
    `Essai du Coach : ${b.utiles}/${b.total} réponses avec de vrais exercices, ${b.seances} séance(s) proposée(s), ${fiches} fiches dans la base.`,
    b.sansFiche || b.sansIA ? `À revoir : ${b.sansFiche} sans fiche, ${b.sansIA} sans IA.` : '',
    '',
  ];
  resultats.forEach((r, i) => {
    lignes.push(`${i + 1}. ${r.question} [${VERDICT_TEXTE[verdict(r.tour)]}, ${(r.ms / 1000).toFixed(1)} s${r.tour.modele ? `, ${r.tour.modele}` : ''}]`);
    lignes.push(`   ${r.tour.reponse.replace(/\s*\n\s*/g, ' ')}`);
    for (const e of r.tour.exercices) lignes.push(`   - ${e.titre}${e.pourquoi ? ` : ${e.pourquoi}` : ''}`);
    if (r.tour.seance) lignes.push(`   Séance « ${r.tour.seance.titre} » : ${r.tour.seance.items.map((x) => x.titre).join(', ')}`);
    lignes.push('');
  });
  return lignes.filter((l, i, all) => !(l === '' && all[i - 1] === '')).join('\n').trim();
}

const attendre = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

/** Lance (ou reprend) l'essai ; s'arrête au signal. */
export async function lancerEssai(base: BaseLue | null, signal: AbortSignal, deps: { pauseMs?: number } = {}): Promise<void> {
  const deja = essaiStore.get().resultats;
  essaiStore.set({ enCours: true, resultats: deja, debut: essaiStore.get().debut ?? Date.now() });
  try {
    for (const question of QUESTIONS_TYPES.slice(deja.length)) {
      if (signal.aborted) break;
      const t0 = performance.now();
      const tour = await repondre(question, base, { historique: [], signal });
      if (signal.aborted) break;
      essaiStore.set((e) => ({ ...e, resultats: [...e.resultats, { question, tour, ms: Math.round(performance.now() - t0) }] }));
      if (essaiStore.get().resultats.length < QUESTIONS_TYPES.length) await attendre(deps.pauseMs ?? PAUSE_ESSAI_MS, signal);
    }
  } finally {
    essaiStore.set((e) => ({ ...e, enCours: false }));
  }
}

export function effacerEssai(): void {
  essaiStore.set({ enCours: false, resultats: [] });
}
