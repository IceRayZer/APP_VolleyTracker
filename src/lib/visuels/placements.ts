/**
 * Galerie des placements : qui se place où, selon le nombre de joueurs (6 contre 6 jusqu'à 2 contre 2)
 * et le moment du jeu (réception, défense, attaque).
 *
 * Repère (le même que terrain.ts) : notre demi-terrain de 9 m sur 9 m vu depuis le fond, filet en
 * haut. x va de 0 (gauche) à 9 (droite), y de 0 (filet) à 9 (ligne de fond). Le camp adverse est
 * au-dessus du filet (y négatif). « Zone 4 » désigne notre côté gauche, « zone 2 » notre côté droit.
 *
 * Les placements en 6 contre 6 reprennent les schémas d'entraînement d'un club (réception de base,
 * réception en W, défense sur attaque en 4, au centre et de l'arrière), redessinés ici ; les autres
 * sont les placements classiques de chaque format.
 */

export const FORMATS = ['6', '5', '4', '3', '2'] as const;
export type Format = (typeof FORMATS)[number];

export const FORMAT_LABELS: Record<Format, string> = {
  '6': '6 contre 6',
  '5': '5 contre 5',
  '4': '4 contre 4',
  '3': '3 contre 3',
  '2': '2 contre 2',
};

export const FORMAT_NOTES: Record<Format, string> = {
  '6': 'Le volley en salle classique. R4 : réceptionneur-attaquant, Po : pointu, C : central, P : passeur, Lib : libéro.',
  '5': 'Pas de format officiel : ces placements sont adaptés du 6 contre 6, avec un joueur de moins.',
  '4': 'Joué chez les jeunes et en loisir, souvent sur un terrain plus petit. Pas de poste fixe : chacun passe partout.',
  '3': 'Pas de poste fixe : celui qui ne réceptionne pas fait la passe.',
  '2': 'Comme au beach : chacun sa moitié en réception, un contreur et un défenseur en défense.',
};

export const MOMENTS = ['reception', 'defense', 'attaque'] as const;
export type Moment = (typeof MOMENTS)[number];

export const MOMENT_LABELS: Record<Moment, string> = {
  reception: 'Réception',
  defense: 'Défense',
  attaque: 'Attaque',
};

export type Poste =
  | 'passeur'
  | 'attaquant'
  | 'central'
  | 'pointu'
  | 'libero'
  | 'receptionneur'
  | 'defenseur'
  | 'contreur';

export const POSTE_LABELS: Record<Poste, string> = {
  passeur: 'Passeur',
  attaquant: 'Réceptionneur-attaquant',
  central: 'Central',
  pointu: 'Pointu',
  libero: 'Libéro',
  receptionneur: 'Réceptionneur',
  defenseur: 'Défenseur',
  contreur: 'Contreur',
};

export type Point = readonly [number, number];

export interface Pion {
  id: string;
  etiquette: string;
  poste: Poste;
  x: number;
  y: number;
  /** Moins sollicité dans cette situation (dessiné en retrait). */
  discret?: boolean;
}

export interface Adversaire {
  etiquette: string;
  /** Pour le texte : « Serveur adverse », « Attaquant adverse »… */
  nom: string;
  x: number;
  y: number;
}

/** Zone dont un joueur est responsable (polygone). */
export interface ZoneJoueur {
  pion: string;
  points: readonly Point[];
}

export interface Variante {
  id: string;
  label: string;
  pions: Pion[];
  adversaire: Adversaire;
  zones?: ZoneJoueur[];
  /** Couloirs de frappe possibles depuis l'adversaire : triangle adversaire → deux points. */
  couloirs?: Array<readonly [Point, Point]>;
  /** Mains du contre au filet, de x à x : leur ombre est dessinée derrière. */
  contre?: readonly [number, number];
  points: string[];
}

export interface Placement {
  id: string;
  format: Format;
  moment: Moment;
  titre: string;
  resume: string;
  /** Demi-terrain (réception) ou les deux camps (défense, attaque). */
  vue: 'demi' | 'complet';
  variantes: Variante[];
}

// --- Outils ---------------------------------------------------------------------------------------

