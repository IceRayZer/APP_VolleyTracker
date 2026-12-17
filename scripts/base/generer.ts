/**
 * Construit un lot de fiches de la base de connaissances.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/base/generer.ts --lot validation [--max 50]
 *        [--seulement technique/manchette,Plank] [--forcer] [--a-blanc]
 *
 * Variables : GEMINI_API_KEY (obligatoire sauf --a-blanc), GEMINI_MODEL (facultatif).
 * Écrit public/base/<lot>.json, les photos dans public/base/medias/ et le rapport dans docs/base/.
 * Lancé par .github/workflows/base.yml.
 */
import { appendFile, mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Pack } from '../../src/lib/base/pack';
import { ErreurBloquante, creerGenerateurGemini } from './ia';
import { fetchCached, readJson, ROOT, USER_AGENT, writeText } from './lib';
import { genererLot } from './lot';
import { creerChargeur } from './materiaux';
import { rapportABlanc, rapportMarkdown, resume } from './rapport';
import { VALIDATION, type ElementSelection } from './selection';

const LOTS: Record<string, ElementSelection[]> = { validation: VALIDATION };

const BASE_DIR = join(ROOT, 'public', 'base');
const MEDIAS_DIR = join(BASE_DIR, 'medias');

async function nettoyerMedias(): Promise<number> {
  const utilises = new Set<string>();
  for (const file of await readdir(BASE_DIR).catch(() => [] as string[])) {
    if (!file.endsWith('.json')) continue;
    const pack = await readJson<{ fiches?: Array<{ medias?: Array<{ url?: string }> }> }>(join(BASE_DIR, file));
    for (const f of pack?.fiches ?? []) for (const m of f.medias ?? []) if (m.url) utilises.add(m.url.split('/').pop() ?? '');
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
async function liensCasses(pack: Pack): Promise<string[]> {
  const urls = new Set<string>();
  for (const f of pack.fiches as Array<{ sources?: Array<{ url?: string }> }>) for (const s of f.sources ?? []) if (s.url) urls.add(s.url);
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

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      lot: { type: 'string', default: 'validation' },
      max: { type: 'string' },
      seulement: { type: 'string' },
      forcer: { type: 'boolean', default: false },
      'a-blanc': { type: 'boolean', default: false },
    },
  });
  const lot = values.lot;
  const selection = LOTS[lot];
  if (!selection) {
    console.error(`Lot inconnu : ${lot} (lots possibles : ${Object.keys(LOTS).join(', ')})`);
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

  const packFile = join(BASE_DIR, `${lot}.json`);
  const rapportFile = join(ROOT, 'docs', 'base', `rapport-${lot}.md`);
  const max = values.max ? Number.parseInt(values.max, 10) : undefined;
  const ia = aBlanc ? undefined : await creerGenerateurGemini({ key: key ?? '', modele: process.env.GEMINI_MODEL?.trim() || undefined });
  console.log(aBlanc ? 'Mode à blanc : sources rassemblées, aucune IA appelée.' : `Modèle : ${ia?.modele}`);

  const resultat = await genererLot({
    lot,
    selection,
    chargeur: creerChargeur(),
    ...(ia ? { ia } : {}),
    packExistant: await readJson(packFile),
    verifiees: (await readJson<Record<string, { empreinte: string }>>(join(ROOT, 'scripts', 'base', 'verifiees.json'))) ?? {},
    ...(max && max > 0 ? { max } : {}),
    forcer: values.forcer,
    ...(values.seulement ? { seulement: new Set(values.seulement.split(',').map((s) => s.trim())) } : {}),
    copierImage: async (url, fichier) => {
      await mkdir(MEDIAS_DIR, { recursive: true });
      await writeFile(join(MEDIAS_DIR, fichier), await fetchCached(url));
    },
    enregistrer: async (pack: Pack) => writeText(packFile, `${JSON.stringify(pack, null, 2)}\n`),
    journal: (m) => console.log(m),
  });

  if (aBlanc) {
    for (const e of resultat.elements) {
      const info = e.statut === 'a-blanc' ? `${e.caracteres} caractères` : e.statut;
      console.log(`${e.cle.padEnd(40)} ${info}${e.fusion.length ? ` · fusion : ${e.fusion.join(', ')}` : ''}`);
      for (const x of e.indisponibles) console.log(`   ! ${x}`);
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
      const titre = sansCle ? '> Clé GEMINI_API_KEY absente : aucune fiche générée, sources vérifiées seulement.\n\n' : '';
      await appendFile(process.env.GITHUB_STEP_SUMMARY, titre + rapportABlanc(resultat));
    }
    // Sans clé : un avertissement visible dans GitHub (pas un échec), rien n'est généré.
    if (sansCle && process.env.GITHUB_ACTIONS) console.log('::warning::Clé GEMINI_API_KEY absente : sources vérifiées seulement, aucune fiche générée.');
    return 0;
  }

  const retires = await nettoyerMedias();
  const casses = await liensCasses(resultat.pack);
  if (casses.length) console.log(`Liens qui ne répondent pas : ${casses.join(', ')}`);
  const rapport = rapportMarkdown(resultat, casses);
  await writeText(rapportFile, rapport);
  console.log(`\n${resume(resultat)}${retires ? ` ${retires} photo(s) inutilisée(s) retirée(s).` : ''}`);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, rapport);
  return resultat.erreursPack.length > 0 ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error(err instanceof ErreurBloquante ? err.message : err);
    process.exitCode = 1;
  });
