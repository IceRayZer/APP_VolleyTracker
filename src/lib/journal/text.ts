/**
 * Comparaison de textes « à l'oreille » : sans accents, sans majuscules, sans ponctuation.
 * Sert à retrouver une citation de l'IA dans la note, et à la recherche.
 */

/** Minuscules, sans accents, apostrophes droites. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'");
}

/**
 * Texte replié, où toute suite de signes autres que lettres et chiffres devient une seule espace,
 * avec pour chaque caractère sa position dans le texte d'origine.
 */
export function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = '';
  const map: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = fold(text[i] ?? '');
    if (/^[\p{L}\p{N}]+$/u.test(ch)) {
      if (pendingSpace && folded.length > 0) {
        folded += ' ';
        map.push(i);
      }
      pendingSpace = false;
      for (const c of ch) {
        folded += c;
        map.push(i);
      }
    } else {
      pendingSpace = true;
    }
  }
  return { folded, map };
}

/** Texte replié et réduit aux mots, séparés par une espace. */
export function words(text: string): string {
  return foldWithMap(text).folded;
}

/**
 * Retrouve `needle` dans `haystack` en ignorant accents, majuscules et ponctuation.
 * Rend les positions dans le texte d'origine, ou null.
 */
export function findLoose(haystack: string, needle: string, from = 0): { start: number; end: number } | null {
  const h = foldWithMap(haystack);
  const n = words(needle);
  if (!n) return null;
  let startFolded = 0;
  // Démarre la recherche au premier caractère replié situé après `from`.
  if (from > 0) {
    startFolded = h.map.findIndex((pos) => pos >= from);
    if (startFolded < 0) return null;
  }
  const at = h.folded.indexOf(n, startFolded);
  if (at < 0) return null;
  const start = h.map[at] ?? 0;
  const last = h.map[at + n.length - 1] ?? start;
  return { start, end: last + 1 };
}

/**
 * Recherche tolérante pour une longue citation dont l'IA a changé un ou deux mots :
 * on compare mot à mot chaque fenêtre de même longueur ; au moins 70 % de mots identiques
 * (et 5 mots au minimum) pour accepter.
 */
export function findFuzzy(haystack: string, needle: string): { start: number; end: number } | null {
  const target = words(needle).split(' ').filter(Boolean);
  const n = target.length;
  if (n < 5) return null;
  const { folded, map } = foldWithMap(haystack);
  const tokens: Array<{ w: string; start: number; end: number }> = [];
  let offset = 0;
  for (const w of folded.split(' ')) {
    if (w) tokens.push({ w, start: map[offset] ?? 0, end: (map[offset + w.length - 1] ?? 0) + 1 });
    offset += w.length + 1;
  }
  let best: { i: number; same: number } | null = null;
  for (let i = 0; i + n <= tokens.length; i++) {
    let same = 0;
    for (let k = 0; k < n; k++) if (tokens[i + k]?.w === target[k]) same++;
    if (!best || same > best.same) best = { i, same };
  }
  if (!best || best.same / n < 0.7) return null;
  return { start: tokens[best.i]?.start ?? 0, end: tokens[best.i + n - 1]?.end ?? 0 };
}
