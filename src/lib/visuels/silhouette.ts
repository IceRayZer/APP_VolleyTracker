import { words } from '../journal/text';

/**
 * Silhouette du corps : les zones musculaires dessinées (face et dos) et la correspondance avec
 * les noms de muscles écrits sur les fiches (en français, parfois en anglais dans les bases).
 */

export const REGIONS = [
  'deltoides',
  'coiffe',
  'pectoraux',
  'biceps',
  'triceps',
  'avant-bras',
  'abdominaux',
  'obliques',
  'flechisseurs',
  'quadriceps',
  'adducteurs',
  'tibias',
  'trapezes',
  'dorsaux',
  'lombaires',
  'fessiers',
  'ischios',
  'mollets',
] as const;
export type Region = (typeof REGIONS)[number];

export const REGION_LABELS: Record<Region, string> = {
  deltoides: 'Deltoïdes (épaules)',
  coiffe: 'Coiffe des rotateurs',
  pectoraux: 'Pectoraux',
  biceps: 'Biceps',
  triceps: 'Triceps',
  'avant-bras': 'Avant-bras',
  abdominaux: 'Abdominaux',
  obliques: 'Obliques',
  flechisseurs: 'Fléchisseurs de hanche',
  quadriceps: 'Quadriceps',
  adducteurs: 'Adducteurs',
  tibias: 'Releveurs du pied (tibias)',
  trapezes: 'Trapèzes',
  dorsaux: 'Dorsaux',
  lombaires: 'Lombaires',
  fessiers: 'Fessiers',
  ischios: 'Ischio-jambiers',
  mollets: 'Mollets',
};

/** Mots (sans accents) qui désignent chaque zone. */
const MOTS: Array<[RegExp, Region]> = [
  [/coiffe|rotateur|rotator|sus epineux|infra epineux/, 'coiffe'],
  [/deltoide|epaule|shoulder|delts?\b/, 'deltoides'],
  [/pectora|chest|\bpecs?\b/, 'pectoraux'],
  [/triceps/, 'triceps'],
  [/biceps|brachial/, 'biceps'],
  [/avant bras|forearm|poignet|grip/, 'avant-bras'],
  [/oblique/, 'obliques'],
  [/abdo|grand droit|transverse|\babs\b|core|gainage|sangle/, 'abdominaux'],
  [/flechisseur|psoas|hip flexor|iliaque/, 'flechisseurs'],
  [/adducte/, 'adducteurs'],
  [/quadri|quad\b|cuisse/, 'quadriceps'],
  [/tibia|jambier anterieur|releveur/, 'tibias'],
  [/trapeze|traps?\b/, 'trapezes'],
  [/dorsa|lats?\b|latissimus|grand rond|rhomboide|middle back|haut du dos/, 'dorsaux'],
  [/lombaire|lower back|erecteur|spinal|bas du dos/, 'lombaires'],
  [/fessier|glute|abducte|hanche/, 'fessiers'],
  [/ischio|hamstring/, 'ischios'],
  [/mollet|calf|calves|soleaire|gastrocnemien|triceps sural/, 'mollets'],
];

/** Les zones du corps à éclairer pour une liste de muscles, et les noms qu'on n'a pas su placer. */
export function regionsDesMuscles(muscles: string[]): { regions: Region[]; inconnus: string[] } {
  const regions = new Set<Region>();
  const inconnus: string[] = [];
  for (const muscle of muscles) {
    const texte = words(muscle);
    const trouvees = MOTS.filter(([motif]) => motif.test(texte)).map(([, r]) => r);
    // « triceps sural » est le mollet, pas le triceps du bras.
    const justes = /triceps sural/.test(texte) ? trouvees.filter((r) => r !== 'triceps') : trouvees;
    if (justes.length === 0) inconnus.push(muscle);
    // Un nom précis suffit : « coiffe des rotateurs de l'épaule » ne doit pas éclairer tout le deltoïde.
    for (const r of justes.slice(0, 1)) regions.add(r);
  }
  return { regions: REGIONS.filter((r) => regions.has(r)), inconnus };
}

export type Vue = 'face' | 'dos';

export interface Forme {
  region: Region;
  vue: Vue;
  /** Ellipse (cx, cy, rx, ry) ou chemin SVG, côté gauche de l'image ; `symetrique` la recopie à droite. */
  ellipse?: [number, number, number, number];
  chemin?: string;
  symetrique: boolean;
}

/** Zones dessinées sur une silhouette de 200 × 420 (axe du corps en x = 100). */
export const FORMES: Forme[] = [
  // Face
  { region: 'deltoides', vue: 'face', ellipse: [60, 92, 14, 14], symetrique: true },
  { region: 'pectoraux', vue: 'face', ellipse: [82, 108, 19, 13], symetrique: true },
  { region: 'biceps', vue: 'face', ellipse: [48, 136, 8, 20], symetrique: true },
  { region: 'avant-bras', vue: 'face', ellipse: [44, 184, 7.5, 21], symetrique: true },
  { region: 'abdominaux', vue: 'face', chemin: 'M89 124 h22 a4 4 0 0 1 4 4 v54 a10 10 0 0 1 -10 10 h-10 a10 10 0 0 1 -10 -10 v-54 a4 4 0 0 1 4 -4 z', symetrique: false },
  { region: 'obliques', vue: 'face', ellipse: [75, 160, 8, 22], symetrique: true },
  { region: 'flechisseurs', vue: 'face', ellipse: [82, 210, 9, 9], symetrique: true },
  { region: 'quadriceps', vue: 'face', ellipse: [82, 268, 13, 40], symetrique: true },
  { region: 'adducteurs', vue: 'face', ellipse: [95.5, 250, 4.5, 24], symetrique: true },
  { region: 'tibias', vue: 'face', ellipse: [81, 345, 6.5, 28], symetrique: true },
  // Dos
  { region: 'trapezes', vue: 'dos', chemin: 'M100 68 L72 86 L100 132 L128 86 Z', symetrique: false },
  { region: 'deltoides', vue: 'dos', ellipse: [59, 93, 13, 13], symetrique: true },
  { region: 'coiffe', vue: 'dos', ellipse: [80, 103, 10, 9], symetrique: true },
  { region: 'dorsaux', vue: 'dos', ellipse: [78, 140, 13, 25], symetrique: true },
  { region: 'triceps', vue: 'dos', ellipse: [48, 136, 8, 20], symetrique: true },
  { region: 'avant-bras', vue: 'dos', ellipse: [44, 184, 7.5, 21], symetrique: true },
  { region: 'lombaires', vue: 'dos', chemin: 'M90 162 h20 v32 a6 6 0 0 1 -6 6 h-8 a6 6 0 0 1 -6 -6 z', symetrique: false },
  { region: 'fessiers', vue: 'dos', ellipse: [85, 222, 15, 16], symetrique: true },
  { region: 'ischios', vue: 'dos', ellipse: [83, 275, 12, 36], symetrique: true },
  { region: 'mollets', vue: 'dos', ellipse: [82, 342, 10, 25], symetrique: true },
];