const p = (id: string, etiquette: string, poste: Poste, x: number, y: number, discret = false): Pion => ({
  id,
  etiquette,
  poste,
  x,
  y,
  ...(discret ? { discret } : {}),
});

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const SERVEUR: Adversaire = { etiquette: 'S', nom: 'Serveur adverse', x: 4.5, y: -2.4 };
const attaquant = (x: number, y: number): Adversaire => ({ etiquette: 'A', nom: 'Attaquant adverse', x, y });

/**
 * Le même placement de l'autre côté (gauche ↔ droite). `echanges` permute les rôles de deux joueurs
 * (par exemple le passeur, à droite, prend la place du R4 au contre).
 */
export function miroir(v: Variante, id: string, label: string, echanges: Array<[string, string]> = [], points = v.points): Variante {
  const sym = (x: number) => Math.round((9 - x) * 100) / 100;
  const pions = v.pions.map((j) => ({ ...j, x: sym(j.x) }));
  for (const [a, b] of echanges) {
    const ja = pions.find((j) => j.id === a);
    const jb = pions.find((j) => j.id === b);
    if (!ja || !jb) continue;
    [ja.etiquette, jb.etiquette] = [jb.etiquette, ja.etiquette];
    [ja.poste, jb.poste] = [jb.poste, ja.poste];
  }
  return {
    id,
    label,
    pions,
    adversaire: { ...v.adversaire, x: sym(v.adversaire.x) },
    ...(v.zones ? { zones: v.zones.map((z) => ({ ...z, points: z.points.map(([x, y]) => [sym(x), y] as const) })) } : {}),
    ...(v.couloirs ? { couloirs: v.couloirs.map(([a, b]) => [[sym(a[0]), a[1]], [sym(b[0]), b[1]]] as const) } : {}),
    ...(v.contre ? { contre: [sym(v.contre[1]), sym(v.contre[0])] as const } : {}),
    points,
  };
}

/** Le point où le rayon parti de `a` et passant par `b` atteint la profondeur `y`. */
export function prolonger(a: Point, b: Point, y: number): Point {
  if (b[1] === a[1]) return [b[0], y];
  const t = (y - a[1]) / (b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t, y];
}

/**
 * L'ombre du contre : la zone juste derrière les mains, où la frappe directe ne retombe pas. Plus loin,
 * le ballon frappé par-dessus le contre peut de nouveau tomber : l'ombre s'arrête à `fond` mètres.
 */
export const PROFONDEUR_OMBRE = 4;

export function ombreContre(adversaire: Point, contre: readonly [number, number], fond = PROFONDEUR_OMBRE): Point[] {
  const g: Point = [contre[0], 0];
  const d: Point = [contre[1], 0];
  return [g, d, prolonger(adversaire, d, fond), prolonger(adversaire, g, fond)];
}

function cote(x: number): string {
  if (x < 3.4) return 'à gauche';
  if (x <= 5.6) return 'au centre';
  return 'à droite';
}

function profondeur(y: number): string {
  if (y < 2) return 'au filet';
  if (y < 4.5) return 'vers 3 m';
  if (y < 7) return 'au milieu';
  return 'au fond';
}

/** Où se trouve un joueur, en mots (« à gauche, vers 3 m »), pour le texte qui double le schéma. */
export function ouEst(j: Pick<Pion, 'x' | 'y'>): string {
  return `${cote(j.x)}, ${profondeur(j.y)}`;
}

/** Qui va où, une ligne par joueur, du filet vers le fond puis de gauche à droite. */
export function quiVaOu(v: Variante): string[] {
  return [...v.pions]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((j) => `${j.etiquette} (${POSTE_LABELS[j.poste].toLowerCase()}) : ${ouEst(j)}${j.discret ? ', en retrait' : ''}`);
}

// --- 6 contre 6 -------------------------------------------------------------------------------------

