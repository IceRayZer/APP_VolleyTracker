import type { DictationHandlers } from './types';

/**
 * Garde-fou contre les répétitions de la dictée, quel que soit le moteur.
 *
 * Quatre défauts connus des services de dictée font écrire plusieurs fois la même phrase :
 * - le texte « définitif » renvoyé en entier à chaque pause (« A », puis « A B », puis « A B C »),
 *   parfois avec un mot corrigé au passage ;
 * - le même morceau envoyé deux fois (dictée du navigateur sur Android) ;
 * - le texte entier redonné à chaque mise à jour au lieu de la suite (Safari sur iPhone) ;
 * - une boucle, qui répète une phrase à la suite (« A. A. A. »).
 * Ici, chaque morceau définitif est comparé à ce qui vient d'être écrit, et seul le neuf passe.
 * On ne touche pas aux répétitions courtes voulues (« allez allez », « je je » en mot à mot).
 */

interface Mot {
  n: string;
  debut: number;
  fin: number;
}

const MOT = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
/** Un re-envoi ou un chevauchement n'est reconnu qu'à partir de 3 mots identiques. */
const MIN_MOTS = 3;
const MAX_BOUCLE = 30;

function mots(t: string): Mot[] {
  return [...t.matchAll(MOT)].map((m) => ({
    n: m[0].toLocaleLowerCase('fr-FR').replace(/’/g, "'"),
    debut: m.index,
    fin: m.index + m[0].length,
  }));
}

const memes = (a: readonly Mot[], b: readonly Mot[]) => a.length === b.length && a.every((m, i) => m.n === b[i]!.n);

/**
 * Mêmes mots, à un mot près sur huit : le service corrige parfois un mot quand il renvoie une
 * phrase (« réception » puis « réceptions »). En dessous de 8 mots, il faut l'identique.
 */
function presqueMemes(a: readonly Mot[], b: readonly Mot[]): boolean {
  if (a.length !== b.length) return false;
  let ecarts = Math.floor(a.length / 8);
  for (let i = 0; i < a.length; i += 1) {
    if (a[i]!.n !== b[i]!.n && --ecarts < 0) return false;
  }
  return true;
}
const commencePar = (a: readonly Mot[], p: readonly Mot[]) => p.length <= a.length && presqueMemes(a.slice(0, p.length), p);

/** Le texte qui suit le k-ième mot (ponctuation et espace compris). */
function apresMots(t: string, ms: readonly Mot[], k: number): string {
  return k <= 0 ? t : t.slice(ms[k - 1]!.fin);
}

/**
 * Retire les boucles : une suite d'au moins 3 mots répétée juste après elle-même
 * (« Mes services passaient bien. Mes services passaient bien. ») ne garde que sa première copie.
 */
export function sansBoucles(texte: string): string {
  let t = texte;
  for (let tour = 0; tour < 200; tour += 1) {
    const ms = mots(t);
    let coupe: [number, number] | null = null;
    for (let i = 0; i < ms.length && !coupe; i += 1) {
      const max = Math.min(MAX_BOUCLE, Math.floor((ms.length - i) / 2));
      for (let l = max; l >= MIN_MOTS; l -= 1) {
        if (memes(ms.slice(i, i + l), ms.slice(i + l, i + 2 * l))) {
          coupe = [ms[i + l - 1]!.fin, ms[i + 2 * l - 1]!.fin];
          break;
        }
      }
    }
    if (!coupe) return t;
    t = t.slice(0, coupe[0]) + t.slice(coupe[1]);
  }
  return t;
}

