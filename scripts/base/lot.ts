import { z } from 'zod';
import { parseJsonLoose } from '../../src/lib/ai/gateway';
import type { ChatMessage } from '../../src/lib/ai/types';
import { PACK_FORMAT, packSchema, type Pack, type Revue } from '../../src/lib/base/pack';
import { ficheId } from '../../src/lib/data/ids';
import { ficheSchema, type Fiche } from '../../src/lib/data/schemas';
import { CONSIGNES_VERSION, SYSTEME, consigneCorrection, construirePrompt, ficheIASchema } from './consignes';
import { controlerFiche, controlerPack } from './controle';
import { trouverJumeau } from './dedup';
import { versFiche } from './fiche';
import { ErreurBloquante, QuotaEpuise, type GenerateurIA } from './ia';
import { sha256 } from './lib';
import { chargerMateriau, materiauExds, materiauFedb, type Chargeur, type Materiau } from './materiaux';
import type { ElementSelection } from './selection';

/**
 * Génération d'un lot de fiches, par petits pas et reprenable :
 * - une fiche dont les sources et les consignes n'ont pas changé n'est jamais refaite ;
 * - le pack est enregistré après chaque fiche ;
 * - au quota du jour, le lot s'arrête proprement et le lancement suivant reprend la suite.
 */

export type Statut = 'generee' | 'inchangee' | 'refusee' | 'reportee' | 'sans-materiau' | 'a-blanc';

export interface ResultatElement {
  cle: string;
  domaine: ElementSelection['domaine'];
  id: string;
  titre?: string;
  statut: Statut;
  erreurs: string[];
  indisponibles: string[];
  fusion: string[];
  /** Taille du texte envoyé à l'IA (mode à blanc). */
  caracteres?: number;
  /** Sources réellement trouvées, avec la taille de leurs passages. */
  trouvees?: Array<{ source: string; caracteres: number }>;
}

export interface ResultatLot {
  pack: Pack;
  elements: ResultatElement[];
  /** Raison d'un arrêt avant la fin (quota). */
  arret?: string;
  erreursPack: string[];
  modele: string;
}

export interface DepsLot {
  lot: string;
  selection: ElementSelection[];
  chargeur: Chargeur;
  /** Absent : mode « à blanc », qui rassemble les sources sans appeler l'IA. */
  ia?: GenerateurIA;
  packExistant?: unknown;
  /** Fiches relues et validées à la main : identifiant → empreinte au moment de la relecture. */
  verifiees?: Record<string, { empreinte: string }>;
  /** Nombre maximal de fiches à (re)générer dans ce lancement. */
  max?: number;
  forcer?: boolean;
  /** Ne (re)générer que ces éléments (clés de la sélection). */
  seulement?: Set<string>;
  copierImage(url: string, fichier: string): Promise<void>;
  enregistrer(pack: Pack): Promise<void>;
  journal?(message: string): void;
  maintenant?(): Date;
}

const SCHEMA_IA = (() => {
  const { $schema: _ignore, ...schema } = z.toJSONSchema(ficheIASchema) as Record<string, unknown>;
  return schema;
})();

function lirePackExistant(data: unknown): { fiches: Map<string, Fiche>; revue: Record<string, Revue> } {
  const parsed = packSchema.safeParse(data);
  const fiches = new Map<string, Fiche>();
  if (!parsed.success) return { fiches, revue: {} };
  for (const raw of parsed.data.fiches) {
    const fiche = ficheSchema.safeParse(raw);
    if (fiche.success) fiches.set(fiche.data.id, fiche.data);
  }
  return { fiches, revue: parsed.data.revue };
}

/** Identifiant permanent : la base d'origine pour un exercice importé, sinon la synthèse maison. */
export async function idElement(element: ElementSelection): Promise<string> {
  const premier = element.materiaux[0];
  if (premier && (premier.kind === 'free-exercise-db' || premier.kind === 'exercises-dataset')) {
    return ficheId(premier.kind, premier.id);
  }
  return ficheId('volleytracker', element.cle);
}

