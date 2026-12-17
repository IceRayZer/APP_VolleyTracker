import { z } from 'zod';
import { parseJsonLoose } from '../../src/lib/ai/gateway';
import type { ChatMessage } from '../../src/lib/ai/types';
import { PACK_FORMAT, packSchema, type Pack, type Revue } from '../../src/lib/base/pack';
import { ficheId } from '../../src/lib/data/ids';
import { ficheSchema, type Fiche } from '../../src/lib/data/schemas';
import {
  CONSIGNES_VERSION,
  SYSTEME,
  consigneCorrection,
  construirePrompt,
  construirePromptPaquet,
  ficheIASchema,
  paquetIASchema,
  type FicheIA,
} from './consignes';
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
 * - une fiche déjà faite dans un autre pack (le jeu de validation, par exemple) est reprise telle quelle ;
 * - les exercices tirés des bases ouvertes partent par paquets (plusieurs fiches par appel à l'IA) ;
 * - le pack est enregistré après chaque fiche ou paquet ;
 * - au quota du jour, le lot s'arrête proprement et le lancement suivant reprend la suite.
 */

export type Statut = 'generee' | 'inchangee' | 'reprise' | 'refusee' | 'reportee' | 'sans-materiau' | 'a-blanc';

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
  /** Appels faits à l'IA pendant ce lancement. */
  appels: number;
}

export interface DepsLot {
  lot: string;
  selection: ElementSelection[];
  chargeur: Chargeur;
  /** Absent : mode « à blanc », qui rassemble les sources sans appeler l'IA. */
  ia?: GenerateurIA;
  packExistant?: unknown;
  /** Autres packs déjà faits : une fiche identique (même empreinte) y est reprise sans appel à l'IA. */
  autresPacks?: unknown[];
  /** Fiches relues et validées à la main : identifiant → empreinte au moment de la relecture. */
  verifiees?: Record<string, { empreinte: string }>;
  /** Nombre maximal de fiches à (re)générer dans ce lancement. */
  max?: number;
  forcer?: boolean;
  /** Ne (re)générer que ces éléments (clés de la sélection). */
  seulement?: Set<string>;
  /** Fiches par appel pour les exercices tirés des bases ouvertes (1 : une fiche par appel). */
  paquet?: number;
  /** Photos : copiées dans l'app (« copier ») ou laissées à leur adresse d'origine (« lier »). */
  photos?: 'copier' | 'lier';
  /** Heure limite (ms) : au-delà, le lot s'arrête proprement, comme au quota. */
  jusqua?: number;
  copierImage(url: string, fichier: string): Promise<void>;
  enregistrer(pack: Pack): Promise<void>;
  journal?(message: string): void;
  maintenant?(): Date;
}

function schemaJson(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignore, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json;
}
const SCHEMA_IA = schemaJson(ficheIASchema);
const SCHEMA_PAQUET = schemaJson(paquetIASchema);

interface PackExistant {
  fiches: Map<string, Fiche>;
  revue: Record<string, Revue>;
}

