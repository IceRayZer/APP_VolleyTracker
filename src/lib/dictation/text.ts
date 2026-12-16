/**
 * Raccorde un morceau dicté au texte autour du curseur : espace avant si besoin,
 * majuscule en début de phrase, espace après si la suite colle.
 */

const OPENING = /[\s(«"'’\-–—/]$/u;
const CLOSING_START = /^[,.;:!?…)»%]/u;
const SENTENCE_END = /[.!?…]["»”)]*\s*$/u;

export function capitalizeFirst(text: string): string {
  const i = text.search(/\p{L}/u);
  if (i < 0) return text;
  return text.slice(0, i) + text.charAt(i).toLocaleUpperCase('fr-FR') + text.slice(i + 1);
}

export function joinSegment(
  before: string,
  segment: string,
  after: string,
  continuation = false,
): string {
  if (continuation) {
    // Morceau d'une phrase déjà commencée : le service fournit ses propres espaces.
    const needsSpaceAfter = after.length > 0 && /^[\p{L}\p{N}]/u.test(after) && !/\s$/u.test(segment);
    return segment + (needsSpaceAfter ? ' ' : '');
  }
  let seg = segment.trim();
  if (!seg) return '';
  const startOfText = before.trim().length === 0;
  if (startOfText || SENTENCE_END.test(before)) seg = capitalizeFirst(seg);
  const needsSpaceBefore = before.length > 0 && !OPENING.test(before) && !CLOSING_START.test(seg);
  const needsSpaceAfter = after.length > 0 && /^[\p{L}\p{N}«(]/u.test(after);
  return (needsSpaceBefore ? ' ' : '') + seg + (needsSpaceAfter ? ' ' : '');
}

/** Retire de l'aperçu ce qui est déjà écrit dans le même tour (aperçu cumulatif). */
export function stripCommittedPrefix(interim: string, committedInTurn: string): string {
  if (!committedInTurn) return interim;
  const a = interim.trimStart();
  const b = committedInTurn.trim();
  if (b && a.toLocaleLowerCase('fr-FR').startsWith(b.toLocaleLowerCase('fr-FR'))) {
    return a.slice(b.length).trimStart();
  }
  return interim;
}