async function rassembler(
  element: ElementSelection,
  chargeur: Chargeur,
): Promise<{ materiaux: Materiau[]; indisponibles: string[]; jumeaux: Materiau[] }> {
  const materiaux: Materiau[] = [];
  const indisponibles: string[] = [];
  for (const ref of element.materiaux) {
    try {
      materiaux.push(await chargerMateriau(ref, chargeur));
    } catch (err) {
      indisponibles.push(err instanceof Error ? err.message : String(err));
    }
  }
  // Dédoublonnage : le même exercice dans l'autre base rejoint la fiche.
  const jumeaux: Materiau[] = [];
  const premier = element.materiaux[0];
  const principal = materiaux[0];
  if (principal?.nom && premier && (premier.kind === 'free-exercise-db' || premier.kind === 'exercises-dataset')) {
    try {
      let m: Materiau | undefined;
      if (premier.kind === 'free-exercise-db') {
        const jumeau = trouverJumeau(principal.nom, await chargeur.exercisesDataset(), (e) => e.name);
        if (jumeau) m = materiauExds(jumeau);
      } else {
        const jumeau = trouverJumeau(principal.nom, await chargeur.freeExerciseDb(), (e) => e.name);
        if (jumeau) m = materiauFedb(jumeau);
      }
      if (m && !materiaux.some((x) => x.source === m.source && x.originalId === m.originalId)) jumeaux.push(m);
    } catch (err) {
      indisponibles.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { materiaux: [...materiaux, ...jumeaux], indisponibles, jumeaux };
}

function erreursZod(error: z.ZodError): string[] {
  return error.issues.slice(0, 8).map((i) => `Champ ${i.path.join('.') || '(racine)'} : ${i.message}`);
}

export async function genererLot(deps: DepsLot): Promise<ResultatLot> {
  const journal = deps.journal ?? (() => {});
  const maintenant = deps.maintenant ?? (() => new Date());
  const max = deps.max ?? Number.POSITIVE_INFINITY;
  const verifiees = deps.verifiees ?? {};
  const existant = lirePackExistant(deps.packExistant);
  const fiches = new Map<string, Fiche>();
  const revue: Record<string, Revue> = {};
  const elements: ResultatElement[] = [];
  const modele = deps.ia?.modele ?? 'à blanc';
  let generees = 0;
  let arret: string | undefined;

  const ordre: string[] = [];
  const pack = (): Pack => ({
    format: PACK_FORMAT,
    lot: deps.lot,
    consignes: CONSIGNES_VERSION,
    modele,
    genereLe: maintenant().toISOString(),
    fiches: ordre.map((id) => fiches.get(id)).filter((f): f is Fiche => Boolean(f)),
    revue: Object.fromEntries(ordre.filter((id) => revue[id]).map((id) => [id, revue[id] as Revue])),
  });

  /** Garde l'ancienne version d'une fiche (avec son statut de vérification à jour). */
  function garder(id: string): Fiche | undefined {
    const ancienne = existant.fiches.get(id);
    if (!ancienne) return undefined;
    const verifiee = verifiees[id]?.empreinte !== undefined && verifiees[id]?.empreinte === ancienne.empreinte;
    const fiche: Fiche = { ...ancienne, verification: verifiee ? 'verifiee' : 'generee' };
    fiches.set(id, fiche);
    const r = existant.revue[id];
    if (r) revue[id] = r;
    return fiche;
  }

  for (const element of deps.selection) {
    const id = await idElement(element);
    ordre.push(id);
    const res: ResultatElement = { cle: element.cle, domaine: element.domaine, id, statut: 'reportee', erreurs: [], indisponibles: [], fusion: [] };
    elements.push(res);

    if (arret || generees >= max) {
      res.titre = garder(id)?.titre;
      continue;
    }

    const { materiaux, indisponibles, jumeaux } = await rassembler(element, deps.chargeur);
    res.indisponibles = indisponibles;
    res.fusion = jumeaux.map((j) => `${j.titre} (${j.source})`);
    res.trouvees = materiaux.map((m) => ({ source: m.source, caracteres: m.texte.length }));
    if (materiaux.length === 0) {
      res.statut = 'sans-materiau';
      res.titre = garder(id)?.titre;
      continue;
    }

    const empreinte = sha256(
      JSON.stringify({ consignes: CONSIGNES_VERSION, element, materiaux: materiaux.map((m) => [m.source, m.originalId, m.empreinte]) }),
    );
    const ancienne = existant.fiches.get(id);
    const demandee = deps.seulement ? deps.seulement.has(element.cle) : true;
    if (ancienne && ((ancienne.empreinte === empreinte && !deps.forcer) || !demandee)) {
      res.statut = 'inchangee';
      res.titre = garder(id)?.titre;
      continue;
    }
    if (!demandee) continue;

    const prompt = construirePrompt(element, materiaux);
    if (!deps.ia) {
      res.statut = 'a-blanc';
      res.caracteres = SYSTEME.length + prompt.length;
      continue;
    }

    const alias = await Promise.all(jumeaux.map((j) => ficheId(j.source, j.originalId)));
    const images = materiaux.flatMap((m) => m.images).slice(0, 2);
    const medias = images.map((_, n) => ({
      kind: 'image' as const,
      url: `base/medias/${id}-${n}.jpg`,
      attribution: 'Photo : Free Exercise DB, domaine public',
    }));
    const messages: ChatMessage[] = [{ role: 'user', text: prompt }];
    journal(`→ ${element.cle}`);

    try {
      let acceptee: { fiche: Fiche; avertissements: string[]; ajouts: string[]; doutes: string[] } | undefined;
      for (let essai = 1; essai <= 2 && !acceptee; essai += 1) {
        const texte = await deps.ia.generer(SYSTEME, messages, SCHEMA_IA);
        let erreurs: string[] = [];
        let json: unknown;
        try {
          json = parseJsonLoose(texte);
        } catch {
          erreurs = ['La réponse n’est pas un JSON lisible.'];
        }
        if (erreurs.length === 0) {
          const ia = ficheIASchema.safeParse(json);
          if (!ia.success) erreurs = erreursZod(ia.error);
          else {
            const brute = versFiche(ia.data, { id, alias, element, materiaux, medias, empreinte, verifiee: false });
            const fiche = ficheSchema.safeParse(brute);
            if (!fiche.success) erreurs = erreursZod(fiche.error);
            else {
              const controle = controlerFiche(fiche.data, materiaux);
              erreurs = controle.erreurs;
              if (erreurs.length === 0) {
                acceptee = {
                  fiche: fiche.data,
                  avertissements: controle.avertissements,
                  ajouts: ia.data.ajoutsHorsSource.filter((a) => a.trim()),
                  doutes: ia.data.doutesSurLaSource.filter((d) => d.trim()),
                };
              }
            }
          }
        }
        if (!acceptee) {
          res.erreurs = erreurs;
          messages.push({ role: 'model', text: texte }, { role: 'user', text: consigneCorrection(erreurs) });
        }
      }
      generees += 1;
      if (!acceptee) {
        res.statut = 'refusee';
        res.titre = garder(id)?.titre;
        journal(`  refusée : ${res.erreurs.join(' | ')}`);
        continue;
      }
      for (const [n, url] of images.entries()) await deps.copierImage(url, `${id}-${n}.jpg`);
      fiches.set(id, acceptee.fiche);
      revue[id] = {
        avertissements: acceptee.avertissements,
        ajouts: acceptee.ajouts,
        doutes: acceptee.doutes,
        fusion: res.fusion,
        modele,
        consignes: CONSIGNES_VERSION,
      };
      res.statut = 'generee';
      res.erreurs = [];
      res.titre = acceptee.fiche.titre;
      await deps.enregistrer(pack());
      journal(`  ✓ ${acceptee.fiche.titre}${acceptee.avertissements.length ? ` (${acceptee.avertissements.length} avertissement(s))` : ''}`);
    } catch (err) {
      if (err instanceof QuotaEpuise) {
        arret = err.message;
        res.titre = garder(id)?.titre;
        journal(`  ${err.message} : arrêt du lot, la suite au prochain lancement.`);
        continue;
      }
      if (err instanceof ErreurBloquante) {
        if (fiches.size > 0) await deps.enregistrer(pack());
        throw err;
      }
      res.statut = 'refusee';
      res.erreurs = [err instanceof Error ? err.message : String(err)];
      res.titre = garder(id)?.titre;
      journal(`  échec : ${res.erreurs[0]}`);
    }
  }

  const final = pack();
  if (deps.ia) await deps.enregistrer(final);
  return {
    pack: final,
    elements,
    ...(arret ? { arret } : {}),
    erreursPack: controlerPack(final.fiches as Fiche[]),
    modele,
  };
}