const RECEPTION_BASE: Variante = {
  id: 'base',
  label: 'Base',
  adversaire: SERVEUR,
  pions: [
    p('p', 'P', 'passeur', 4.6, 1.2),
    p('r4a', 'R4', 'attaquant', 0.8, 3.1),
    p('po', 'Po', 'pointu', 8.2, 3.1),
    p('r4b', 'R4', 'attaquant', 3.0, 5.6),
    p('r4c', 'R4', 'attaquant', 5.9, 5.8),
    p('lib', 'Lib', 'libero', 4.5, 8.0),
  ],
  zones: [
    { pion: 'r4a', points: rect(0, 0, 4.3, 3) },
    { pion: 'po', points: rect(5, 0, 9, 3) },
    { pion: 'r4b', points: rect(0, 3, 4.5, 6.8) },
    { pion: 'r4c', points: rect(4.5, 3, 9, 6.8) },
    { pion: 'lib', points: rect(0, 6.8, 9, 9) },
  ],
  points: [
    'Trois lignes : deux joueurs devant pour les services courts, deux au milieu, le libéro seul au fond.',
    'Chacun prend le ballon qui arrive dans sa zone, en annonçant « j’ai ! » tôt et fort.',
    'Ballon entre deux joueurs : celui qui avance vers le ballon le prend, il le voit mieux.',
    'Le passeur ne réceptionne pas : il attend au filet pour faire la deuxième touche.',
  ],
};

const RECEPTION_W: Variante = {
  id: 'w',
  label: 'En W',
  adversaire: SERVEUR,
  pions: [
    p('p', 'P', 'passeur', 4.65, 1.6),
    p('r4a', 'R4', 'attaquant', 0.8, 3.4),
    p('po', 'Po', 'pointu', 8.2, 3.4),
    p('lib', 'Lib', 'libero', 4.75, 4.65),
    p('r4b', 'R4', 'attaquant', 2.3, 7.5),
    p('r4c', 'R4', 'attaquant', 6.5, 7.8),
  ],
  zones: [
    { pion: 'r4a', points: rect(0, 0, 4.25, 2.9) },
    { pion: 'po', points: rect(5.05, 0, 9, 2.9) },
    { pion: 'lib', points: rect(0, 2.9, 9, 5.7) },
    { pion: 'r4b', points: rect(0, 5.7, 4.7, 9) },
    { pion: 'r4c', points: rect(4.7, 5.7, 9, 9) },
  ],
  points: [
    'Cinq réceptionneurs dessinent un W : trois vers 3 m, deux au fond placés dans les trous entre ceux de devant.',
    'Le libéro, au centre, prend le plus de ballons possible : c’est le meilleur réceptionneur.',
    'Un ballon qui passe au-dessus de l’épaule d’un joueur de devant est pour celui du fond.',
    'Le passeur reste au filet, hors de la réception.',
  ],
};

const ATTAQUE_4_LIGNE: Variante = {
  id: 'ligne',
  label: 'Contre ligne',
  adversaire: attaquant(0.5, -2.0),
  contre: [0.15, 2.05],
  pions: [
    p('r4a', 'R4', 'attaquant', 0.6, 0.8),
    p('c', 'C', 'central', 1.6, 0.8),
    p('p', 'P', 'passeur', 6.4, 1.0),
    p('po', 'Po', 'pointu', 8.2, 4.2),
    p('r4b', 'R4', 'attaquant', 6.7, 5.7),
    p('lib', 'Lib', 'libero', 0.4, 5.6, true),
  ],
  couloirs: [
    [
      [5.2, 9.6],
      [9.6, 8.2],
    ],
    [
      [9.6, 1.4],
      [9.6, 3.8],
    ],
  ],
  points: [
    'Le contre (R4 et central) se place face à la ligne : la frappe le long de la ligne de côté est fermée.',
    'L’attaque part donc en diagonale : les défenseurs se placent dans ce couloir, hors de l’ombre du contre.',
    'Le passeur quitte le filet pour défendre la diagonale courte.',
    'Le libéro, derrière le contre, reste prêt pour la feinte et le ballon contré.',
  ],
};

