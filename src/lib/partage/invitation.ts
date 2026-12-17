import { encode } from 'uqr';

/**
 * Inviter un ami : le même lien que toi, rien d'autre. Il installe l'app, crée sa propre clé IA
 * (ou s'en passe) et garde son suivi sur son appareil : personne ne voit le journal de l'autre.
 */

/** Adresse publique de l'app (https://icerayzer.github.io/APP_VolleyTracker/ une fois publiée). */
export function lienApp(origine: string = window.location.origin, base: string = import.meta.env.BASE_URL): string {
  return new URL(base, origine).href;
}

export const TITRE_INVITATION = 'VolleyTracker';
export const TEXTE_INVITATION =
  'Mon carnet de bord et coach de volley : notes à la voix, synthèse de ta progression et exercices adaptés. Gratuit, sans compte, ton suivi reste sur ton téléphone. Ouvre le lien puis installe l’app :';

export interface CheminQr {
  /** Côté du carré, marge comprise, en modules. */
  taille: number;
  /** Tracé SVG des modules sombres (un module = 1 unité). */
  d: string;
}

/**
 * QR code du texte, en un seul tracé SVG (les modules sombres d'une même ligne sont regroupés).
 * Niveau de correction M : lisible même un peu abîmé ou de travers, sans grossir le code.
 */
export function cheminQr(texte: string, marge = 4): CheminQr {
  const { data, size } = encode(texte, { ecc: 'M', border: 0 });
  const morceaux: string[] = [];
  for (let y = 0; y < size; y += 1) {
    const ligne = data[y]!;
    let x = 0;
    while (x < size) {
      if (!ligne[x]) {
        x += 1;
        continue;
      }
      const debut = x;
      while (x < size && ligne[x]) x += 1;
      morceaux.push(`M${debut + marge} ${y + marge}h${x - debut}v1h-${x - debut}z`);
    }
  }
  return { taille: size + 2 * marge, d: morceaux.join('') };
}
