import { z } from 'zod';
import { ai } from '../ai';
import type { AIRequest } from '../ai/types';
import type { Profil } from '../data/schemas';
import { SUJET_LABELS, ETIQUETTE_LABELS, LOCUTEUR_LABELS } from '../data/vocab';
import { log } from '../log/techlog';
import { db } from '../store/db';
import { observable, useObservable } from '../store/observable';
import { profilEnClair } from '../store/profil';
import { lignesRecapSemaine, type SyntheseCalculee } from './calcul';

/**
 * La Synthèse, partie rédigée : l'IA reçoit seulement les chiffres et les phrases déjà calculés,
 * et les met en mots comme un entraîneur. Elle n'ajoute ni chiffre ni fait. Le texte est gardé
 * sur l'appareil (clé « synthese ») et refait seulement quand le journal a changé.
 */

export const SYNTHESE_PROMPT_VERSION = 1;
export const SYNTHESE_KEY = 'synthese';

export const syntheseIASchema = z.object({
  priorite: z.string().describe('2 phrases : pourquoi ce sujet est la priorité, en citant les chiffres donnés, puis le premier réflexe à travailler.'),
  forces: z.string().describe('1 phrase sur les forces, ou vide.'),
  aTravailler: z.string().describe('1 à 2 phrases sur les autres points à travailler et leur tendance, ou vide.'),
  ceQuOnTeDit: z.string().describe('1 à 2 phrases sur ce que disent le coach et les coéquipiers, en signalant quand plusieurs disent la même chose, ou vide.'),
  sante: z.string().describe('1 phrase sur les douleurs, la fatigue et la charge, ou vide. Conseille un professionnel de santé si c’est indiqué.'),
  mental: z.string().describe('1 phrase sur la confiance, l’humeur et les situations de stress, ou vide.'),
  semaine: z.array(z.string()).describe('Récap de la semaine en 3 à 5 lignes courtes : ce qui a bougé, puis la priorité de la semaine suivante.'),
});
export type SyntheseIA = z.infer<typeof syntheseIASchema>;

export const syntheseGardeeSchema = z.object({
  empreinte: z.string(),
  at: z.number(),
  modele: z.string(),
  promptVersion: z.number(),
  texte: syntheseIASchema,
});
export type SyntheseGardee = z.infer<typeof syntheseGardeeSchema>;

export const SYSTEME_SYNTHESE = `Tu es l'entraîneur de volley-ball d'un joueur loisir. Tu rédiges sa synthèse à partir de SON journal, déjà analysé et chiffré par l'app.

Règles
1. Français simple, tutoiement, phrases courtes, ton d'un entraîneur bienveillant et direct.
2. N'utilise QUE les faits et les chiffres fournis. N'invente aucun chiffre, aucune séance, aucune citation. Si une partie est vide ou « pas assez de notes », rends une chaîne vide pour elle.
3. Une seule priorité : celle donnée. Ne la change pas.
4. Santé : pas de diagnostic. Si une douleur revient ou est forte, conseille d'en parler à un professionnel de santé.
5. Pas de titres, pas de listes à puces dans les phrases, pas d'emoji.`;

/** Le dossier envoyé à l'IA : uniquement des chiffres et des phrases du journal. */
export function dossierSynthese(s: SyntheseCalculee, profil: Profil): string {
  const lignes: string[] = [profilEnClair(profil), `Période : du ${s.trends.from} au ${s.trends.to} (14 jours), comparée aux 14 jours d'avant.`, ''];
  lignes.push(`PRIORITÉ N°1 : ${s.phrasePriorite ?? 'aucune (pas assez de notes)'}`);
  for (const r of s.trends.rows.filter((x) => x.current.mentions > 0)) {
    lignes.push(
      `- ${SUJET_LABELS[r.sujet]} : ${r.current.mentions} mentions, score ${r.current.score ?? '–'} (de −1 à +1), avant ${r.previous.score ?? '–'}, tendance ${r.tendance}`,
    );
    for (const p of r.preuves.slice(0, 3)) lignes.push(`    « ${p.citation} » (${p.day}, ${ETIQUETTE_LABELS[p.etiquette].toLowerCase()})`);
  }
  lignes.push(`FORCES : ${s.trends.forces.map((x) => SUJET_LABELS[x]).join(', ') || 'aucune nette'}`);
  lignes.push(`À TRAVAILLER : ${s.trends.aTravailler.map((x) => SUJET_LABELS[x]).join(', ') || 'rien de net'}`, '');
  lignes.push('CE QU’ON LUI DIT (4 semaines) :');
  for (const d of s.dits.slice(0, 5)) {
    lignes.push(
      `- ${SUJET_LABELS[d.sujet]} : dit par ${d.locuteurs.map((l) => LOCUTEUR_LABELS[l].toLowerCase()).join(' et ')}${d.plusieurs ? ' (plusieurs personnes)' : ''}${d.tuLeDisAussi ? ', il le note aussi lui-même' : ''}`,
    );
    for (const p of d.preuves.slice(0, 2)) lignes.push(`    « ${p.citation} » (${p.day})`);
  }
  lignes.push('', 'SANTÉ :');
  for (const d of s.sante.douleurs) lignes.push(`- douleur ${d.zone} : ${d.fois} fois en 4 semaines, intensité max ${d.intensiteMax}/10${d.voirUnPro ? ' (conseiller un pro)' : ''}`);
  lignes.push(`- fatigue moyenne ${s.sante.fatigue.actuelle ?? '–'}/5 (avant ${s.sante.fatigue.avant ?? '–'}/5)`);
  lignes.push(`- jours de volley ou de séance cette semaine : ${s.sante.charge.cetteSemaine} (moyenne des 3 semaines d'avant : ${s.sante.charge.moyenneAvant})${s.sante.charge.lourde ? ', semaine chargée' : ''}`);
  lignes.push('', 'MENTAL :');
  lignes.push(`- confiance ${s.mental.confiance.actuelle ?? '–'}/5 (avant ${s.mental.confiance.avant ?? '–'}/5), humeur ${s.mental.humeur.actuelle ?? '–'}/5 (avant ${s.mental.humeur.avant ?? '–'}/5)`);
  for (const p of s.mental.difficultes.slice(0, 3)) lignes.push(`    « ${p.citation} » (${p.day})`);
  lignes.push('', 'SEMAINE EN COURS (chiffres) :', ...lignesRecapSemaine(s.semaine).map((l) => `- ${l}`));
  return lignes.join('\n');
}

