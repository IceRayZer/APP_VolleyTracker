/**
 * Construit la base de connaissances : inventaire des documents, lots de fiches, vecteurs de sens
 * et sommaire.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/base/generer.ts [--lot actifs|validation|renfo,detente|tous]
 *        [--max 50] [--seulement technique/manchette,Plank] [--forcer] [--a-blanc] [--minutes 280]
 *
 * Variables : GEMINI_API_KEY (obligatoire sauf --a-blanc), GEMINI_MODEL et GEMINI_EMBED_MODEL (facultatifs).
 * Écrit public/base/<lot>.json, <lot>.vec.json, index.json, les photos dans public/base/medias/,
 * l'inventaire dans scripts/base/inventaire/ et les rapports dans docs/base/.
 * Lancé par .github/workflows/base.yml.
 */
import { appendFile, mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CATALOGUE_FORMAT, type Catalogue } from '../../src/lib/base/catalogue';
import { lirePack, type Pack } from '../../src/lib/base/pack';
import type { Fiche } from '../../src/lib/data/schemas';
import { creerGenerateurGemini, creerVectoriseurGemini, ErreurBloquante, type GenerateurIA, type Vectoriseur } from './ia';
import { DOCUMENTS_INVENTAIRE, inventorier, type FichierInventaire } from './inventaire';
import { fetchCached, readJson, ROOT, USER_AGENT, writeText } from './lib';
import { genererLot, type ResultatLot } from './lot';
import { definirLot, estLot, LOTS_INVENTAIRE, TOUS_LES_LOTS, titreValidation, type Lot } from './lots';
import { creerChargeur } from './materiaux';
import { rapportABlanc, rapportMarkdown, resume } from './rapport';
import { VALIDATION } from './selection';
import { vectoriserPack } from './vecteurs';

const BASE_DIR = join(ROOT, 'public', 'base');
const MEDIAS_DIR = join(BASE_DIR, 'medias');
const INVENTAIRE_DIR = join(ROOT, 'scripts', 'base', 'inventaire');

const estFichierPack = (file: string) => file.endsWith('.json') && !file.endsWith('.vec.json') && file !== 'index.json';

async function lirePacks(): Promise<Map<string, unknown>> {
  const packs = new Map<string, unknown>();
  for (const file of (await readdir(BASE_DIR).catch(() => [] as string[])).sort()) {
    if (estFichierPack(file)) packs.set(file.replace(/\.json$/, ''), await readJson(join(BASE_DIR, file)));
  }
  return packs;
}

async function nettoyerMedias(): Promise<number> {
  const utilises = new Set<string>();
  for (const pack of (await lirePacks()).values()) {
    const fiches = (pack as { fiches?: Array<{ medias?: Array<{ url?: string }> }> } | null)?.fiches ?? [];
    for (const f of fiches) for (const m of f.medias ?? []) if (m.url && !/^[a-z]+:/i.test(m.url)) utilises.add(m.url.split('/').pop() ?? '');
  }
  let retires = 0;
  for (const file of await readdir(MEDIAS_DIR).catch(() => [] as string[])) {
    if (!utilises.has(file)) {
      await unlink(join(MEDIAS_DIR, file));
      retires += 1;
    }
  }
  return retires;
}

/** Vérifie que les liens cités sur les fiches répondent encore. */
async function liensCasses(packs: Pack[]): Promise<string[]> {
  const urls = new Set<string>();
  for (const pack of packs) for (const f of pack.fiches as Array<{ sources?: Array<{ url?: string }> }>) for (const s of f.sources ?? []) if (s.url) urls.add(s.url);
  const casses: string[] = [];
  for (const url of urls) {
    try {
      let res = await fetch(url, { method: 'HEAD', headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 405 || res.status === 403) {
        res = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) });
      }
      if (!res.ok) casses.push(`${url} (${res.status})`);
    } catch (err) {
      casses.push(`${url} (${err instanceof Error ? err.message : 'injoignable'})`);
    }
  }
  return casses;
}

