/**
 * Identifiants.
 * - Données perso : préfixe + date en base 36 + hasard. Ils se trient dans l'ordre de création et
 *   ne se croisent jamais d'un appareil à l'autre, ce qui permet de fusionner deux sauvegardes.
 * - Fiches de la base : calculés à partir de la source et de l'identifiant d'origine, donc identiques
 *   d'une reconstruction mensuelle à l'autre. Favoris, photos et liens ne cassent jamais.
 */

export const ID_PREFIX = {
  note: 'n',
  media: 'm',
  fichePerso: 'fp',
  chantier: 'c',
  seance: 's',
  programme: 'p',
  job: 'j',
} as const;

export type IdKind = keyof typeof ID_PREFIX;

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';
/** Base 32 de Crockford en minuscules (sans i, l, o, u : rien à confondre en lisant). */
const BASE32 = '0123456789abcdefghjkmnpqrstvwxyz';

export function newId(kind: IdKind, now = Date.now()): string {
  const time = Math.max(0, Math.floor(now)).toString(36).padStart(9, '0');
  const random = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => BASE36[b % 36]).join('');
  return `${ID_PREFIX[kind]}_${time}${random}`;
}

export function idKind(id: string): IdKind | 'fiche' | null {
  const prefix = id.slice(0, id.indexOf('_'));
  if (prefix === 'f') return 'fiche';
  const found = (Object.keys(ID_PREFIX) as IdKind[]).find((k) => ID_PREFIX[k] === prefix);
  return found ?? null;
}

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/**
 * Identifiant permanent d'une fiche de la base : « f_ » + 16 caractères (80 bits de SHA-256).
 * La source est insensible à la casse ; l'identifiant d'origine est gardé tel quel.
 */
export async function ficheId(sourceId: string, originalId: string): Promise<string> {
  const data = new TextEncoder().encode(`${sourceId.trim().toLowerCase()}\u0000${originalId.trim()}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return `f_${base32(hash.slice(0, 10))}`;
}
