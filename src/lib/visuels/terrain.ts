/**
 * Modèle du terrain interactif : 6 zones, rotations, positions avant et après le service.
 *
 * Repère : un demi-terrain de 9 m sur 9 m vu depuis le fond, filet en haut.
 * x va de 0 (gauche) à 9 (droite), y de 0 (filet) à 9 (ligne de fond). Le serveur est derrière (y > 9).
 *
 * Zones : 4, 3, 2 devant (de gauche à droite), 5, 6, 1 derrière.
 * Au moment du service, chaque équipe doit respecter la règle de position (« chevauchement ») :
 * - chaque joueur de devant est plus près du filet que celui de derrière dans sa colonne
 *   (4 devant 5, 3 devant 6, 2 devant 1) ;
 * - dans chaque ligne, l'ordre gauche-droite est respecté (4 à gauche de 3, à gauche de 2 ;
 *   5 à gauche de 6, à gauche de 1).
 * Le serveur n'est pas concerné. Toutes les positions « au service » proposées ici sont vérifiées.
 */

export const ZONES = [1, 2, 3, 4, 5, 6] as const;
export type Zone = (typeof ZONES)[number];

export const SYSTEMES = ['loisir', '4-2', '5-1'] as const;
export type Systeme = (typeof SYSTEMES)[number];

export const SYSTEME_LABELS: Record<Systeme, string> = {
  loisir: 'Loisir (passeur en 3)',
  '4-2': '4-2 (deux passeurs)',
  '5-1': '5-1 (un passeur)',
};

export const SYSTEME_RESUMES: Record<Systeme, string> = {
  loisir: 'Pas de poste fixe : le joueur qui passe en zone 3 fait la passe. Réception à 5 en W.',
  '4-2': 'Deux passeurs opposés : celui de devant fait la passe. Réception à 5 en W.',
  '5-1': 'Un seul passeur, qui vient faire la passe même depuis l’arrière. Réception à 3 avec le libéro.',
};

/** Qui sert : nous (« on sert ») ou l'équipe d'en face (« ils servent », donc on réceptionne). */
export type Contexte = 'ils-servent' | 'on-sert';
/** Au moment du service, ou une fois le ballon en jeu. */
export type Phase = 'avant' | 'apres';

export const CONTEXTE_LABELS: Record<Contexte, string> = { 'ils-servent': 'Ils servent', 'on-sert': 'On sert' };
export const PHASE_LABELS: Record<Contexte, Record<Phase, string>> = {
  'ils-servent': { avant: 'Réception', apres: 'Attaque' },
  'on-sert': { avant: 'Service', apres: 'Défense' },
};

export type Role = 'passeur' | 'attaquant' | 'central' | 'pointu' | 'libero' | 'joueur';

export const ROLE_COURT: Record<Role, string> = {
  passeur: 'P',
  attaquant: 'R4',
  central: 'C',
  pointu: 'Pt',
  libero: 'L',
  joueur: '',
};

export const ROLE_LABELS: Record<Role, string> = {
  passeur: 'Passeur',
  attaquant: 'Réceptionneur-attaquant',
  central: 'Central',
  pointu: 'Pointu',
  libero: 'Libéro',
  joueur: 'Joueur',
};

export interface Joueur {
  /** Identifiant stable d'une rotation à l'autre (pour l'animation). */
  id: string;
  /** Étiquette dans le rond : P, R4, C, Pt, L, ou un numéro en loisir. */
  etiquette: string;
  role: Role;
  /** Zone officielle de rotation (celle de la règle de position). */
  zone: Zone;
  x: number;
  y: number;
  /** Joueur qui fait la passe dans cette rotation. */
  passe: boolean;
  /** Joueur au service. */
  sert: boolean;
}

/** Centre des zones, utile pour les positions de base. */
export const CENTRE_ZONE: Record<Zone, { x: number; y: number }> = {
  4: { x: 1.5, y: 1.6 },
  3: { x: 4.5, y: 1.6 },
  2: { x: 7.5, y: 1.6 },
  5: { x: 1.5, y: 6.5 },
  6: { x: 4.5, y: 7.2 },
  1: { x: 7.5, y: 6.5 },
};