const ATTAQUE_4_DIAG: Variante = {
  id: 'diag',
  label: 'Contre diagonale',
  adversaire: attaquant(0.2, -2.2),
  contre: [1.15, 3.05],
  pions: [
    p('r4a', 'R4', 'attaquant', 1.6, 0.8),
    p('c', 'C', 'central', 2.6, 0.8),
    p('p', 'P', 'passeur', 6.9, 1.0),
    p('po', 'Po', 'pointu', 7.6, 4.75),
    p('lib', 'Lib', 'libero', 0.4, 5.1),
    p('r4b', 'R4', 'attaquant', 1.7, 7.9),
  ],
  couloirs: [
    [
      [-0.3, 9.6],
      [1.3, 9.6],
    ],
    [
      [9.6, 2.0],
      [9.6, 5.0],
    ],
  ],
  points: [
    'Le contre se décale vers l’intérieur pour fermer la diagonale, la frappe la plus fréquente.',
    'La ligne reste ouverte : le libéro la défend le long de la ligne de côté, un R4 en couvre le fond.',
    'Le passeur et le pointu défendent la diagonale courte qui passe à côté du contre.',
  ],
};

// Côté droit : le passeur (devant à droite) contre avec le central, le R4 de devant recule ;
// derrière, le libéro passe en diagonale et le pointu prend la ligne.
const ECHANGES_COTE_DROIT: Array<[string, string]> = [
  ['p', 'r4a'],
  ['po', 'lib'],
];

const ATTAQUE_2_LIGNE = miroir(ATTAQUE_4_LIGNE, 'ligne', 'Contre ligne', ECHANGES_COTE_DROIT, [
  'Le contre (passeur et central) se place face à la ligne : la frappe le long de la ligne de côté est fermée.',
  'L’attaque part donc en diagonale : les défenseurs se placent dans ce couloir, hors de l’ombre du contre.',
  'Le R4 de devant quitte le filet pour défendre la diagonale courte.',
  'Le joueur derrière le contre reste prêt pour la feinte et le ballon contré.',
]);

const ATTAQUE_2_DIAG = miroir(ATTAQUE_4_DIAG, 'diag', 'Contre diagonale', ECHANGES_COTE_DROIT, [
  'Le contre se décale vers l’intérieur pour fermer la diagonale, la frappe la plus fréquente.',
  'La ligne reste ouverte : le pointu la défend le long de la ligne de côté, un R4 en couvre le fond.',
  'Le R4 de devant et le libéro défendent la diagonale courte qui passe à côté du contre.',
]);

