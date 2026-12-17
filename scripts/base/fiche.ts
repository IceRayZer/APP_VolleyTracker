import type { Fiche } from '../../src/lib/data/schemas';
import type { FicheIA } from './consignes';
import type { Materiau } from './materiaux';
import type { ElementSelection } from './selection';

/** Transforme la réponse de l'IA en fiche au format de l'app (avant validation par ficheSchema). */

type MediaRef = Fiche['medias'][number];
type SourceRef = Fiche['sources'][number];

function propre(texts: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of texts) {
    const clean = t.replace(/\s+/g, ' ').trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  }
  return out;
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

/** Une entrée de source par élément d'origine (une fusion en garde plusieurs). */
export function sourcesDe(materiaux: Materiau[]): SourceRef[] {
  const seen = new Set<string>();
  const out: SourceRef[] = [];
  for (const m of materiaux) {
    const key = `${m.source}\u0000${m.originalId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: m.source,
      originalId: m.originalId,
      titre: m.titre,
      url: m.url,
      licence: m.licence,
      ...(m.attribution ? { attribution: m.attribution } : {}),
    });
  }
  return out;
}

export interface VersFicheArgs {
  id: string;
  alias: string[];
  element: ElementSelection;
  materiaux: Materiau[];
  medias: MediaRef[];
  empreinte: string;
  verifiee: boolean;
}

export function versFiche(ia: FicheIA, args: VersFicheArgs): Record<string, unknown> {
  const { element } = args;
  let materiel = unique(ia.materiel);
  const avecBallon = ia.avecBallon || materiel.includes('ballon');
  if (avecBallon && !materiel.includes('ballon')) materiel.push('ballon');
  if (materiel.length > 1) materiel = materiel.filter((m) => m !== 'aucun');
  if (materiel.length === 0) materiel = ['aucun'];

  const min = Math.max(1, Math.round(ia.joueursMin));
  const max = Math.round(ia.joueursMax);
  const dosage = {
    ...(ia.dosage.series > 0 ? { series: Math.round(ia.dosage.series) } : {}),
    ...(ia.dosage.repetitions.trim() ? { repetitions: ia.dosage.repetitions.trim() } : {}),
    ...(ia.dosage.duree.trim() ? { duree: ia.dosage.duree.trim() } : {}),
    ...(ia.dosage.repos.trim() ? { repos: ia.dosage.repos.trim() } : {}),
  };

  return {
    id: args.id,
    alias: args.alias,
    type: element.type,
    domaine: element.domaine,
    titre: ia.titre.trim(),
    resume: ia.resume.trim(),
    ...(ia.objectif.trim() ? { objectif: ia.objectif.trim() } : {}),
    gestes: unique(ia.gestes),
    postes: unique(ia.postes),
    niveau: ia.niveau,
    lieux: unique(ia.lieux),
    materiel,
    joueurs: { min, ...(max >= min && max > 0 ? { max } : {}) },
    avecBallon,
    ...(ia.dureeMin > 0 ? { dureeMin: Math.round(ia.dureeMin) } : {}),
    ...(Object.keys(dosage).length > 0 ? { dosage } : {}),
    muscles: propre(ia.muscles).map((m) => m.toLowerCase()),
    etapes: propre(ia.etapes),
    pointsCles: propre(ia.pointsCles),
    ...(ia.repereVisuel.trim() ? { repereVisuel: ia.repereVisuel.trim() } : {}),
    aEviter: ia.aEviter
      .map((a) => ({ faute: a.faute.trim(), correction: a.correction.trim() }))
      .filter((a) => a.faute && a.correction),
    variantes: { plusFacile: propre(ia.variantesPlusFaciles), plusDur: propre(ia.variantesPlusDures) },
    precautions: propre(ia.precautions),
    medias: args.medias,
    sources: sourcesDe(args.materiaux),
    verification: args.verifiee ? 'verifiee' : 'generee',
    empreinte: args.empreinte,
    retiree: false,
  };
}

/** Tout le texte lisible d'une fiche, pour les contrôles. */
export function texteDeFiche(fiche: Fiche): string[] {
  return [
    fiche.titre,
    fiche.resume,
    fiche.objectif ?? '',
    ...fiche.etapes,
    ...fiche.pointsCles,
    fiche.repereVisuel ?? '',
    ...fiche.aEviter.flatMap((a) => [a.faute, a.correction]),
    ...fiche.variantes.plusFacile,
    ...fiche.variantes.plusDur,
    ...fiche.precautions,
  ].filter(Boolean);
}
