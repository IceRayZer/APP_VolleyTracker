/**
 * Postures des gestes de base, en schémas animés (personnage de profil, tourné vers la droite).
 * Chaque geste est une suite d'images clés ; l'app passe de l'une à l'autre en douceur.
 * Repère : 200 × 210, sol en y = 205.
 */

export type Point = [number, number];

export interface Pose {
  /** Hanche, cou (épaules), et la tête (calculée si absente). */
  bassin: Point;
  cou: Point;
  tete?: Point;
  /** Bras et jambe du côté visible (A) et de l'autre côté (B). */
  coudeA: Point;
  mainA: Point;
  coudeB: Point;
  mainB: Point;
  genouA: Point;
  piedA: Point;
  genouB: Point;
  piedB: Point;
  ballon?: Point;
}

export interface ImageCle {
  pose: Pose;
  /** Ce qu'il faut regarder sur cette image, en une phrase. */
  legende: string;
}

export interface Posture {
  id: PostureId;
  titre: string;
  images: ImageCle[];
  /** Dessiner le filet (attaque, contre). */
  filet?: boolean;
}

export const POSTURE_IDS = ['attente', 'manchette', 'passe-haute', 'service-bas', 'service-haut', 'attaque', 'contre', 'defense'] as const;
export type PostureId = (typeof POSTURE_IDS)[number];

/** Décale toute une pose (saut). */
function decaler(p: Pose, dx: number, dy: number): Pose {
  const m = (pt: Point): Point => [pt[0] + dx, pt[1] + dy];
  return {
    bassin: m(p.bassin),
    cou: m(p.cou),
    ...(p.tete ? { tete: m(p.tete) } : {}),
    coudeA: m(p.coudeA),
    mainA: m(p.mainA),
    coudeB: m(p.coudeB),
    mainB: m(p.mainB),
    genouA: m(p.genouA),
    piedA: m(p.piedA),
    genouB: m(p.genouB),
    piedB: m(p.piedB),
    ...(p.ballon ? { ballon: m(p.ballon) } : {}),
  };
}

const ATTENTE: Pose = {
  bassin: [95, 130],
  cou: [113, 76],
  coudeA: [126, 104],
  mainA: [141, 118],
  coudeB: [120, 106],
  mainB: [135, 121],
  genouA: [121, 160],
  piedA: [113, 203],
  genouB: [89, 164],
  piedB: [71, 203],
};

const SAUT_JAMBES = { genouA: [112, 128] as Point, piedA: [104, 160] as Point, genouB: [96, 131] as Point, piedB: [86, 163] as Point };

