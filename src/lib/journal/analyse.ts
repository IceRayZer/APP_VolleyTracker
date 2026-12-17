import { z } from 'zod';
import { AIError } from '../ai/errors';
import type { Gateway } from '../ai/gateway';
import type { AIRequest } from '../ai/types';
import type { Analysis, Note, Segment } from '../data/schemas';
import {
  ETIQUETTES,
  LOCUTEURS,
  POSTE_LABELS,
  SEANCE_TYPE_LABELS,
  SUJETS,
  type Sujet,
} from '../data/vocab';
import { findFuzzy, findLoose, words } from './text';

/**
 * Analyse d'une note du journal : l'IA découpe la note en idées et pose sur chacune une étiquette
 * (positif, lacune, conseil…), un sujet (réception, service…) et qui parle.
 * Chaque morceau garde la phrase d'origine : un morceau dont la phrase est introuvable dans la note
 * est écarté, pour que rien d'inventé n'arrive dans ton journal.
 */

/** À augmenter quand les consignes changent : les anciennes notes pourront être refaites. */
export const ANALYSE_PROMPT_VERSION = 1;

/** Forme demandée à l'IA (valeurs strictes : une réponse hors liste est redemandée). */
export const aiAnalysisSchema = z.object({
  resume: z.string(),
  segments: z.array(
    z.object({
      citation: z.string(),
      etiquette: z.enum(ETIQUETTES),
      sujet: z.enum(SUJETS),
      locuteur: z.enum(LOCUTEURS),
    }),
  ),
});
export type AIAnalysis = z.infer<typeof aiAnalysisSchema>;

export const ANALYSE_SYSTEM = `Tu analyses le journal de bord d’un joueur de volley-ball en salle, niveau loisir, qui a commencé il y a environ un an et joue à tous les postes.
On te donne une de ses notes, dictée ou écrite. Découpe-la en morceaux : un morceau = une idée (une phrase ou une partie de phrase).

Pour chaque morceau, donne :
- citation : le passage EXACT de la note, recopié mot pour mot, sans corriger ni reformuler (ni orthographe, ni ponctuation) ;
- etiquette, une seule parmi :
  • positif : ce qui a marché, un progrès, une réussite ;
  • negatif : ce qui a raté ou mal marché ce jour-là ;
  • lacune : un manque de technique ou de connaissance (« je ne sais pas… », « je ne maîtrise pas… ») ;
  • a-travailler : ce que le joueur veut ou doit travailler ;
  • reproche : une critique reçue de quelqu’un ;
  • conseil : un conseil, une consigne ou une correction donnée par quelqu’un, ou une astuce retenue ;
  • question : une question que le joueur se pose ou veut poser ;
  • affirmation : un fait neutre, du contexte (lieu, durée, ambiance…) ;
- sujet, un seul parmi : service, reception, passe, attaque, contre, defense, placement (rotations, systèmes de jeu, positions), deplacements (appuis, course, replacement), physique (muscu, cardio, saut), prevention (douleur, blessure, échauffement, récupération), mental (confiance, stress, concentration), communication (annonces, entente), regles (règles, arbitrage, théorie), autre ;
- locuteur : qui a dit ou pensé la phrase : moi (le joueur lui-même), coach, coequipier, autre. « Le coach m’a dit de plier les genoux » → coach.

Règles :
- n’invente rien : chaque citation doit se trouver telle quelle dans la note ;
- ne mets pas deux fois le même passage ; ignore les hésitations et les mots vides de sens ;
- si une phrase mélange deux idées, coupe-la en deux morceaux ;
- resume : une phrase courte (moins de 25 mots) qui résume la note, en tutoyant le joueur (« Tu… »).`;

function describeNote(note: Note): string {
  const lines: string[] = [];
  const kind = { rapide: 'note rapide', bilan: 'bilan de séance', match: 'note de match' }[note.kind];
  const seance = note.contexte?.seance ? ` (${SEANCE_TYPE_LABELS[note.contexte.seance].toLowerCase()})` : '';
  lines.push(`Type : ${kind}${seance}. Jour : ${note.day}.`);
  if (note.match) {
    const m = note.match;
    const bits = [
      m.adversaire ? `contre ${m.adversaire}` : '',
      m.score ? `score ${m.score}` : '',
      m.resultat ? { victoire: 'victoire', defaite: 'défaite', nul: 'match nul' }[m.resultat] : '',
      m.poste ? `poste joué : ${POSTE_LABELS[m.poste]}` : '',
    ].filter(Boolean);
    if (bits.length) lines.push(`Match : ${bits.join(', ')}.`);
  }
  lines.push('Note :', '"""', note.text.trim(), '"""');
  return lines.join('\n');
}