function lirePackExistant(data: unknown): PackExistant {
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

/** Un exercice tiré d'une base ouverte, sans document à résumer : il peut partir dans un paquet. */
function enPaquet(element: ElementSelection): boolean {
  return element.materiaux.every((m) => m.kind === 'free-exercise-db' || m.kind === 'exercises-dataset');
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

/** Une fiche à rédiger, avec tout ce qu'il faut pour l'appel à l'IA et le contrôle. */
interface Preparation {
  element: ElementSelection;
  id: string;
  res: ResultatElement;
  materiaux: Materiau[];
  empreinte: string;
  alias: string[];
  images: string[];
  medias: Fiche['medias'];
}

interface Acceptee {
  fiche: Fiche;
  avertissements: string[];
  ajouts: string[];
  doutes: string[];
}

/** Contrôle une fiche rendue par l'IA : schéma, puis relecture automatique. */
function evaluer(p: Preparation, json: unknown): { acceptee?: Acceptee; erreurs: string[] } {
  const ia = ficheIASchema.safeParse(json);
  if (!ia.success) return { erreurs: erreursZod(ia.error) };
  return evaluerFicheIA(p, ia.data);
}

function evaluerFicheIA(p: Preparation, ia: FicheIA): { acceptee?: Acceptee; erreurs: string[] } {
  const brute = versFiche(ia, { id: p.id, alias: p.alias, element: p.element, materiaux: p.materiaux, medias: p.medias, empreinte: p.empreinte, verifiee: false });
  const fiche = ficheSchema.safeParse(brute);
  if (!fiche.success) return { erreurs: erreursZod(fiche.error) };
  const controle = controlerFiche(fiche.data, p.materiaux);
  if (controle.erreurs.length > 0) return { erreurs: controle.erreurs };
  return {
    erreurs: [],
    acceptee: {
      fiche: fiche.data,
      avertissements: controle.avertissements,
      ajouts: ia.ajoutsHorsSource.filter((a) => a.trim()),
      doutes: ia.doutesSurLaSource.filter((d) => d.trim()),
    },
  };
}

export async function genererLot(deps: DepsLot): Promise<ResultatLot> {
  const journal = deps.journal ?? (() => {});
  const maintenant = deps.maintenant ?? (() => new Date());
  const max = deps.max ?? Number.POSITIVE_INFINITY;
  const taillePaquet = Math.max(1, deps.paquet ?? 1);
  const verifiees = deps.verifiees ?? {};
  const existant = lirePackExistant(deps.packExistant);
  const autres = (deps.autresPacks ?? []).map(lirePackExistant);
  const fiches = new Map<string, Fiche>();
  const revue: Record<string, Revue> = {};
  const elements: ResultatElement[] = [];
  const modele = deps.ia?.modele ?? 'à blanc';
  let arret: string | undefined;
  let appels = 0;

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

  /** Pose une fiche dans le pack, avec son statut de vérification à jour. */
  function poser(id: string, source: PackExistant): Fiche | undefined {
    const ancienne = source.fiches.get(id);
    if (!ancienne) return undefined;
    const verifiee = verifiees[id]?.empreinte !== undefined && verifiees[id]?.empreinte === ancienne.empreinte;
    const fiche: Fiche = { ...ancienne, verification: verifiee ? 'verifiee' : 'generee' };
    fiches.set(id, fiche);
    const r = source.revue[id];
    if (r) revue[id] = r;
    return fiche;
  }
  /** Garde l'ancienne version d'une fiche de ce pack. */
  const garder = (id: string) => poser(id, existant);

  // 1. Préparation : sources, empreinte, et ce qui peut être gardé ou repris sans appel à l'IA.
  const aRediger: Preparation[] = [];
  for (const element of deps.selection) {
    const id = await idElement(element);
    if (ordre.includes(id)) continue;
    ordre.push(id);
    const res: ResultatElement = { cle: element.cle, domaine: element.domaine, id, statut: 'reportee', erreurs: [], indisponibles: [], fusion: [] };
    elements.push(res);
    const demandee = deps.seulement ? deps.seulement.has(element.cle) : true;
    const ancienne = existant.fiches.get(id);

    if (aRediger.length >= max || (!demandee && ancienne)) {
      res.titre = garder(id)?.titre;
      if (ancienne && !demandee) res.statut = 'inchangee';
      continue;
    }
    if (!demandee) continue;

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
    if (!deps.forcer) {
      if (ancienne?.empreinte === empreinte) {
        res.statut = 'inchangee';
        res.titre = garder(id)?.titre;
        continue;
      }
      const ailleurs = autres.find((a) => a.fiches.get(id)?.empreinte === empreinte);
      if (ailleurs) {
        res.statut = 'reprise';
        res.titre = poser(id, ailleurs)?.titre;
        continue;
      }
    }

    if (!deps.ia) {
      res.statut = 'a-blanc';
      res.caracteres = SYSTEME.length + construirePrompt(element, materiaux).length;
      continue;
    }

    const images = materiaux.flatMap((m) => m.images).slice(0, 2);
    const copier = (deps.photos ?? 'copier') === 'copier';
    aRediger.push({
      element,
      id,
      res,
      materiaux,
      empreinte,
      alias: await Promise.all(jumeaux.map((j) => ficheId(j.source, j.originalId))),
      images,
      medias: images.map((url, n) => ({
        kind: 'image' as const,
        url: copier ? `base/medias/${id}-${n}.jpg` : url,
        attribution: 'Photo : Free Exercise DB, domaine public',
      })),
    });
  }

  // 2. Rédaction.
  async function accepter(p: Preparation, a: Acceptee): Promise<void> {
    if ((deps.photos ?? 'copier') === 'copier') {
      for (const [n, url] of p.images.entries()) await deps.copierImage(url, `${p.id}-${n}.jpg`);
    }
    fiches.set(p.id, a.fiche);
    revue[p.id] = { avertissements: a.avertissements, ajouts: a.ajouts, doutes: a.doutes, fusion: p.res.fusion, modele, consignes: CONSIGNES_VERSION };
    p.res.statut = 'generee';
    p.res.erreurs = [];
    p.res.titre = a.fiche.titre;
    journal(`  ✓ ${a.fiche.titre}${a.avertissements.length ? ` (${a.avertissements.length} avertissement(s))` : ''}`);
  }

  function refuser(p: Preparation, erreurs: string[]): void {
    p.res.statut = 'refusee';
    p.res.erreurs = erreurs;
    p.res.titre = garder(p.id)?.titre;
    journal(`  refusée (${p.element.cle}) : ${erreurs.join(' | ')}`);
  }

  async function appeler(messages: ChatMessage[], schema: Record<string, unknown>): Promise<string> {
    appels += 1;
    return deps.ia!.generer(SYSTEME, messages, schema);
  }

  /** Une fiche par appel, avec une seconde chance après la liste des erreurs. */
  async function rediger(p: Preparation): Promise<void> {
    journal(`→ ${p.element.cle}`);
    const messages: ChatMessage[] = [{ role: 'user', text: construirePrompt(p.element, p.materiaux) }];
    let erreurs: string[] = [];
    for (let essai = 1; essai <= 2; essai += 1) {
      const texte = await appeler(messages, SCHEMA_IA);
      let json: unknown;
      try {
        json = parseJsonLoose(texte);
      } catch {
        json = undefined;
      }
      const resultat = json === undefined ? { erreurs: ['La réponse n’est pas un JSON lisible.'] } : evaluer(p, json);
      if (resultat.acceptee) return accepter(p, resultat.acceptee);
      erreurs = resultat.erreurs;
      messages.push({ role: 'model', text: texte }, { role: 'user', text: consigneCorrection(erreurs) });
    }
    refuser(p, erreurs);
  }

  /** Plusieurs exercices en un appel ; ce qui manque ou ne passe pas le contrôle repart seul. */
  async function redigerPaquet(paquet: Preparation[]): Promise<Preparation[]> {
    journal(`→ paquet : ${paquet.map((p) => p.element.cle).join(', ')}`);
    const texte = await appeler([{ role: 'user', text: construirePromptPaquet(paquet.map((p) => ({ element: p.element, materiaux: p.materiaux }))) }], SCHEMA_PAQUET);
    let rendues: Array<FicheIA & { cle: string }> = [];
    try {
      const parsed = paquetIASchema.safeParse(parseJsonLoose(texte));
      if (parsed.success) rendues = parsed.data.fiches;
      else journal(`  paquet illisible : ${erreursZod(parsed.error).join(' | ')}`);
    } catch {
      journal('  paquet illisible : la réponse n’est pas un JSON.');
    }
    const aRefaire: Preparation[] = [];
    for (const p of paquet) {
      const rendue = rendues.find((f) => f.cle === p.element.cle);
      if (!rendue) {
        aRefaire.push(p);
        continue;
      }
      const { cle: _cle, ...ia } = rendue;
      const resultat = evaluerFicheIA(p, ia);
      if (resultat.acceptee) await accepter(p, resultat.acceptee);
      else aRefaire.push(p);
    }
    return aRefaire;
  }

  const file = [...aRediger];
  while (file.length > 0 && !arret) {
    if (deps.jusqua !== undefined && maintenant().getTime() > deps.jusqua) {
      arret = 'temps du lancement écoulé';
      journal(`  ${arret} : la suite au prochain lancement.`);
      break;
    }
    const tete = file[0] as Preparation;
    const lot: Preparation[] = [];
    if (taillePaquet > 1 && enPaquet(tete.element)) {
      while (lot.length < taillePaquet && file[0] && enPaquet(file[0].element)) lot.push(file.shift() as Preparation);
    } else {
      lot.push(file.shift() as Preparation);
    }
    try {
      if (lot.length > 1) {
        // Ce qui n'est pas passé repart une fiche à la fois.
        for (const p of await redigerPaquet(lot)) await rediger(p);
      } else {
        await rediger(lot[0] as Preparation);
      }
      await deps.enregistrer(pack());
    } catch (err) {
      if (err instanceof QuotaEpuise) {
        arret = err.message;
        for (const p of lot) if (p.res.statut === 'reportee') p.res.titre = garder(p.id)?.titre;
        journal(`  ${err.message} : arrêt du lot, la suite au prochain lancement.`);
        break;
      }
      if (err instanceof ErreurBloquante) {
        if (fiches.size > 0) await deps.enregistrer(pack());
        throw err;
      }
      for (const p of lot) if (p.res.statut === 'reportee') refuser(p, [err instanceof Error ? err.message : String(err)]);
    }
  }
  // Ce qui n'a pas pu partir (quota) garde son ancienne version.
  for (const p of file) p.res.titre = garder(p.id)?.titre;

  const final = pack();
  if (deps.ia) await deps.enregistrer(final);
  return {
    pack: final,
    elements,
    ...(arret ? { arret } : {}),
    erreursPack: controlerPack(final.fiches as Fiche[]),
    modele,
    appels,
  };
}
