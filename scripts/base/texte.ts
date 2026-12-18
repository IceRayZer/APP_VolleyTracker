/**
 * Traitement du texte des sources : nettoyage du HTML, découpage en morceaux, choix des
 * passages utiles par mots-clés, détection des copies mot à mot.
 * Fonctions pures, testées dans texte.test.ts.
 */

/** Minuscules, sans accents ni ponctuation : « Réception ! » → « reception ». */
export function plier(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[’'`]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedil: 'ç',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Texte lisible d'une page HTML ou d'un article XML : paragraphes séparés par une ligne vide. */
export function texteDepuisBalises(markup: string): string {
  return decodeEntities(
    markup
      .replace(/<(script|style|noscript|svg|head|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h\d|\/sec|\/title|\/tr|\/caption|\/table)\b[^>]*>/gi, '\n\n')
      .replace(/<(li)\b[^>]*>/gi, '\n• ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Lit un tableau CSV (guillemets et retours à la ligne dans une case compris) et rend une ligne par
 * paragraphe, ses cases séparées par « | ». Les lignes vides sont ignorées.
 */
export function texteDepuisCsv(csv: string): string {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let caseCourante = '';
  let entreGuillemets = false;
  const texte = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < texte.length; i += 1) {
    const c = texte[i]!;
    if (entreGuillemets) {
      if (c === '"' && texte[i + 1] === '"') {
        caseCourante += '"';
        i += 1;
      } else if (c === '"') entreGuillemets = false;
      else caseCourante += c;
    } else if (c === '"') entreGuillemets = true;
    else if (c === ',') {
      ligne.push(caseCourante);
      caseCourante = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i += 1;
      ligne.push(caseCourante);
      lignes.push(ligne);
      ligne = [];
      caseCourante = '';
    } else caseCourante += c;
  }
  ligne.push(caseCourante);
  lignes.push(ligne);
  return lignes
    .map((l) => l.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | '))
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Découpe un texte en morceaux d'environ `taille` caractères, sans couper un paragraphe
 * (sauf s'il est à lui seul trop long).
 */
export function decouper(text: string, taille = 1500): string[] {
  const paragraphes = text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const out: string[] = [];
  let courant = '';
  for (const p of paragraphes) {
    const morceaux = p.length > taille * 1.5 ? (p.match(new RegExp(`.{1,${taille}}(\\s|$)`, 'g')) ?? [p]) : [p];
    for (const m of morceaux) {
      if (courant && courant.length + m.length + 2 > taille) {
        out.push(courant);
        courant = '';
      }
      courant = courant ? `${courant}\n\n${m.trim()}` : m.trim();
    }
  }
  if (courant) out.push(courant);
  return out;
}

/** Nombre d'apparitions des mots-clés dans un morceau (mots-clés comparés sans accents ni casse). */
export function score(morceau: string, motsCles: string[]): number {
  const texte = ` ${plier(morceau)} `;
  let total = 0;
  for (const mot of motsCles) {
    const cle = plier(mot);
    if (!cle) continue;
    // Un mot-clé long compte aussi au début d'un mot (« passe » trouve « passeur ») ; un mot-clé
    // court (moins de 4 lettres) doit être un mot entier (« set » ne trouve pas « settle »).
    const motif = cle.length < 4 ? ` ${cle} ` : ` ${cle}`;
    let from = 0;
    for (;;) {
      const at = texte.indexOf(motif, from);
      if (at < 0) break;
      total += 1;
      from = at + cle.length;
    }
  }
  return total;
}

/**
 * Les passages les plus utiles pour un sujet : les morceaux qui citent le plus les mots-clés,
 * remis dans l'ordre du document, dans la limite de `budget` caractères.
 */
export function extraits(morceaux: string[], motsCles: string[], budget = 9000): string[] {
  const notes = morceaux
    .map((texte, index) => ({ texte, index, score: score(texte, motsCles) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const gardes: typeof notes = [];
  let total = 0;
  for (const m of notes) {
    if (total + m.texte.length > budget) {
      if (gardes.length === 0) {
        gardes.push({ ...m, texte: m.texte.slice(0, budget) });
        total = budget;
      }
      continue;
    }
    gardes.push(m);
    total += m.texte.length;
  }
  return gardes.sort((a, b) => a.index - b.index).map((m) => m.texte);
}

/**
 * Plus longue suite de mots reprise telle quelle d'une source dans un texte produit.
 * Sert à refuser une fiche qui recopie un document protégé au lieu d'en faire une synthèse.
 */
export function plusLongueCopie(produit: string, source: string, minimum = 8): { mots: number; extrait: string } {
  const a = plier(produit).split(' ').filter(Boolean);
  const b = plier(source).split(' ').filter(Boolean);
  if (a.length < minimum || b.length < minimum) return { mots: 0, extrait: '' };
  const index = new Map<string, number[]>();
  for (let j = 0; j + minimum <= b.length; j += 1) {
    const cle = b.slice(j, j + minimum).join(' ');
    const list = index.get(cle);
    if (list) list.push(j);
    else index.set(cle, [j]);
  }
  let best = { mots: 0, extrait: '' };
  for (let i = 0; i + minimum <= a.length; i += 1) {
    const positions = index.get(a.slice(i, i + minimum).join(' '));
    if (!positions) continue;
    for (const j of positions) {
      let n = minimum;
      while (i + n < a.length && j + n < b.length && a[i + n] === b[j + n]) n += 1;
      if (n > best.mots) best = { mots: n, extrait: a.slice(i, i + n).join(' ') };
    }
  }
  return best;
}