export function buildAnalyseRequest(note: Note, signal?: AbortSignal): AIRequest {
  return {
    task: 'analyse',
    system: ANALYSE_SYSTEM,
    messages: [{ role: 'user', text: describeNote(note) }],
    temperature: 0.2,
    maxOutputTokens: 4096,
    timeoutMs: 60_000,
    ...(signal ? { signal } : {}),
  };
}

/**
 * Recale chaque morceau sur le texte de la note : la citation devient le passage exact de la note.
 * Un morceau introuvable est écarté ; l'ordre suit celui de la note.
 */
export function alignSegments(text: string, segments: AIAnalysis['segments']): Segment[] {
  const placed: Array<{ start: number; segment: Segment }> = [];
  const seen = new Set<number>();
  for (const s of segments) {
    const pos = locate(text, s.citation);
    if (!pos || seen.has(pos.start)) continue;
    const citation = text.slice(pos.start, withEndPunctuation(text, pos.end)).trim();
    if (!citation) continue;
    seen.add(pos.start);
    placed.push({
      start: pos.start,
      segment: { etiquette: s.etiquette, sujet: s.sujet, locuteur: s.locuteur, citation },
    });
  }
  return placed.sort((a, b) => a.start - b.start).map((p) => p.segment);
}

/** Garde la ponctuation de fin de phrase (« ? » surtout, avec l'espace française qui le précède). */
function withEndPunctuation(text: string, end: number): number {
  const m = /^[ \u00a0\u202f]?[.!?…]+["»)]*/.exec(text.slice(end));
  return m && /[.!?…]/.test(m[0]) ? end + m[0].length : end;
}

function locate(text: string, citation: string): { start: number; end: number } | null {
  // L'IA a pu retoucher un mot : on accepte une citation presque identique, jamais une invention.
  return findLoose(text, citation) ?? findFuzzy(text, citation);
}

/** Sujets de la note, dans l'ordre d'apparition ; « autre » seulement s'il est seul. */
export function sujetsOf(segments: Segment[]): Sujet[] {
  const out: Sujet[] = [];
  for (const s of segments) if (!out.includes(s.sujet)) out.push(s.sujet);
  const precise = out.filter((s) => s !== 'autre');
  return precise.length ? precise : out;
}

/** Garde les questions déjà marquées résolues quand la note est réanalysée. */
export function keepResolved(previous: Segment[] | undefined, next: Segment[]): Segment[] {
  if (!previous?.length) return next;
  const resolved = new Map<string, number>();
  for (const s of previous) if (s.resolueLe !== undefined) resolved.set(words(s.citation), s.resolueLe);
  return next.map((s) => {
    const at = resolved.get(words(s.citation));
    return at !== undefined && s.etiquette === 'question' ? { ...s, resolueLe: at } : s;
  });
}

export async function analyseNote(
  note: Note,
  gateway: Pick<Gateway, 'generateStructured'>,
  opts: { now?: number; signal?: AbortSignal } = {},
): Promise<Analysis> {
  const result = await gateway.generateStructured(buildAnalyseRequest(note, opts.signal), aiAnalysisSchema);
  if (!result.ok) throw result.error;
  const segments = keepResolved(note.analysis?.segments, alignSegments(note.text, result.data.segments));
  if (segments.length === 0 && result.data.segments.length > 0) {
    throw new AIError('invalid-output', {
      provider: result.meta.provider,
      detail: 'aucune citation retrouvée dans la note',
    });
  }
  const resume = result.data.resume.trim();
  return {
    at: opts.now ?? Date.now(),
    provider: result.meta.provider,
    model: result.meta.model,
    promptVersion: ANALYSE_PROMPT_VERSION,
    ...(resume ? { resume } : {}),
    segments,
  };
}