export const DEVANT: readonly Zone[] = [4, 3, 2];
export const estDevant = (z: Zone) => z === 2 || z === 3 || z === 4;

/** Paires de la règle de position : [devant, derrière] et [gauche, droite]. */
const COLONNES: Array<[Zone, Zone]> = [
  [4, 5],
  [3, 6],
  [2, 1],
];
const LIGNES: Array<[Zone, Zone]> = [
  [4, 3],
  [3, 2],
  [5, 6],
  [6, 1],
];

/** Écart minimal gardé entre deux joueurs liés par la règle (en mètres). */
const MARGE = 0.6;

/** Les fautes de position d'un alignement au moment du service (liste vide : tout est en règle). */
export function fautesDePosition(joueurs: Pick<Joueur, 'zone' | 'x' | 'y' | 'sert'>[]): string[] {
  const parZone = new Map(joueurs.map((j) => [j.zone, j]));
  const fautes: string[] = [];
  for (const [devant, derriere] of COLONNES) {
    const a = parZone.get(devant);
    const b = parZone.get(derriere);
    if (!a || !b || a.sert || b.sert) continue;
    if (!(a.y < b.y)) fautes.push(`Le joueur en ${devant} doit être plus près du filet que celui en ${derriere}.`);
  }
  for (const [gauche, droite] of LIGNES) {
    const a = parZone.get(gauche);
    const b = parZone.get(droite);
    if (!a || !b || a.sert || b.sert) continue;
    if (!(a.x < b.x)) fautes.push(`Le joueur en ${gauche} doit être à gauche de celui en ${droite}.`);
  }
  return fautes;
}

/**
 * Rend un alignement réglementaire en bougeant le moins possible les joueurs : chaque contrainte
 * non tenue rapproche les deux joueurs concernés de part et d'autre de leur milieu.
 */
export function rendreReglementaire<T extends Pick<Joueur, 'zone' | 'x' | 'y' | 'sert'>>(joueurs: T[]): T[] {
  const out = joueurs.map((j) => ({ ...j }));
  const parZone = new Map(out.map((j) => [j.zone, j]));
  for (let tour = 0; tour < 200; tour += 1) {
    let bouge = false;
    for (const [devant, derriere] of COLONNES) {
      const a = parZone.get(devant);
      const b = parZone.get(derriere);
      if (!a || !b || a.sert || b.sert || a.y + MARGE <= b.y) continue;
      const milieu = (a.y + b.y) / 2;
      a.y = milieu - MARGE / 2 - 0.01;
      b.y = milieu + MARGE / 2 + 0.01;
      bouge = true;
    }
    for (const [gauche, droite] of LIGNES) {
      const a = parZone.get(gauche);
      const b = parZone.get(droite);
      if (!a || !b || a.sert || b.sert || a.x + MARGE <= b.x) continue;
      const milieu = (a.x + b.x) / 2;
      a.x = milieu - MARGE / 2 - 0.01;
      b.x = milieu + MARGE / 2 + 0.01;
      bouge = true;
    }
    for (const j of out) {
      if (j.sert) continue;
      j.x = Math.min(8.7, Math.max(0.3, j.x));
      j.y = Math.min(8.7, Math.max(0.3, j.y));
    }
    if (!bouge) break;
  }
  return out;
}

// --- Équipes ----------------------------------------------------------------------------------

interface Membre {
  id: string;
  etiquette: string;
  role: Role;
}

/** Les 6 joueurs dans l'ordre des zones 1 à 6 de la rotation de départ. */
const EQUIPES: Record<Systeme, Membre[]> = {
  loisir: ['1', '2', '3', '4', '5', '6'].map((n) => ({ id: `j${n}`, etiquette: n, role: 'joueur' as const })),
  '4-2': [
    { id: 'p1', etiquette: 'P', role: 'passeur' },
    { id: 'a1', etiquette: 'R4', role: 'attaquant' },
    { id: 'c1', etiquette: 'C', role: 'central' },
    { id: 'p2', etiquette: 'P', role: 'passeur' },
    { id: 'a2', etiquette: 'R4', role: 'attaquant' },
    { id: 'c2', etiquette: 'C', role: 'central' },
  ],
  '5-1': [
    { id: 'p', etiquette: 'P', role: 'passeur' },
    { id: 'a1', etiquette: 'R4', role: 'attaquant' },
    { id: 'c1', etiquette: 'C', role: 'central' },
    { id: 'pt', etiquette: 'Pt', role: 'pointu' },
    { id: 'a2', etiquette: 'R4', role: 'attaquant' },
    { id: 'c2', etiquette: 'C', role: 'central' },
  ],
};