/** Le résumé d'un lancement GitHub est limité en taille : un très gros rapport y est coupé (le fichier, lui, est complet). */
function pourResume(rapport: string, max = 60_000): string {
  return rapport.length <= max ? rapport : `${rapport.slice(0, max)}\n\n… (coupé : voir le rapport complet dans docs/base/)`;
}

async function lotsDemandes(valeur: string): Promise<Lot[]> {
  if (valeur === 'tous') return [...TOUS_LES_LOTS];
  const liste =
    valeur === 'actifs'
      ? ((await readJson<string[]>(join(ROOT, 'scripts', 'base', 'lots-actifs.json'))) ?? ['validation'])
      : valeur.split(',').map((s) => s.trim()).filter(Boolean);
  const inconnus = liste.filter((l) => !estLot(l));
  if (inconnus.length) throw new Error(`Lot inconnu : ${inconnus.join(', ')} (lots possibles : ${TOUS_LES_LOTS.join(', ')}, actifs, tous)`);
  return liste as Lot[];
}

/** 1. Inventaire des sujets des documents (reprenable). */
async function faireInventaires(ia: GenerateurIA | undefined, chargeur: ReturnType<typeof creerChargeur>): Promise<{ inventaires: FichierInventaire[]; arret?: string }> {
  const inventaires: FichierInventaire[] = [];
  const couverts = VALIDATION.map(titreValidation);
  let arret: string | undefined;
  for (const document of DOCUMENTS_INVENTAIRE) {
    const fichierPath = join(INVENTAIRE_DIR, `${document}.json`);
    const res = await inventorier({
      document,
      chargeur,
      ...(ia && !arret ? { ia } : {}),
      existant: await readJson(fichierPath),
      dejaCouverts: [...couverts, ...inventaires.flatMap((i) => i.groupes.flatMap((g) => g.sujets.map((s) => s.titre)))],
      journal: (m) => console.log(m),
    });
    if (res.indisponible) console.log(`Inventaire ${document} : document injoignable (${res.indisponible}).`);
    if (res.arret) arret = res.arret;
    const sujets = res.fichier.groupes.reduce((n, g) => n + g.sujets.length, 0);
    console.log(`Inventaire ${document} : ${res.fichier.groupes.length} groupe(s) de pages lus, ${sujets} sujet(s)${res.appels ? `, ${res.appels} appel(s)` : ''}.`);
    if (ia && res.appels > 0) await writeText(fichierPath, `${JSON.stringify(res.fichier, null, 2)}\n`);
    inventaires.push(res.fichier);
  }
  return { inventaires, ...(arret ? { arret } : {}) };
}

/** 3. Vecteurs de sens de chaque pack présent. */
async function faireVecteurs(vectoriseur: Vectoriseur): Promise<void> {
  for (const [lot, data] of await lirePacks()) {
    let fiches: Fiche[];
    try {
      fiches = lirePack(data).fiches;
    } catch {
      continue;
    }
    const fichier = join(BASE_DIR, `${lot}.vec.json`);
    const res = await vectoriserPack({ lot, fiches, existant: await readJson(fichier), vectoriseur, journal: (m) => console.log(m) });
    if (res.nouveaux > 0 || !(await readJson(fichier))) await writeText(fichier, `${JSON.stringify(res.fichier)}\n`);
    console.log(`Vecteurs ${lot} : ${Object.keys(res.fichier.vecteurs).length} / ${fiches.length}${res.nouveaux ? ` (${res.nouveaux} nouveaux)` : ''}.`);
    if (res.arret) break;
  }
}

