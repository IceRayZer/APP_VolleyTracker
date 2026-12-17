import type { Note, Segment } from '../data/schemas';
import { addDays, isoDay } from '../data/dates';
import { POLARITE, SUJET_LABELS, SUJETS, type Etiquette, type Sujet } from '../data/vocab';
import { words } from './text';

/**
 * Fil du journal : filtres (étiquette, sujet, période) et recherche par mots-clés.
 * La recherche ignore accents et majuscules et connaît les synonymes du volley :
 * « bloc » trouve les notes sur le contre, « manchette » celles sur la réception…
 * La recherche « par le sens » viendra avec la base de connaissances (étape 6).
 */

export const FILTRES = ['tout', 'positif', 'a-travailler', 'conseils', 'questions'] as const;
export type Filtre = (typeof FILTRES)[number];

export const FILTRE_LABELS: Record<Filtre, string> = {
  tout: 'Tout',
  positif: 'Positif',
  'a-travailler': 'À travailler',
  conseils: 'Conseils',
  questions: 'Questions',
};

export const PERIODES = ['tout', '7j', '30j'] as const;
export type Periode = (typeof PERIODES)[number];

export const PERIODE_LABELS: Record<Periode, string> = {
  tout: 'Depuis le début',
  '7j': '7 derniers jours',
  '30j': '30 derniers jours',
};

export function matchesFiltre(etiquette: Etiquette, filtre: Filtre): boolean {
  switch (filtre) {
    case 'tout':
      return true;
    case 'positif':
      return etiquette === 'positif';
    case 'a-travailler':
      return POLARITE[etiquette] < 0;
    case 'conseils':
      return etiquette === 'conseil';
    case 'questions':
      return etiquette === 'question';
  }
}

/** Mots (sans accents) qui renvoient à chaque sujet. Le début du mot suffit : « recept » couvre « réceptionner ». */
export const SYNONYMES: Record<Sujet, string[]> = {
  service: ['service', 'servir', 'servi', 'serveur', 'flottant', 'smashe', 'ace', 'cuillere'],
  reception: ['reception', 'recept', 'manchette', 'recevoir', 'recu', 'bras'],
  passe: ['passe', 'passeur', 'passeuse', 'touche', 'doigt', 'passer'],
  attaque: ['attaque', 'attaquer', 'attaquant', 'smash', 'frappe', 'frapper', 'feinte', 'tip', 'pipe'],
  contre: ['contre', 'contrer', 'bloc', 'block', 'bloquer'],
  defense: ['defense', 'defendre', 'plongeon', 'sauvetage', 'couverture', 'relance', 'roulade'],
  placement: ['placement', 'place', 'rotation', 'position', 'systeme', 'zone', 'poste'],
  deplacements: ['deplacement', 'deplacer', 'appui', 'pas chasse', 'replacement', 'course', 'jambes'],
  physique: ['physique', 'muscu', 'cardio', 'saut', 'sauter', 'detente', 'force', 'endurance', 'gainage', 'souffle'],
  prevention: [
    'prevention', 'blessure', 'blesse', 'douleur', 'mal', 'echauffement', 'etirement', 'recup',
    'genou', 'epaule', 'cheville', 'dos', 'poignet', 'tendon',
  ],
  mental: ['mental', 'confiance', 'stress', 'concentration', 'concentre', 'peur', 'motivation', 'moral', 'nerveux'],
  communication: ['communication', 'communiquer', 'annonce', 'annoncer', 'appeler', 'parler', 'crier'],
  regles: ['regle', 'faute', 'arbitre', 'arbitrage', 'theorie', 'filet', 'antenne', 'let'],
  autre: [],
};

/** Mots trop courants pour compter dans une recherche. */
export const STOP = new Set(
  (
    'a ai as au aux avec ce ces cet cette d de des du elle en est et il ils j je l la le les leur lui m ma mais me ' +
    'mes moi mon n ne nous on ou par pas pour qu que qui quoi s sa se ses son sur t ta te tes toi ton tous tout ' +
    'toute toutes tu un une vos votre vous y fait faire dit dire quand comment sujet propos niveau'
  ).split(' '),
);

/** Formulations qui veulent dire « ce que les autres m'ont dit » (conseils, reproches, coach…). */
const HEARD = /\b(on m a dit|on m a conseille|m a dit|m ont dit|on m a reproche|m a conseille|conseils? (du|de mon|de ma) coach)\b/;

export interface ParsedQuery {
  terms: string[];
  sujets: Sujet[];
  heard: boolean;
}