/** Zone d'un joueur parti de `zoneDepart` après `rotation` rotations (sens des aiguilles d'une montre). */
export function zoneApres(zoneDepart: Zone, rotation: number): Zone {
  return ((((zoneDepart - 1 - rotation) % 6) + 6) % 6 + 1) as Zone;
}

/** Nom d'une rotation : la zone du passeur (ou du joueur 1 en loisir). */
export function nomRotation(systeme: Systeme, rotation: number): string {
  const zone = zoneApres(1, rotation);
  return systeme === 'loisir' ? `Joueur 1 en zone ${zone}` : `Passeur en ${zone}`;
}

interface Base {
  membre: Membre;
  zone: Zone;
}

function equipe(systeme: Systeme, rotation: number): Base[] {
  return EQUIPES[systeme].map((membre, i) => ({ membre, zone: zoneApres((i + 1) as Zone, rotation) }));
}

/** Celui qui fait la passe : le joueur en 3 (loisir), le passeur de devant (4-2), le passeur (5-1). */
function passeur(systeme: Systeme, joueurs: Base[]): string | undefined {
  if (systeme === 'loisir') return joueurs.find((j) => j.zone === 3)?.membre.id;
  if (systeme === '4-2') return joueurs.find((j) => j.membre.role === 'passeur' && estDevant(j.zone))?.membre.id;
  return joueurs.find((j) => j.membre.role === 'passeur')?.membre.id;
}

const XZ: Record<Zone, number> = { 4: 1.5, 5: 1.5, 3: 4.5, 6: 4.5, 2: 7.5, 1: 7.5 };

/** Position visée par chaque joueur (avant mise en règle). */
function cible(systeme: Systeme, contexte: Contexte, phase: Phase, j: Base, passeId: string | undefined, tous: Base[]): { x: number; y: number } {
  const { membre, zone } = j;
  const devant = estDevant(zone);
  const passe = membre.id === passeId;
  const role = membre.role;

  if (contexte === 'on-sert' && phase === 'avant') {
    if (zone === 1) return { x: 7.6, y: 9.8 };
    const c = CENTRE_ZONE[zone];
    return devant ? { x: c.x, y: 2.4 } : c;
  }

  if (contexte === 'ils-servent' && phase === 'avant') {
    if (systeme === '5-1') {
      // Réception à 3 : les deux réceptionneurs-attaquants et le libéro (à la place du central de derrière).
      if (role === 'attaquant' || (role === 'central' && !devant)) {
        const receveurs = tous
          .filter((t) => t.membre.role === 'attaquant' || (t.membre.role === 'central' && !estDevant(t.zone)))
          .sort((a, b) => XZ[a.zone] - XZ[b.zone] || (estDevant(a.zone) ? -1 : 1));
        const rang = receveurs.findIndex((t) => t.membre.id === membre.id);
        return { x: [1.7, 4.5, 7.3][rang] ?? 4.5, y: 6.1 };
      }
      if (passe) return devant ? { x: 6.6, y: 0.8 } : { x: XZ[zone], y: 1.4 };
      if (devant) return { x: XZ[zone], y: 0.9 };
      return { x: XZ[zone], y: 8.4 };
    }
    // Loisir et 4-2 : le passeur au filet, les 5 autres en W.
    if (passe) return { x: zone === 3 ? 5.2 : XZ[zone], y: 0.8 };
    if (devant) return { x: { 4: 1.3, 3: 4.5, 2: 7.7 }[zone as 2 | 3 | 4], y: 3.5 };
    const troisAuFilet = tous.find((t) => t.zone === 3)?.membre.id === passeId;
    if (zone === 6) return { x: 4.5, y: troisAuFilet ? 4.3 : 7.4 };
    return { x: zone === 5 ? 2.6 : 6.4, y: 6.6 };
  }

  if (contexte === 'ils-servent' && phase === 'apres') {
    // Après une bonne réception : le passeur à son poste, les attaquants prêts à prendre leur élan.
    if (passe) return { x: 5.8, y: 0.6 };
    if (devant) {
      if (role === 'central') return { x: 4.2, y: 2.4 };
      const gauche = systeme === 'loisir' ? zone === 4 : role === 'attaquant';
      if (gauche) return { x: 0.8, y: 3.4 };
      if (role === 'pointu' || role === 'passeur' || zone === 2) return { x: 8.2, y: 3.4 };
      return { x: XZ[zone], y: 3.2 };
    }
    // Derrière : en couverture de l'attaque.
    return { 5: { x: 2.0, y: 5.4 }, 6: { x: 4.5, y: 6.6 }, 1: { x: 7.0, y: 5.4 } }[zone as 1 | 5 | 6];
  }

  // On sert, ballon en jeu : on défend. Chacun rejoint son poste de spécialité.
  if (systeme === 'loisir') {
    if (devant) return { x: { 4: 1.3, 3: 4.5, 2: 7.7 }[zone as 2 | 3 | 4], y: 0.9 };
    return { 5: { x: 1.4, y: 6.8 }, 6: { x: 4.5, y: 8.2 }, 1: { x: 7.6, y: 6.8 } }[zone as 1 | 5 | 6];
  }
  if (devant) {
    if (role === 'attaquant') return { x: 1.3, y: 0.9 };
    if (role === 'central') return { x: 4.5, y: 0.8 };
    return { x: 7.7, y: 0.9 };
  }
  if (role === 'central') return { x: 1.4, y: 6.8 };
  if (role === 'attaquant') return { x: 4.5, y: 8.2 };
  return { x: 7.6, y: 6.8 };
}