/** 4. Sommaire des packs, lu par l'app au démarrage de la Bibliothèque. */
async function ecrireCatalogue(maintenant: Date): Promise<Catalogue> {
  const catalogue: Catalogue = { format: CATALOGUE_FORMAT, genereLe: maintenant.toISOString(), packs: [] };
  const fichiers = new Set(await readdir(BASE_DIR).catch(() => [] as string[]));
  for (const [lot, data] of await lirePacks()) {
    try {
      const pack = lirePack(data);
      catalogue.packs.push({ lot, fiches: pack.fiches.length, consignes: pack.consignes, genereLe: pack.genereLe, vecteurs: fichiers.has(`${lot}.vec.json`) });
    } catch {
      // Pack illisible : il n'apparaît pas dans le sommaire.
    }
  }
  catalogue.packs.sort((a, b) => TOUS_LES_LOTS.indexOf(a.lot as Lot) - TOUS_LES_LOTS.indexOf(b.lot as Lot));
  await writeText(join(BASE_DIR, 'index.json'), `${JSON.stringify(catalogue, null, 2)}\n`);
  return catalogue;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      lot: { type: 'string', default: 'actifs' },
      max: { type: 'string' },
      seulement: { type: 'string' },
      forcer: { type: 'boolean', default: false },
      'a-blanc': { type: 'boolean', default: false },
      minutes: { type: 'string' },
    },
  });
  const debut = Date.now();
  const jusqua = values.minutes ? debut + Number.parseInt(values.minutes, 10) * 60_000 : undefined;
  let lots: Lot[];
  try {
    lots = await lotsDemandes(values.lot);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return 1;
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  const sansCle = !values['a-blanc'] && !key;
  // Sans clé, on vérifie quand même que toutes les sources se téléchargent.
  const aBlanc = values['a-blanc'] || sansCle;
  if (sansCle) {
    console.error(
      'Il manque la clé Gemini : seules les sources sont vérifiées. Ajoute-la dans les secrets du dépôt : Settings > Secrets and variables > Actions > New repository secret, nom GEMINI_API_KEY.',
    );
  }
  const max = values.max ? Number.parseInt(values.max, 10) : undefined;
  const ia = aBlanc ? undefined : await creerGenerateurGemini({ key: key ?? '', modele: process.env.GEMINI_MODEL?.trim() || undefined });
  console.log(aBlanc ? 'Mode à blanc : sources rassemblées, aucune IA appelée.' : `Modèle : ${ia?.modele}`);
  console.log(`Lots : ${lots.join(', ')}`);
  const chargeur = creerChargeur();
  const verifiees = (await readJson<Record<string, { empreinte: string }>>(join(ROOT, 'scripts', 'base', 'verifiees.json'))) ?? {};
  const seulement = values.seulement ? new Set(values.seulement.split(',').map((s) => s.trim())) : undefined;

  // 1. Inventaire des documents, seulement si un lot en a besoin.
  let arret: string | undefined;
  let inventaires: FichierInventaire[] = [];
  if (lots.some((l) => LOTS_INVENTAIRE.includes(l))) {
    const inv = await faireInventaires(ia, chargeur);
    inventaires = inv.inventaires;
    arret = inv.arret;
  }

  // 2. Les lots, l'un après l'autre. Après un arrêt (quota, temps), les suivants sont seulement relus.
  const resultats: ResultatLot[] = [];
  const resumeSteps: string[] = [];
  for (const lot of lots) {
    const definition = await definirLot(lot, { chargeur, inventaires });
    const packs = await lirePacks();
    const packFile = join(BASE_DIR, `${lot}.json`);
    console.log(`\n=== Lot ${lot} : ${definition.selection.length} élément(s) ===`);
    const resultat = await genererLot({
      lot,
      selection: definition.selection,
      chargeur,
      ...(ia && !arret ? { ia } : {}),
      packExistant: packs.get(lot),
      autresPacks: [...packs.entries()].filter(([l]) => l !== lot).map(([, p]) => p),
      verifiees,
      ...(max && max > 0 ? { max } : {}),
      forcer: values.forcer,
      ...(seulement ? { seulement } : {}),
      paquet: definition.paquet,
      photos: definition.photos,
      ...(jusqua ? { jusqua } : {}),
      copierImage: async (url, fichier) => {
        await mkdir(MEDIAS_DIR, { recursive: true });
        await writeFile(join(MEDIAS_DIR, fichier), await fetchCached(url));
      },
      enregistrer: async (pack: Pack) => writeText(packFile, `${JSON.stringify(pack, null, 2)}\n`),
      journal: (m) => console.log(m),
    });
    resultats.push(resultat);
    if (resultat.arret) arret = resultat.arret;

    if (aBlanc || !ia) {
      for (const e of resultat.elements.slice(0, 200)) {
        const info = e.statut === 'a-blanc' ? `${e.caracteres} caractères` : e.statut;
        console.log(`${e.cle.padEnd(40)} ${info}${e.fusion.length ? ` · fusion : ${e.fusion.join(', ')}` : ''}`);
        for (const x of e.indisponibles) console.log(`   ! ${x}`);
      }
      if (resultat.elements.length > 200) console.log(`… et ${resultat.elements.length - 200} autres éléments.`);
      resumeSteps.push(rapportABlanc(resultat));
      continue;
    }
    console.log(`${resume(resultat)} ${resultat.appels} appel(s) à l'IA.`);
  }

  if (aBlanc) {
    if (process.env.GITHUB_STEP_SUMMARY) {
      const titre = sansCle ? '> Clé GEMINI_API_KEY absente : aucune fiche générée, sources vérifiées seulement.\n\n' : '';
      await appendFile(process.env.GITHUB_STEP_SUMMARY, titre + resumeSteps.map(pourResume).join('\n\n'));
    }
    // Sans clé : un avertissement visible dans GitHub (pas un échec), rien n'est généré.
    if (sansCle && process.env.GITHUB_ACTIONS) console.log('::warning::Clé GEMINI_API_KEY absente : sources vérifiées seulement, aucune fiche générée.');
    return 0;
  }

  // 3. Vecteurs de sens (recherche par le sens dans l'app).
  try {
    const vectoriseur = await creerVectoriseurGemini({ key: key ?? '', modele: process.env.GEMINI_EMBED_MODEL?.trim() || undefined });
    if (vectoriseur) {
      console.log(`\nVecteurs : modèle ${vectoriseur.modele}, dimension ${vectoriseur.dimension}.`);
      await faireVecteurs(vectoriseur);
    } else console.log('\nAucun modèle de vecteurs accessible : la recherche par le sens attendra.');
  } catch (err) {
    if (err instanceof ErreurBloquante) throw err;
    console.log(`Vecteurs non faits : ${err instanceof Error ? err.message : String(err)}`);
  }

  // 4. Sommaire, photos inutiles, liens et rapports.
  const catalogue = await ecrireCatalogue(new Date());
  const retires = await nettoyerMedias();
  const casses = await liensCasses(resultats.map((r) => r.pack));
  if (casses.length) console.log(`Liens qui ne répondent pas : ${casses.join(', ')}`);
  let erreurs = 0;
  for (const resultat of resultats) {
    const rapport = rapportMarkdown(resultat, casses);
    await writeText(join(ROOT, 'docs', 'base', `rapport-${resultat.pack.lot}.md`), rapport);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${pourResume(rapport)}\n\n`);
    erreurs += resultat.erreursPack.length;
  }
  console.log(
    `\nSommaire : ${catalogue.packs.map((p) => `${p.lot} ${p.fiches}`).join(', ')}.${retires ? ` ${retires} photo(s) inutilisée(s) retirée(s).` : ''}${
      arret ? ` Arrêt avant la fin : ${arret}` : ''
    }`,
  );
  return erreurs > 0 ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error(err instanceof ErreurBloquante ? err.message : err);
    process.exitCode = 1;
  });