export const POSTURES: Record<PostureId, Posture> = {
  attente: {
    id: 'attente',
    titre: 'Position d’attente',
    images: [
      { pose: ATTENTE, legende: 'Pieds plus larges que les épaules, genoux fléchis, poids sur l’avant des pieds.' },
      { pose: { ...decaler(ATTENTE, 0, 5), piedA: ATTENTE.piedA, piedB: ATTENTE.piedB }, legende: 'Petits rebonds sur place : tu es prêt à partir dans toutes les directions.' },
    ],
  },
  manchette: {
    id: 'manchette',
    titre: 'Manchette',
    images: [
      { pose: { ...ATTENTE, ballon: [176, 70] }, legende: 'Face au ballon, en position basse, bras relâchés devant toi.' },
      {
        pose: { ...ATTENTE, bassin: [97, 126], cou: [111, 78], coudeA: [137, 106], mainA: [152, 121], coudeB: [134, 108], mainB: [150, 123], genouA: [119, 158], ballon: [161, 112] },
        legende: 'Bras tendus et serrés : le plateau des avant-bras vise la cible, ce sont les jambes qui poussent.',
      },
    ],
  },
  'passe-haute': {
    id: 'passe-haute',
    titre: 'Passe haute (touche)',
    images: [
      {
        pose: { ...ATTENTE, bassin: [98, 126], cou: [106, 72], coudeA: [124, 62], mainA: [121, 40], coudeB: [118, 64], mainB: [115, 42], ballon: [121, 22] },
        legende: 'Sous le ballon, mains en coupe au-dessus du front, coudes ouverts.',
      },
      {
        pose: { ...ATTENTE, bassin: [101, 116], cou: [110, 62], genouA: [114, 156], genouB: [94, 160], coudeA: [125, 40], mainA: [134, 20], coudeB: [120, 42], mainB: [129, 22], ballon: [142, 4] },
        legende: 'Tout le corps se déplie vers la cible : les jambes, puis les bras, les doigts accompagnent.',
      },
    ],
  },
  'service-bas': {
    id: 'service-bas',
    titre: 'Service par en dessous',
    images: [
      {
        pose: { ...ATTENTE, bassin: [95, 128], cou: [108, 76], coudeA: [97, 110], mainA: [80, 128], coudeB: [122, 102], mainB: [134, 120], genouA: [118, 162], genouB: [86, 162], ballon: [140, 113] },
        legende: 'Ballon tenu devant toi, bras qui frappe en arrière, poids sur le pied arrière.',
      },
      {
        pose: { ...ATTENTE, bassin: [100, 126], cou: [114, 76], coudeA: [129, 110], mainA: [146, 117], coudeB: [117, 106], mainB: [118, 128], genouA: [122, 160], genouB: [92, 162], ballon: [151, 108] },
        legende: 'Le bras balance comme un pendule et frappe sous le ballon ; le poids passe vers l’avant.',
      },
    ],
  },
  'service-haut': {
    id: 'service-haut',
    titre: 'Service par le haut (flottant)',
    images: [
      {
        pose: { ...ATTENTE, bassin: [95, 122], cou: [102, 70], genouA: [114, 160], genouB: [88, 160], coudeA: [92, 50], mainA: [84, 30], coudeB: [118, 52], mainB: [126, 34], ballon: [130, 14] },
        legende: 'Lance le ballon devant l’épaule qui frappe ; coude haut, en arrière.',
      },
      {
        pose: { ...ATTENTE, bassin: [100, 120], cou: [110, 68], genouA: [118, 160], genouB: [92, 162], coudeA: [118, 44], mainA: [128, 22], coudeB: [117, 88], mainB: [122, 108], ballon: [133, 14] },
        legende: 'Frappe bras tendu, au plus haut, main ferme au centre du ballon.',
      },
    ],
  },
  attaque: {
    id: 'attaque',
    titre: 'Attaque (smash)',
    filet: true,
    images: [
      {
        pose: { ...ATTENTE, bassin: [88, 136], cou: [100, 88], coudeA: [78, 106], mainA: [62, 120], coudeB: [74, 108], mainB: [58, 122], genouA: [114, 166], piedA: [112, 203], genouB: [78, 170], piedB: [80, 203], ballon: [150, 10] },
        legende: 'Élan : un dernier grand pas, bras lancés loin derrière.',
      },
      {
        pose: { bassin: [102, 92], cou: [108, 42], coudeA: [96, 22], mainA: [86, 4], coudeB: [122, 26], mainB: [132, 8], ...SAUT_JAMBES, ballon: [140, -6] },
        legende: 'Saut des deux pieds : le bras qui frappe s’arme, coude haut, l’autre bras vise le ballon.',
      },
      {
        pose: { bassin: [104, 92], cou: [112, 42], coudeA: [124, 20], mainA: [140, 2], coudeB: [118, 64], mainB: [112, 82], ...SAUT_JAMBES, ballon: [146, -8] },
        legende: 'Frappe au plus haut, devant toi ; le poignet fouette le ballon vers le bas.',
      },
    ],
  },
  contre: {
    id: 'contre',
    titre: 'Contre',
    filet: true,
    images: [
      {
        pose: { ...ATTENTE, bassin: [118, 128], cou: [126, 74], coudeA: [146, 76], mainA: [150, 54], coudeB: [142, 78], mainB: [146, 56], genouA: [140, 160], piedA: [132, 203], genouB: [114, 164], piedB: [102, 203] },
        legende: 'Face au filet, mains à hauteur des épaules, genoux fléchis.',
      },
      {
        pose: { bassin: [124, 92], cou: [130, 40], coudeA: [146, 18], mainA: [160, -2], coudeB: [142, 20], mainB: [156, 0], genouA: [132, 126], piedA: [128, 160], genouB: [118, 128], piedB: [112, 162], ballon: [178, -8] },
        legende: 'Saute bras tendus, mains au-dessus du filet, ouvertes et fermes, pouces vers le haut.',
      },
    ],
  },
  defense: {
    id: 'defense',
    titre: 'Défense basse',
    images: [
      {
        pose: { bassin: [94, 146], cou: [116, 102], coudeA: [133, 130], mainA: [147, 145], coudeB: [128, 132], mainB: [142, 148], genouA: [124, 170], piedA: [130, 203], genouB: [80, 174], piedB: [60, 203] },
        legende: 'Plus bas qu’en réception : poids vers l’avant, bras déjà devant toi.',
      },
      {
        pose: { bassin: [96, 152], cou: [120, 110], coudeA: [140, 144], mainA: [156, 160], coudeB: [136, 146], mainB: [152, 162], genouA: [128, 174], piedA: [134, 203], genouB: [82, 178], piedB: [60, 203], ballon: [166, 152] },
        legende: 'Plateau sous le ballon : amortis en reculant un peu les bras pour qu’il remonte.',
      },
    ],
  },
};

/** Position de la tête : dans le prolongement du dos. */
export function tete(p: Pose): Point {
  if (p.tete) return p.tete;
  const dx = p.cou[0] - p.bassin[0];
  const dy = p.cou[1] - p.bassin[1];
  const n = Math.hypot(dx, dy) || 1;
  return [p.cou[0] + (dx / n) * 17, p.cou[1] + (dy / n) * 17];
}

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Pose intermédiaire entre deux images clés (t de 0 à 1). */
export function interpoler(a: Pose, b: Pose, t: number): Pose {
  const u = t * t * (3 - 2 * t); // départ et arrivée en douceur
  const cles = ['bassin', 'cou', 'coudeA', 'mainA', 'coudeB', 'mainB', 'genouA', 'piedA', 'genouB', 'piedB'] as const;
  const out = {} as Pose;
  for (const k of cles) out[k] = lerp(a[k], b[k], u);
  out.tete = lerp(tete(a), tete(b), u);
  const ballon = a.ballon && b.ballon ? lerp(a.ballon, b.ballon, u) : u < 0.5 ? a.ballon : b.ballon;
  if (ballon) out.ballon = ballon;
  return out;
}