const SIX: Placement[] = [
  {
    id: 'r6-base',
    format: '6',
    moment: 'reception',
    titre: 'Réception de base',
    resume: 'Cinq réceptionneurs sur trois lignes, le passeur au filet.',
    vue: 'demi',
    variantes: [RECEPTION_BASE],
  },
  {
    id: 'r6-w',
    format: '6',
    moment: 'reception',
    titre: 'Réception en W',
    resume: 'Trois joueurs vers 3 m, deux au fond dans les trous : un W.',
    vue: 'demi',
    variantes: [RECEPTION_W],
  },
  {
    id: 'd6-attaque-4',
    format: '6',
    moment: 'defense',
    titre: 'Attaque en 4',
    resume: 'L’attaquant adverse frappe face à notre côté gauche : contre ligne ou contre diagonale.',
    vue: 'complet',
    variantes: [ATTAQUE_4_LIGNE, ATTAQUE_4_DIAG],
  },
  {
    id: 'd6-attaque-2',
    format: '6',
    moment: 'defense',
    titre: 'Attaque en 2',
    resume: 'La même chose face à notre côté droit : le passeur contre avec le central.',
    vue: 'complet',
    variantes: [ATTAQUE_2_LIGNE, ATTAQUE_2_DIAG],
  },
  {
    id: 'd6-central',
    format: '6',
    moment: 'defense',
    titre: 'Attaque du central au filet',
    resume: 'Attaque rapide au centre : un seul contreur, les autres défendent les deux côtés.',
    vue: 'complet',
    variantes: [
      {
        id: 'central',
        label: 'Contre au centre',
        adversaire: attaquant(4.5, -1.2),
        contre: [4.0, 5.2],
        pions: [
          p('c', 'C', 'central', 4.6, 0.8),
          p('r4a', 'R4', 'attaquant', 1.4, 2.8),
          p('p', 'P', 'passeur', 7.9, 3.0),
          p('lib', 'Lib', 'libero', 2.2, 5.5),
          p('po', 'Po', 'pointu', 7.5, 5.5),
          p('r4b', 'R4', 'attaquant', 4.7, 7.3),
        ],
        couloirs: [
          [
            [-0.3, 6.4],
            [2.4, 9.6],
          ],
          [
            [6.6, 9.6],
            [9.3, 6.4],
          ],
        ],
        points: [
          'Le ballon arrive vite : seul le central a le temps de sauter au contre, face à l’attaquant.',
          'Le R4 et le passeur de devant reculent vers 3 m pour défendre de chaque côté du contre.',
          'Le libéro et le pointu défendent les deux diagonales ; le R4 du fond couvre le fond derrière le contre.',
        ],
      },
    ],
  },
  {
    id: 'd6-arriere',
    format: '6',
    moment: 'defense',
    titre: 'Attaque de l’arrière (R6) au 3 m',
    resume: 'L’attaquant saute derrière sa ligne des 3 m : un contreur, tout le monde recule.',
    vue: 'complet',
    variantes: [
      {
        id: 'arriere',
        label: 'Contre au centre',
        adversaire: attaquant(4.7, -3.8),
        contre: [4.4, 5.5],
        pions: [
          p('c', 'C', 'central', 4.95, 0.8),
          p('r4a', 'R4', 'attaquant', 2.1, 3.8),
          p('p', 'P', 'passeur', 7.8, 3.1),
          p('lib', 'Lib', 'libero', 2.2, 6.7),
          p('po', 'Po', 'pointu', 7.5, 6.6),
          p('r4b', 'R4', 'attaquant', 5.0, 8.4, true),
        ],
        couloirs: [
          [
            [0.4, 9.6],
            [3.2, 9.6],
          ],
          [
            [6.6, 9.6],
            [9.0, 9.6],
          ],
        ],
        points: [
          'L’attaque part de loin, derrière la ligne des 3 m : le ballon va plus loin et un peu moins vite.',
          'Un contreur au centre suffit ; les autres reculent et s’étalent pour défendre en profondeur.',
          'Le libéro et le pointu défendent les deux couloirs vers les coins du fond.',
        ],
      },
    ],
  },
  {
    id: 'd6-balle-facile',
    format: '6',
    moment: 'defense',
    titre: 'Balle facile',
    resume: 'L’adversaire renvoie sans attaquer : on se replace comme en réception.',
    vue: 'complet',
    variantes: [
      {
        id: 'facile',
        label: 'Balle facile',
        adversaire: { etiquette: 'A', nom: 'Adversaire qui renvoie', x: 4.5, y: -4.4 },
        pions: [
          p('p', 'P', 'passeur', 5.6, 0.9),
          p('r4a', 'R4', 'attaquant', 1.2, 3.3),
          p('c', 'C', 'central', 4.5, 3.4),
          p('po', 'Po', 'pointu', 7.8, 3.3),
          p('lib', 'Lib', 'libero', 3.0, 6.6),
          p('r4b', 'R4', 'attaquant', 6.1, 6.6),
        ],
        points: [
          'L’adversaire renvoie un ballon facile, sans attaque : on l’annonce, « balle facile ! ».',
          'Les joueurs de devant quittent le filet et reculent vers 3 m pour préparer leur élan d’attaque.',
          'Le passeur file au filet, un peu à droite du centre ; les autres reçoivent comme en réception.',
        ],
      },
    ],
  },
  {
    id: 'a6-couverture',
    format: '6',
    moment: 'attaque',
    titre: 'Couverture de l’attaque en 4',
    resume: 'Quand notre R4 attaque, tout le monde se rapproche pour rattraper le ballon contré.',
    vue: 'complet',
    variantes: [
      {
        id: 'couverture',
        label: 'Couverture',
        adversaire: { etiquette: 'Ct', nom: 'Contre adverse', x: 1.2, y: -0.6 },
        couloirs: [
          [
            [-0.3, 3.8],
            [3.8, 3.8],
          ],
        ],
        pions: [
          p('r4a', 'R4', 'attaquant', 1.2, 0.9),
          p('c', 'C', 'central', 2.6, 2.0),
          p('p', 'P', 'passeur', 4.4, 1.8),
          p('lib', 'Lib', 'libero', 0.9, 3.2),
          p('r4b', 'R4', 'attaquant', 2.4, 5.2),
          p('po', 'Po', 'pointu', 5.8, 5.0),
        ],
        points: [
          'Le ballon contré retombe souvent tout près de l’attaquant : on se rapproche de lui.',
          'Trois joueurs en demi-cercle à 2 ou 3 m de l’attaquant, deux plus loin pour les ballons qui rebondissent loin.',
          'On reste bas, les bras prêts, les yeux sur les mains du contre adverse.',
        ],
      },
    ],
  },
];

