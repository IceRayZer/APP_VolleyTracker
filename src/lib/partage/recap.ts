import { SUJET_LABELS } from '../data/vocab';
import type { Recap } from '../synthese/calcul';

/**
 * « Partager mon récap » : une image ponctuelle de ta semaine ou de ton mois, à envoyer à un ami ou
 * à ton coach. Seulement des chiffres et des sujets : jamais le texte de tes notes. Tu la vois avant
 * de l'envoyer, et rien n'est mis en ligne.
 */

export type PeriodeRecap = 'semaine' | 'mois';

export interface ContenuRecap {
  titre: string;
  periode: string;
  tuiles: Array<{ nom: string; valeur: string; detail?: string }>;
  marche: string[];
  coince: string[];
  priorite: string | null;
  vide: boolean;
  nomFichier: string;
}

const jourMois = (d: string, annee = false) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', ...(annee ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

/** « du 14 au 20 décembre 2026 », « du 28 décembre 2026 au 3 janvier 2027 », « décembre 2026 ». */
export function periodeEnClair(du: string, au: string, periode: PeriodeRecap): string {
  if (periode === 'mois') {
    return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${du}T12:00:00Z`));
  }
  const memeMois = du.slice(0, 7) === au.slice(0, 7);
  const memeAnnee = du.slice(0, 4) === au.slice(0, 4);
  if (memeMois) return `du ${Number(du.slice(8))} au ${jourMois(au, true)}`;
  return `du ${jourMois(du, !memeAnnee)} au ${jourMois(au, true)}`;
}

export function contenuRecap(r: Recap, periode: PeriodeRecap): ContenuRecap {
  const libelle = (s: keyof typeof SUJET_LABELS) => SUJET_LABELS[s];
  return {
    titre: periode === 'semaine' ? 'Ma semaine de volley' : 'Mon mois de volley',
    periode: periodeEnClair(r.du, r.au, periode),
    tuiles: [
      { nom: 'Jours de volley', valeur: String(r.seances) },
      { nom: r.notes > 1 ? 'Notes' : 'Note', valeur: String(r.notes) },
      {
        nom: r.matchs.joues > 1 ? 'Matchs' : 'Match',
        valeur: String(r.matchs.joues),
        ...(r.matchs.joues ? { detail: `${r.matchs.victoires} gagné${r.matchs.victoires > 1 ? 's' : ''}` } : {}),
      },
    ],
    marche: r.reussites.slice(0, 3).map((x) => libelle(x.sujet)),
    coince: r.difficultes.slice(0, 3).map((x) => libelle(x.sujet)),
    priorite: r.prioriteSuivante ? libelle(r.prioriteSuivante) : null,
    vide: r.notes === 0 && r.seances === 0,
    nomFichier: `volleytracker-${periode}-${r.du}.png`,
  };
}

// --- Dessin ---------------------------------------------------------------------------------------

export const LARGEUR = 1080;
export const HAUTEUR = 1350;

const C = {
  fond: '#0e1726',
  surface: '#16223a',
  ligne: '#2a3b5c',
  texte: '#f3f5f9',
  doux: '#a9b4c7',
  accent: '#ffc93c',
  ok: '#5fd39a',
  danger: '#ff8a80',
};
const TITRE = '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif';
const TEXTE = '"Inter Variable", system-ui, sans-serif';

function rectArrondi(ctx: CanvasRenderingContext2D, x: number, y: number, l: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, l, h, r);
  ctx.fill();
}

/** Écrit un texte sur plusieurs lignes si besoin ; renvoie le y sous la dernière ligne. */
function ecrire(ctx: CanvasRenderingContext2D, texte: string, x: number, y: number, largeur: number, interligne: number): number {
  const mots = texte.split(' ');
  let ligne = '';
  let yy = y;
  for (const mot of mots) {
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (ligne && ctx.measureText(essai).width > largeur) {
      ctx.fillText(ligne, x, yy);
      yy += interligne;
      ligne = mot;
    } else ligne = essai;
  }
  if (ligne) ctx.fillText(ligne, x, yy);
  return yy + interligne;
}

/** Dessine la carte du récap (1080 × 1350, le format portrait des messageries et réseaux). */
export function dessinerRecap(ctx: CanvasRenderingContext2D, c: ContenuRecap, lien: string): void {
  const M = 80;
  const utile = LARGEUR - 2 * M;
  ctx.fillStyle = C.fond;
  ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
  ctx.textBaseline = 'alphabetic';

  // Marque, titre, période.
  ctx.fillStyle = C.accent;
  ctx.beginPath();
  ctx.arc(M + 18, 112, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `600 34px ${TITRE}`;
  ctx.fillText('VolleyTracker', M + 52, 124);
  ctx.fillStyle = C.texte;
  ctx.font = `700 78px ${TITRE}`;
  let y = ecrire(ctx, c.titre, M, 250, utile, 88);
  ctx.fillStyle = C.doux;
  ctx.font = `400 40px ${TEXTE}`;
  y = ecrire(ctx, c.periode, M, y - 20, utile, 52) + 28;

  // Trois tuiles.
  const ecart = 28;
  const lt = (utile - 2 * ecart) / 3;
  c.tuiles.forEach((t, i) => {
    const x = M + i * (lt + ecart);
    ctx.fillStyle = C.surface;
    rectArrondi(ctx, x, y, lt, 210, 28);
    ctx.fillStyle = C.doux;
    ctx.font = `500 28px ${TEXTE}`;
    ecrire(ctx, t.nom, x + 28, y + 52, lt - 56, 34);
    ctx.fillStyle = C.texte;
    ctx.font = `700 92px ${TITRE}`;
    ctx.fillText(t.valeur, x + 28, y + 160);
    if (t.detail) {
      ctx.fillStyle = C.doux;
      ctx.font = `400 26px ${TEXTE}`;
      ctx.fillText(t.detail, x + 28, y + 194);
    }
  });
  y += 210 + 80;

  // Deux colonnes : ce qui a marché, ce qui a coincé.
  const colonne = (titre: string, couleur: string, items: string[], x: number, largeur: number): number => {
    let yy = y;
    ctx.fillStyle = couleur;
    ctx.font = `600 34px ${TEXTE}`;
    ctx.fillText(titre, x, yy);
    yy += 64;
    ctx.font = `500 40px ${TEXTE}`;
    if (!items.length) {
      ctx.fillStyle = C.doux;
      return ecrire(ctx, 'Rien de noté', x, yy, largeur, 54);
    }
    for (const it of items) {
      ctx.fillStyle = couleur;
      ctx.beginPath();
      ctx.arc(x + 9, yy - 13, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.texte;
      yy = ecrire(ctx, it, x + 36, yy, largeur - 36, 52) + 6;
    }
    return yy;
  };

  if (c.vide) {
    ctx.fillStyle = C.doux;
    ctx.font = `400 40px ${TEXTE}`;
    y = ecrire(ctx, 'Pas encore de séance notée sur cette période.', M, y, utile, 54);
  } else {
    const lc = (utile - 48) / 2;
    y = Math.max(colonne('Ce qui a marché', C.ok, c.marche, M, lc), colonne('Ce qui a coincé', C.danger, c.coince, M + lc + 48, lc)) + 40;
  }

  if (c.priorite) {
    const h = 132;
    const yb = Math.min(Math.max(y, 960), HAUTEUR - 150 - h);
    ctx.fillStyle = 'rgba(255, 201, 60, 0.12)';
    rectArrondi(ctx, M, yb, utile, h, 28);
    ctx.fillStyle = C.accent;
    ctx.font = `600 30px ${TEXTE}`;
    ctx.fillText('Ma priorité pour la suite', M + 36, yb + 52);
    ctx.font = `700 44px ${TITRE}`;
    ctx.fillText(c.priorite, M + 36, yb + 106);
  }

  // Pied : d'où vient l'image.
  ctx.fillStyle = C.ligne;
  ctx.fillRect(M, HAUTEUR - 120, utile, 2);
  ctx.fillStyle = C.doux;
  ctx.font = `400 28px ${TEXTE}`;
  ctx.fillText(lien.replace(/^https?:\/\//, '').replace(/\/$/, ''), M, HAUTEUR - 66);
}

/** L'image PNG du récap, prête à partager. */
export async function imageRecap(c: ContenuRecap, lien: string): Promise<Blob> {
  try {
    await Promise.all([document.fonts.load(`700 78px ${TITRE}`), document.fonts.load(`400 40px ${TEXTE}`), document.fonts.load(`600 34px ${TEXTE}`)]);
  } catch {
    // Les polices du système feront l'affaire.
  }
  const canvas = document.createElement('canvas');
  canvas.width = LARGEUR;
  canvas.height = HAUTEUR;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Dessin impossible dans ce navigateur.');
  dessinerRecap(ctx, c, lien);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image impossible à créer.'))), 'image/png'));
}