/** Le central de derrière est remplacé par le libéro (5-1). */
function avecLibero(systeme: Systeme, j: Base): Membre {
  if (systeme === '5-1' && j.membre.role === 'central' && !estDevant(j.zone)) {
    return { id: j.membre.id, etiquette: 'L', role: 'libero' };
  }
  return j.membre;
}

/** Les 6 joueurs d'un système, pour une rotation, un contexte et une phase. */
export function positions(systeme: Systeme, rotation: number, contexte: Contexte, phase: Phase): Joueur[] {
  const base = equipe(systeme, ((rotation % 6) + 6) % 6);
  const passeId = passeur(systeme, base);
  let joueurs: Joueur[] = base.map((j) => {
    const membre = avecLibero(systeme, j);
    const p = cible(systeme, contexte, phase, j, passeId, base);
    return {
      id: membre.id,
      etiquette: membre.etiquette,
      role: membre.role,
      zone: j.zone,
      x: p.x,
      y: p.y,
      passe: j.membre.id === passeId,
      sert: contexte === 'on-sert' && phase === 'avant' && j.zone === 1,
    };
  });
  if (phase === 'avant') joueurs = rendreReglementaire(joueurs);
  return joueurs;
}

/** Ce qu'il faut retenir de l'image affichée, en une ou deux phrases. */
export function explication(systeme: Systeme, contexte: Contexte, phase: Phase): string {
  if (contexte === 'ils-servent' && phase === 'avant') {
    return systeme === '5-1'
      ? 'Trois réceptionneurs (les deux R4 et le libéro) se partagent le terrain. Le passeur se cache près du filet, sans dépasser le joueur de sa colonne.'
      : 'Le passeur attend au filet ; les cinq autres forment un W pour couvrir tout le terrain. Personne ne dépasse le joueur de sa colonne ni son voisin.';
  }
  if (contexte === 'ils-servent') {
    return 'Le ballon est en jeu : le passeur file entre les zones 2 et 3, les attaquants reculent pour prendre leur élan, ceux de derrière couvrent l’attaque.';
  }
  if (phase === 'avant') {
    return 'Le joueur en zone 1 sert derrière la ligne de fond. Les autres restent dans l’ordre de rotation jusqu’à la frappe du service.';
  }
  return systeme === 'loisir'
    ? 'Après le service, chacun défend sa zone : trois au filet pour contrer, trois derrière pour défendre.'
    : 'Après la frappe du service, chacun rejoint son poste : R4 à gauche, central au milieu, passeur ou pointu à droite ; derrière, le libéro en 5.';
}