// --- 5, 4, 3 et 2 contre 2 --------------------------------------------------------------------------

const MOITIES: ZoneJoueur[] = [
  { pion: 'g', points: rect(0, 0, 4.5, 9) },
  { pion: 'd', points: rect(4.5, 0, 9, 9) },
];

const AUTRES: Placement[] = [
  {
    id: 'r5-reception',
    format: '5',
    moment: 'reception',
    titre: 'Réception à 4',
    resume: 'Le passeur au filet, quatre réceptionneurs en quinconce.',
    vue: 'demi',
    variantes: [
      {
        id: 'quatre',
        label: 'À 4',
        adversaire: SERVEUR,
        pions: [
          p('p', 'P', 'passeur', 5.4, 1.2),
          p('ag', 'R', 'receptionneur', 1.4, 3.9),
          p('ad', 'R', 'receptionneur', 7.6, 3.9),
          p('fg', 'R', 'receptionneur', 3.0, 7.2),
          p('fd', 'R', 'receptionneur', 6.0, 7.2),
        ],
        zones: [
          { pion: 'ag', points: rect(0, 0, 4.5, 5.4) },
          { pion: 'ad', points: rect(4.5, 0, 9, 5.4) },
          { pion: 'fg', points: rect(0, 5.4, 4.5, 9) },
          { pion: 'fd', points: rect(4.5, 5.4, 9, 9) },
        ],
        points: [
          'Le passeur reste au filet ; les quatre autres se partagent le terrain en quatre.',
          'Ceux de devant prennent les ballons courts, ceux du fond les longs.',
          'En quinconce : chaque joueur du fond voit le ballon entre deux joueurs de devant.',
        ],
      },
    ],
  },
  {
    id: 'd5-defense',
    format: '5',
    moment: 'defense',
    titre: 'Un contre, quatre défenseurs',
    resume: 'Un contreur face à l’attaquant, quatre défenseurs dans les couloirs ouverts.',
    vue: 'complet',
    variantes: [
      {
        id: 'un-contre',
        label: 'Attaque à gauche',
        adversaire: attaquant(0.8, -1.8),
        contre: [0.6, 1.8],
        pions: [
          p('ct', 'C', 'contreur', 1.2, 0.8),
          p('p', 'P', 'passeur', 5.6, 2.4),
          p('l', 'D', 'defenseur', 0.5, 5.8),
          p('f', 'D', 'defenseur', 4.6, 8.0),
          p('dg', 'D', 'defenseur', 7.6, 5.0),
        ],
        couloirs: [
          [
            [-0.3, 9.6],
            [1.4, 9.6],
          ],
          [
            [6.0, 9.6],
            [9.6, 6.5],
          ],
        ],
        points: [
          'Un seul joueur contre, face à l’attaquant.',
          'Les quatre autres se placent dans les couloirs que le contre laisse ouverts : ligne, diagonale, diagonale courte et fond.',
          'Le joueur le plus près du filet surveille la feinte par-dessus le contre.',
        ],
      },
    ],
  },
  {
    id: 'r4-reception',
    format: '4',
    moment: 'reception',
    titre: 'Réception à 3',
    resume: 'Le passeur au filet, trois réceptionneurs en arc de cercle.',
    vue: 'demi',
    variantes: [
      {
        id: 'trois',
        label: 'À 3',
        adversaire: SERVEUR,
        pions: [
          p('p', 'P', 'passeur', 5.6, 1.0),
          p('g', 'R', 'receptionneur', 1.6, 4.6),
          p('m', 'R', 'receptionneur', 4.5, 6.6),
          p('d', 'R', 'receptionneur', 7.4, 4.6),
        ],
        zones: [
          { pion: 'g', points: rect(0, 0, 3, 9) },
          { pion: 'm', points: rect(3, 0, 6, 9) },
          { pion: 'd', points: rect(6, 0, 9, 9) },
        ],
        points: [
          'Trois réceptionneurs en arc de cercle, celui du milieu un peu plus en arrière.',
          'Chacun son tiers du terrain ; un ballon entre deux est pour celui du milieu.',
          'Le passeur attend au filet, un peu à droite du centre.',
        ],
      },
    ],
  },
  {
    id: 'd4-defense',
    format: '4',
    moment: 'defense',
    titre: 'Un contre, trois défenseurs',
    resume: 'Un contreur ferme la ligne, trois défenseurs prennent la diagonale, le fond et la feinte.',
    vue: 'complet',
    variantes: [
      {
        id: 'un-contre',
        label: 'Attaque à gauche',
        adversaire: attaquant(0.8, -1.8),
        contre: [0.6, 1.8],
        pions: [
          p('ct', 'C', 'contreur', 1.2, 0.8),
          p('p', 'P', 'passeur', 6.0, 3.2),
          p('l', 'D', 'defenseur', 0.6, 6.0),
          p('f', 'D', 'defenseur', 4.2, 7.8),
        ],
        couloirs: [
          [
            [-0.3, 9.6],
            [1.4, 9.6],
          ],
          [
            [5.0, 9.6],
            [9.6, 5.0],
          ],
        ],
        points: [
          'Le joueur de devant le plus proche de l’attaquant contre.',
          'Les trois autres se répartissent la diagonale courte, la ligne et le fond, hors de l’ombre du contre.',
          'Celui qui ne défend pas le ballon attaqué devient passeur.',
        ],
      },
    ],
  },
  {
    id: 'r3-reception',
    format: '3',
    moment: 'reception',
    titre: 'Réception à 2',
    resume: 'Deux réceptionneurs, chacun sa moitié ; le troisième attend au filet.',
    vue: 'demi',
    variantes: [
      {
        id: 'deux',
        label: 'À 2',
        adversaire: SERVEUR,
        pions: [p('p', 'P', 'passeur', 5.4, 1.0), p('g', 'R', 'receptionneur', 2.3, 5.6), p('d', 'R', 'receptionneur', 6.7, 5.6)],
        zones: MOITIES,
        points: [
          'Deux réceptionneurs se partagent le terrain en deux moitiés, un peu en arrière du milieu.',
          'Ballon au milieu : mettez-vous d’accord avant le service sur qui le prend, et annoncez « j’ai ! ».',
          'Le troisième joueur attend au filet pour faire la passe.',
        ],
      },
    ],
  },
  {
    id: 'd3-defense',
    format: '3',
    moment: 'defense',
    titre: 'Défense à 3',
    resume: 'Avec un contreur et deux défenseurs, ou sans contre en triangle.',
    vue: 'complet',
    variantes: [
      {
        id: 'avec-contre',
        label: 'Avec contre',
        adversaire: attaquant(0.8, -1.8),
        contre: [0.6, 1.8],
        pions: [p('ct', 'C', 'contreur', 1.2, 0.8), p('dg', 'D', 'defenseur', 6.0, 5.2), p('f', 'D', 'defenseur', 3.6, 7.6)],
        couloirs: [
          [
            [4.0, 9.6],
            [9.6, 5.5],
          ],
        ],
        points: [
          'Le contreur ferme la ligne.',
          'Les deux défenseurs prennent la diagonale et le fond, hors de l’ombre du contre.',
          'Une feinte juste derrière le contre : le défenseur le plus proche plonge vers l’avant.',
        ],
      },
      {
        id: 'sans-contre',
        label: 'Sans contre',
        adversaire: attaquant(0.8, -1.8),
        pions: [p('l', 'D', 'defenseur', 1.2, 4.8), p('f', 'D', 'defenseur', 4.6, 7.0), p('dg', 'D', 'defenseur', 7.6, 4.8)],
        couloirs: [
          [
            [-0.3, 9.6],
            [1.6, 9.6],
          ],
          [
            [5.0, 9.6],
            [9.6, 5.0],
          ],
        ],
        points: [
          'Sans contre, les trois joueurs défendent en triangle : ligne, diagonale et fond.',
          'Tout le monde recule un peu : le ballon arrive plus fort sans contre pour le freiner.',
        ],
      },
    ],
  },
  {
    id: 'r2-reception',
    format: '2',
    moment: 'reception',
    titre: 'Réception à 2',
    resume: 'Côte à côte, chacun sa moitié de terrain.',
    vue: 'demi',
    variantes: [
      {
        id: 'deux',
        label: 'À 2',
        adversaire: SERVEUR,
        pions: [p('g', 'R', 'receptionneur', 2.4, 5.4), p('d', 'R', 'receptionneur', 6.6, 5.4)],
        zones: MOITIES,
        points: [
          'Chacun sa moitié, côte à côte, vers le milieu de la profondeur.',
          'Celui qui ne réceptionne pas devient passeur : il file vers le filet dès que son partenaire touche le ballon.',
          'Ballon au milieu : décidez avant le service qui le prend.',
        ],
      },
    ],
  },
  {
    id: 'd2-defense',
    format: '2',
    moment: 'defense',
    titre: 'Un contreur, un défenseur',
    resume: 'Le contreur ferme un couloir, le défenseur prend l’autre.',
    vue: 'complet',
    variantes: [
      {
        id: 'ligne',
        label: 'Contre ligne',
        adversaire: attaquant(1.0, -1.6),
        contre: [0.4, 1.6],
        pions: [p('ct', 'C', 'contreur', 1.0, 0.7), p('d', 'D', 'defenseur', 5.6, 6.0)],
        couloirs: [
          [
            [3.6, 9.6],
            [9.6, 5.0],
          ],
        ],
        points: [
          'Le contreur ferme la ligne, le défenseur se place en diagonale.',
          'Avant l’attaque adverse, le contreur montre dans son dos ce qu’il ferme : un doigt pour la ligne, deux pour la diagonale.',
        ],
      },
      {
        id: 'diag',
        label: 'Contre diagonale',
        adversaire: attaquant(1.0, -1.6),
        contre: [1.4, 2.6],
        pions: [p('ct', 'C', 'contreur', 2.0, 0.7), p('d', 'D', 'defenseur', 0.8, 6.4)],
        couloirs: [
          [
            [-0.3, 9.6],
            [2.0, 9.6],
          ],
        ],
        points: [
          'Le contreur ferme la diagonale, le défenseur défend la ligne.',
          'Avant l’attaque adverse, le contreur montre dans son dos ce qu’il ferme : un doigt pour la ligne, deux pour la diagonale.',
        ],
      },
      {
        id: 'sans-contre',
        label: 'Sans contre',
        adversaire: attaquant(1.0, -1.6),
        pions: [p('l', 'D', 'defenseur', 2.0, 5.2), p('dg', 'D', 'defenseur', 6.2, 5.8)],
        couloirs: [
          [
            [-0.3, 9.6],
            [2.0, 9.6],
          ],
          [
            [4.6, 9.6],
            [9.6, 5.4],
          ],
        ],
        points: [
          'Sans contre, les deux joueurs reculent et se partagent la ligne et la diagonale.',
          'Celui qui ne défend pas le ballon attaqué devient passeur.',
        ],
      },
    ],
  },
];

export const PLACEMENTS: Placement[] = [...SIX, ...AUTRES];

export function placement(id: string): Placement | undefined {
  return PLACEMENTS.find((pl) => pl.id === id);
}

export function placementsDu(format: Format): Placement[] {
  return PLACEMENTS.filter((pl) => pl.format === format);
}

export function estFormat(x: string | undefined): x is Format {
  return (FORMATS as readonly string[]).includes(x ?? '');
}