/** Empreinte courte du dossier : la synthèse n'est refaite que s'il change. */
export function empreinte(texte: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i += 1) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${SYNTHESE_PROMPT_VERSION}-${(h >>> 0).toString(36)}`;
}

const SCHEMA_JSON = (() => {
  const { $schema: _ignore, ...schema } = z.toJSONSchema(syntheseIASchema) as Record<string, unknown>;
  return schema;
})();

export function requeteSynthese(dossier: string, signal?: AbortSignal): AIRequest {
  return {
    task: 'synthese',
    system: SYSTEME_SYNTHESE,
    messages: [{ role: 'user', text: `Voici le journal chiffré. Rédige la synthèse.\n\n${dossier}` }],
    temperature: 0.4,
    json: { name: 'synthese', schema: SCHEMA_JSON },
    timeoutMs: 60_000,
    ...(signal ? { signal } : {}),
  };
}

// --- Gardée sur l'appareil --------------------------------------------------------------------

export type EtatRedaction = { status: 'repos' } | { status: 'en-cours' } | { status: 'erreur'; message: string };

export const syntheseStore = observable<SyntheseGardee | null>(null);
export const redactionStore = observable<EtatRedaction>({ status: 'repos' });
let charge: Promise<void> | undefined;
/** Dernière empreinte en échec : on ne réessaie pas en boucle à chaque affichage. */
let echecPour: string | null = null;

export function chargerSynthese(): Promise<void> {
  charge ??= db.kv.get(SYNTHESE_KEY).then((rec) => {
    const p = syntheseGardeeSchema.safeParse(rec?.value);
    syntheseStore.set(p.success ? p.data : null);
  });
  return charge;
}

export function rechargerSynthese(): Promise<void> {
  charge = undefined;
  return chargerSynthese();
}

export function useSyntheseGardee(): SyntheseGardee | null {
  return useObservable(syntheseStore);
}

export function useRedaction(): EtatRedaction {
  return useObservable(redactionStore);
}

/** Rédige si le dossier a changé (ou si on le demande), sinon ne fait rien. */
export async function rediger(dossier: string, opts: { forcer?: boolean } = {}): Promise<void> {
  await chargerSynthese();
  const e = empreinte(dossier);
  if (!opts.forcer && (syntheseStore.get()?.empreinte === e || echecPour === e)) return;
  if (redactionStore.get().status === 'en-cours') return;
  redactionStore.set({ status: 'en-cours' });
  const res = await ai.generateStructured(requeteSynthese(dossier), syntheseIASchema);
  if (!res.ok) {
    echecPour = e;
    redactionStore.set({ status: 'erreur', message: res.error.friendly });
    void log('warn', 'synthese', `Rédaction impossible : ${res.error.kind}`, res.error.message);
    return;
  }
  const gardee: SyntheseGardee = { empreinte: e, at: Date.now(), modele: res.meta.model, promptVersion: SYNTHESE_PROMPT_VERSION, texte: res.data };
  await db.kv.put({ key: SYNTHESE_KEY, value: gardee, updatedAt: Date.now() });
  syntheseStore.set(gardee);
  echecPour = null;
  redactionStore.set({ status: 'repos' });
}