/** Sujet désigné par un mot de recherche, s'il y en a un. */
export function sujetOfTerm(term: string): Sujet | null {
  const candidates = SUJETS.filter((s) => s !== 'autre');
  // 1. Le mot commence par un synonyme (« manchettes » → manchette), ou est dans le nom du sujet.
  for (const sujet of candidates) {
    if (words(SUJET_LABELS[sujet]).split(' ').includes(term)) return sujet;
    const hit = SYNONYMES[sujet].some((syn) => {
      if (syn.includes(' ')) return syn === term;
      // Mots courts (ace, dos, let…) : seulement tels quels, pour ne pas confondre « dossier » et « dos ».
      if (syn.length <= 4) return term === syn || term === `${syn}s`;
      return term.startsWith(syn);
    });
    if (hit) return sujet;
  }
  // 2. Le mot est le début d'un synonyme (« attaq » → attaque).
  if (term.length < 5) return null;
  return candidates.find((sujet) => SYNONYMES[sujet].some((syn) => syn.startsWith(term))) ?? null;
}

export function parseQuery(query: string): ParsedQuery {
  const folded = words(query);
  const heard = HEARD.test(folded);
  const terms = folded
    .replace(HEARD, ' ')
    .split(' ')
    .filter((t) => t.length > 1 && !STOP.has(t));
  const sujets: Sujet[] = [];
  for (const t of terms) {
    const s = sujetOfTerm(t);
    if (s && !sujets.includes(s)) sujets.push(s);
  }
  return { terms, sujets, heard };
}

function haystack(note: Note): string {
  return words(
    [
      note.text,
      note.analysis?.resume ?? '',
      note.match?.adversaire ?? '',
      note.contexte?.douleur?.zone ?? '',
      ...note.tags,
    ].join(' \n '),
  );
}

const fromOthers = (s: Segment) => s.locuteur !== 'moi' || s.etiquette === 'conseil' || s.etiquette === 'reproche';

/** La note répond-elle à la recherche ? Chaque mot doit se retrouver (dans le texte ou par son sujet). */
export function matchesQuery(note: Note, q: ParsedQuery): boolean {
  if (q.terms.length === 0 && !q.heard) return true;
  const text = haystack(note);
  const segments = note.analysis?.segments ?? [];
  for (const term of q.terms) {
    const sujet = sujetOfTerm(term);
    const inText = new RegExp(`(^| )${escapeRe(term)}`).test(text);
    const bySujet = sujet !== null && (note.sujets.includes(sujet) || segments.some((s) => s.sujet === sujet));
    if (!inText && !bySujet) return false;
  }
  if (q.heard) {
    const relevant = segments.filter(fromOthers);
    if (q.sujets.length === 0) return relevant.length > 0;
    return relevant.some((s) => q.sujets.includes(s.sujet));
  }
  return true;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface FeedOptions {
  filtre: Filtre;
  sujet: Sujet | 'tous';
  periode: Periode;
  query: string;
  today?: string;
}

/** Morceaux de la note qui correspondent aux filtres (pour les mettre en avant). */
export function matchingSegments(note: Note, opts: Pick<FeedOptions, 'filtre' | 'sujet'>): Segment[] {
  return (note.analysis?.segments ?? []).filter(
    (s) => matchesFiltre(s.etiquette, opts.filtre) && (opts.sujet === 'tous' || s.sujet === opts.sujet),
  );
}

/** Notes à afficher, de la plus récente à la plus ancienne. */
export function filterNotes(all: Note[], opts: FeedOptions): Note[] {
  const today = opts.today ?? isoDay(new Date());
  const since = opts.periode === '7j' ? addDays(today, -6) : opts.periode === '30j' ? addDays(today, -29) : null;
  const q = parseQuery(opts.query);
  return all
    .filter((n) => n.deletedAt === undefined)
    .filter((n) => !since || n.day >= since)
    .filter((n) => {
      if (opts.filtre === 'tout' && opts.sujet === 'tous') return true;
      if (opts.filtre === 'tout' && opts.sujet !== 'tous' && n.sujets.includes(opts.sujet)) return true;
      return matchingSegments(n, opts).length > 0;
    })
    .filter((n) => matchesQuery(n, q))
    .sort(compareNotes);
}

/** Plus récent d'abord : jour de la séance, puis heure d'écriture. */
export function compareNotes(a: Note, b: Note): number {
  return a.day < b.day ? 1 : a.day > b.day ? -1 : b.createdAt - a.createdAt;
}

export interface OpenQuestion {
  note: Note;
  index: number;
  segment: Segment;
}

/** « Mes questions » : toutes les questions, ouvertes d'abord. */
export function questionsOf(all: Note[]): { open: OpenQuestion[]; resolved: OpenQuestion[] } {
  const open: OpenQuestion[] = [];
  const resolved: OpenQuestion[] = [];
  for (const note of [...all].sort(compareNotes)) {
    if (note.deletedAt !== undefined) continue;
    (note.analysis?.segments ?? []).forEach((segment, index) => {
      if (segment.etiquette !== 'question') return;
      (segment.resolueLe === undefined ? open : resolved).push({ note, index, segment });
    });
  }
  return { open, resolved };
}