const FIN_DE_PHRASE = /[.!?…]["»”)]*$/u;

/**
 * Une étape : retire du début du morceau ce qui vient d'être écrit (re-envoi ou chevauchement).
 * Renvoie le morceau tel quel si rien ne correspond.
 */
function retirerDebutDejaEcrit(recents: readonly string[], morceau: string): string {
  const m = mots(morceau);
  if (m.length === 0) return morceau;
  const dernier = recents.at(-1);
  // Même morceau une deuxième fois.
  if (dernier !== undefined && m.length >= 2 && memes(mots(dernier), m)) return '';

  // Re-envoi cumulatif : le morceau reprend les derniers morceaux mis bout à bout, puis continue.
  let coupe = 0;
  for (let k = Math.min(recents.length, 12); k >= 1 && !coupe; k -= 1) {
    const prefixe = mots(recents.slice(-k).join(' '));
    if (prefixe.length >= MIN_MOTS && commencePar(m, prefixe)) coupe = prefixe.length;
  }
  // Chevauchement : la fin de ce qui est écrit est aussi le début du morceau.
  if (!coupe) {
    const avant = mots(recents.join(' ')).slice(-60);
    for (let l = Math.min(avant.length, m.length); l >= MIN_MOTS; l -= 1) {
      if (presqueMemes(avant.slice(-l), m.slice(0, l))) {
        coupe = l;
        break;
      }
    }
  }
  if (!coupe) return morceau;
  const reste = apresMots(morceau, m, coupe);
  if (mots(reste).length === 0) return '';
  const fini = FIN_DE_PHRASE.test((dernier ?? '').trimEnd());
  // La phrase écrite était finie, et le morceau la prolonge en minuscule (« Je dois monter les
  // mains. » puis « Je dois monter les mains plus vite. ») : c'est toi qui reprends, on garde tout.
  if (fini && /^\s*\p{Ll}/u.test(reste)) return morceau;
  // Ponctuation déjà écrite à la fin du texte précédent (« bien. » puis « . Le coach »).
  return fini ? reste.replace(/^[\s.!?…,;:]+/u, ' ') : reste;
}

/**
 * Assemble les morceaux d'un même instant de dictée. Certains téléphones (Safari sur iPhone) ne
 * donnent pas des morceaux qui se suivent mais le texte entier à chaque fois (« A », « A B »,
 * « A B C ») : on garde alors le plus long au lieu de tout mettre bout à bout.
 */
export function fusionnerCumulatifs(textes: readonly string[]): string {
  let acc = '';
  for (const brut of textes) {
    const t = brut.trim();
    if (!t) continue;
    const a = mots(acc);
    const m = mots(t);
    if (a.length >= MIN_MOTS && commencePar(m, a)) acc = t;
    else if (m.length >= MIN_MOTS && a.length >= m.length && presqueMemes(a.slice(-m.length), m)) continue;
    else acc = acc ? `${acc} ${t}` : t;
  }
  return acc;
}

/**
 * La partie neuve d'un morceau, par rapport aux derniers morceaux écrits (du plus ancien au plus
 * récent). Chaîne vide : rien de neuf.
 */
export function partieNeuve(recents: readonly string[], morceau: string): string {
  let courant = morceau;
  // Le reste peut recommencer par une autre copie (« A A B » après « A ») : on recommence.
  for (let tour = 0; tour < 6; tour += 1) {
    const suivant = retirerDebutDejaEcrit(recents, courant);
    if (suivant === courant) break;
    courant = suivant;
    if (!courant.trim()) return '';
  }
  return sansBoucles(courant);
}

/**
 * Enveloppe les retours d'un moteur de dictée : les morceaux définitifs et l'aperçu ne gardent que
 * le neuf. `signaler` reçoit le nombre de répétitions retirées à la fin de la dictée.
 */
export function filtrerRepetitions(h: DictationHandlers, signaler?: (retirees: number) => void): DictationHandlers {
  const recents: string[] = [];
  let retirees = 0;
  return {
    ...h,
    onInterim(text) {
      if (!text.trim()) return h.onInterim(text);
      // Même avant le premier morceau définitif, l'aperçu peut boucler (« A A A » sur iPhone).
      const neuf = partieNeuve(recents, text);
      h.onInterim(neuf.trim() ? neuf : '');
    },
    onFinal(text, continuation) {
      const neuf = partieNeuve(recents, text);
      if (neuf !== text) retirees += 1;
      if (!neuf.trim()) {
        h.onInterim('');
        return;
      }
      recents.push(neuf);
      if (recents.length > 12) recents.shift();
      // Un morceau raccourci suit le texte déjà écrit : il garde ses propres espaces s'il en a.
      h.onFinal(neuf, neuf === text ? continuation : continuation || /^\s/u.test(neuf));
    },
    onState(state) {
      if (state === 'idle' && retirees > 0) {
        signaler?.(retirees);
        retirees = 0;
      }
      h.onState(state);
    },
  };
}
