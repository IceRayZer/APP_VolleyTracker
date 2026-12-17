import { addDays, dayNumber } from '../data/dates';
import type { Chantier, Fiche, Profil, Seance } from '../data/schemas';
import { SUJET_LABELS, type Lieu, type Materiel, type Sujet } from '../data/vocab';
import type { Sante } from '../synthese/calcul';
import { chantiersActifs, MAX_CHANTIERS_ACTIFS } from './chantiers';
import { ajuster, classer, dureeEstimee, historiqueDe, sert, type Cadre, type Classement, type Historique, type Preferences } from './selection';

/**
 * Séance du jour, composée sur l'appareil, sans IA : elle marche hors ligne et sans clé.
 *
 * Structure d'une séance complète : échauffement (15 %), chantiers (50 %), physique (25 %),
 * retour au calme (10 %). Chaque exercice dit pourquoi il est là (le chantier qu'il sert).
 * Autres formes : échauffement avant le match, séance légère (veille de volley), récup.
 *
 * Garde-fous, appliqués avant de choisir :
 * - douleur forte ou qui revient souvent (Synthèse) : « va voir un pro », ni sauts ni renfo ;
 * - douleur qui revient : pas de sauts ;
 * - volley demain : pas de renfo lourd ni de sauts ;
 * - volley hier : pas de sauts ;
 * - grosse semaine : séance raccourcie d'un tiers, pas de sauts.
 */

export type But = 'complete' | 'legere' | 'avant-match' | 'recup';

export const BUT_LABELS: Record<But, string> = {
  complete: 'Séance complète',
  legere: 'Séance légère',
  'avant-match': 'Échauffement avant le match',
  recup: 'Récup',
};

export const LIEU_EN_CLAIR: Record<Lieu, string> = {
  maison: 'à la maison',
  salle: 'en salle',
  exterieur: 'dehors',
  plage: 'à la plage',
};

export interface Demande {
  date: string;
  lieu: Lieu;
  minutes: number;
  partenaire: boolean;
  but: But;
  /** « Autre proposition » : 0, 1, 2… */
  variante?: number;
}

export interface Situation {
  fiches: readonly Fiche[];
  profil: Profil;
  chantiers: readonly Chantier[];
  prefs: Preferences;
  seances: readonly Seance[];
  sante?: Sante | null;
}

type Item = Seance['blocs'][number]['items'][number];
export interface SeanceComposee {
  date: string;
  lieu: Lieu;
  but: But;
  titre: string;
  blocs: Array<{ titre: string; items: Item[] }>;
  /** Avertissements de sécurité (douleur, veille de match, grosse semaine). */
  gardeFous: string[];
  /** Ce qui manque (pas d'exercice faisable pour un chantier ici…). */
  remarques: string[];
  minutes: number;
}

/** Ton matériel ; sans réponse dans le profil, on suppose que tu as un ballon. */
export function materielDe(profil: Profil): Materiel[] {
  return profil.materiel ?? ['ballon'];
}

/** 0 = lundi … 6 = dimanche. */
export function jourDeSemaine(day: string): number {
  return (new Date(dayNumber(day) * 86_400_000).getUTCDay() + 6) % 7;
}

export function estJourDeVolley(day: string, profil: Profil): boolean {
  return (profil.joursVolley ?? []).includes(jourDeSemaine(day));
}

type Domaine = Fiche['domaine'];

export interface GardeFous {
  interdits: Set<Domaine>;
  messages: string[];
  /** Multiplie la durée demandée (grosse semaine). */
  facteur: number;
}

export function gardeFous(d: Demande, s: Pick<Situation, 'profil' | 'sante'>): GardeFous {
  const interdits = new Set<Domaine>();
  const messages: string[] = [];
  let facteur = 1;
  const douleurs = s.sante?.douleurs ?? [];
  const pro = douleurs.find((x) => x.voirUnPro);
  const revient = douleurs.find((x) => x.revient);
  if (pro) {
    interdits.add('detente').add('renfo');
    messages.push(`Ta douleur (${pro.zone}) est forte ou revient souvent : montre-la à un professionnel de santé (médecin, kiné) avant de forcer. Aujourd’hui, ni sauts ni renfo.`);
  } else if (revient) {
    interdits.add('detente');
    messages.push(`Douleur (${revient.zone}) notée plusieurs fois : pas de sauts aujourd’hui, et arrête si ça tire.`);
  }
  const effort = d.but === 'complete' || d.but === 'legere';
  if (effort && estJourDeVolley(addDays(d.date, 1), s.profil)) {
    interdits.add('renfo').add('detente');
    messages.push('Tu joues demain : pas de renfo lourd ni de sauts aujourd’hui, juste de la technique et de la mobilité.');
  } else if (d.but === 'complete' && estJourDeVolley(addDays(d.date, -1), s.profil)) {
    interdits.add('detente');
    messages.push('Tu as joué hier : pas de sauts aujourd’hui, tes jambes récupèrent.');
  }
  const charge = s.sante?.charge;
  if (charge?.lourde && d.but === 'complete') {
    facteur = 0.7;
    interdits.add('detente');
    messages.push(`Grosse semaine (${charge.cetteSemaine} séances contre ${charge.moyenneAvant} d’habitude) : séance raccourcie, sans sauts.`);
  }
  return { interdits, messages, facteur };
}

const MOTIF_ECHAUFFEMENT = /[ée]chauff|mobilit|activation|dynamique|rotation|cercle/i;
const MOTIF_CALME = /[ée]tir|respir|r[ée]cup|calme|souplesse|relâch|relach/i;

interface Bloc {
  titre: string;
  part: number;
  /** Le bloc principal reçoit le temps que les autres n'ont pas pu remplir. */
  principal?: boolean;
  remplir: (budget: number) => Item[];
}

export function composerSeance(d: Demande, s: Situation, histo: Historique = historiqueDe(s.seances)): SeanceComposee {
  const g = gardeFous(d, s);
  const minutes = Math.max(5, Math.round(d.minutes * g.facteur));
  const cadre: Cadre = { lieu: d.lieu, partenaire: d.partenaire, materiel: materielDe(s.profil), niveau: s.profil.niveau };
  const base: Classement = { prefs: s.prefs, histo, niveau: s.profil.niveau, jour: d.date, ...(d.variante ? { graine: String(d.variante) } : {}) };
  const pris = new Set<string>();
  const remarques: string[] = [];
  const permis = (f: Fiche) => !g.interdits.has(f.domaine) && !pris.has(f.id);

  /** Prend des fiches dans l'ordre jusqu'à remplir le temps ; au moins une si le budget le permet. */
  const prendre = (candidats: Fiche[], budget: number, raison: (f: Fiche) => string, chantierId?: string): Item[] => {
    const items: Item[] = [];
    let total = 0;
    for (const f of candidats) {
      if (pris.has(f.id)) continue;
      const aj = ajuster(f, histo.ressenti.get(f.id));
      const duree = dureeEstimee(f, aj.dosage);
      if (items.length > 0 && total + duree > budget * 1.25) continue;
      pris.add(f.id);
      total += duree;
      items.push({
        ficheId: f.id,
        titre: f.titre,
        ...(aj.dosage ? { dosage: aj.dosage } : {}),
        dureeMin: duree,
        raison: [raison(f), aj.note].filter(Boolean).join('. '),
        ...(chantierId ? { chantierId } : {}),
        fait: false,
      });
      if (total >= budget * 0.85) break;
    }
    return items;
  };

  const pool = (filtre: (f: Fiche) => boolean, c: Partial<Classement> = {}) =>
    classer(s.fiches, cadre, { ...base, ...c }, (f) => permis(f) && filtre(f));

  const echauffement: Bloc = {
    titre: 'Échauffement',
    part: 0.15,
    remplir: (b) => prendre(pool((f) => f.domaine === 'prevention', { motif: MOTIF_ECHAUFFEMENT }), b, () => 'Échauffement : prépare tes articulations'),
  };
  const calme: Bloc = {
    titre: 'Retour au calme',
    part: 0.1,
    remplir: (b) => prendre(pool((f) => f.domaine === 'prevention', { motif: MOTIF_CALME }), b, () => 'Retour au calme : souplesse et récup'),
  };

  const actifs = chantiersActifs(s.chantiers).slice(0, MAX_CHANTIERS_ACTIFS);
  const travail: Bloc = {
    titre: actifs.length ? 'Tes chantiers' : 'Technique',
    part: 0.5,
    principal: true,
    remplir: (b) => {
      if (actifs.length === 0) {
        return prendre(
          pool((f) => f.domaine === 'technique' || f.domaine === 'placement'),
          b,
          (f) => (f.gestes[0] && f.gestes[0] !== 'autre' ? `Les bases : ${SUJET_LABELS[f.gestes[0]].toLowerCase()}` : 'Les bases du volley'),
        );
      }
      const poids = [3, 2, 1].slice(0, actifs.length);
      const somme = poids.reduce((x, y) => x + y, 0);
      const items: Item[] = [];
      actifs.forEach((c, i) => {
        const candidats = pool((f) => sert(f, c.sujet) > 0, { sujet: c.sujet });
        const choisis = prendre(candidats, (b * (poids[i] ?? 1)) / somme, () => `Ton chantier « ${c.titre} »`, c.id);
        if (choisis.length === 0) remarques.push(manque(c.sujet, d));
        items.push(...choisis);
      });
      return items;
    },
  };
  const sujetsChantiers = actifs.map((c) => c.sujet);
  const physique: Bloc = {
    titre: 'Physique',
    part: 0.25,
    remplir: (b) =>
      prendre(
        classer(s.fiches, cadre, base, (f) => permis(f) && (f.domaine === 'renfo' || f.domaine === 'detente'))
          // Un renfo qui sert aussi un chantier passe devant.
          .map((f, i) => ({ f, k: i - (sujetsChantiers.some((x) => f.gestes.includes(x)) ? 3 : 0) }))
          .sort((x, y) => x.k - y.k)
          .map((x) => x.f),
        b,
        (f) => {
          const geste = f.gestes.find((x) => sujetsChantiers.includes(x)) ?? f.gestes.find((x) => x !== 'physique' && x !== 'autre');
          if (f.domaine === 'detente') return geste ? `Détente et appuis, utiles pour : ${SUJET_LABELS[geste].toLowerCase()}` : 'Détente et appuis';
          return geste ? `Renfo utile pour : ${SUJET_LABELS[geste].toLowerCase()}` : 'Renfo : un corps solide frappe plus fort et se blesse moins';
        },
      ),
  };

  let blocs: Bloc[];
  if (d.but === 'avant-match') {
    blocs = [
      { ...echauffement, titre: 'Mobilité', part: 0.4 },
      {
        titre: 'Activation',
        part: 0.3,
        remplir: (b) => prendre(pool((f) => f.domaine === 'detente' && f.niveau === 'debutant'), b, () => 'Activation : réveille tes appuis avant de jouer'),
      },
      {
        titre: 'Avec ballon',
        part: 0.3,
        remplir: (b) => prendre(pool((f) => f.domaine === 'technique' && f.avecBallon), b, () => 'Premières touches de balle'),
      },
    ];
  } else if (d.but === 'recup') {
    blocs = [
      { ...calme, titre: 'Mobilité et étirements', part: 0.7 },
      {
        titre: 'Tête',
        part: 0.3,
        remplir: (b) => prendre(pool((f) => f.domaine === 'mental'), b, () => 'Récup mentale : respiration et concentration'),
      },
    ];
  } else if (d.but === 'legere') {
    blocs = [
      { ...echauffement, part: 0.2 },
      { ...travail, part: 0.6 },
      { ...calme, part: 0.2 },
    ];
  } else {
    blocs = [echauffement, travail, physique, calme];
  }

  // Chaque bloc reçoit sa part ; le bloc principal est rempli en dernier, avec le temps que les
  // autres n'ont pas pu utiliser (pas de renfo la veille d'un match, par exemple).
  const contenus = new Map<Bloc, Item[]>();
  let reste = 0;
  for (const bloc of [...blocs.filter((b) => !b.principal), ...blocs.filter((b) => b.principal)]) {
    const budget = minutes * bloc.part + (bloc.principal ? reste : 0);
    const items = bloc.remplir(Math.max(2, budget));
    if (items.length === 0) reste += budget;
    else reste += Math.max(0, budget - items.reduce((x, it) => x + (it.dureeMin ?? 0), 0));
    contenus.set(bloc, items);
  }
  const remplis = blocs.flatMap((b) => {
    const items = contenus.get(b) ?? [];
    return items.length ? [{ titre: b.titre, items }] : [];
  });
  const total = remplis.flatMap((b) => b.items).reduce((x, it) => x + (it.dureeMin ?? 0), 0);
  if (remplis.length === 0) {
    remarques.push(`Aucun exercice faisable ${LIEU_EN_CLAIR[d.lieu]} avec ton matériel : change de lieu, ou ajoute ton matériel dans ton profil.`);
  }

  return {
    date: d.date,
    lieu: d.lieu,
    but: d.but,
    titre: titreSeance(d, minutes, actifs.map((c) => c.titre)),
    blocs: remplis,
    gardeFous: g.messages,
    remarques: [...new Set(remarques)],
    minutes: total,
  };
}

function manque(sujet: Sujet, d: Demande): string {
  const aide = d.lieu === 'salle' ? '' : d.partenaire ? ' Essaie en salle.' : ' Essaie en salle, ou avec un partenaire.';
  return `Pas d’exercice faisable ${LIEU_EN_CLAIR[d.lieu]} pour « ${SUJET_LABELS[sujet]} » dans la Bibliothèque.${aide}`;
}

export function titreSeance(d: Demande, minutes: number, chantiers: string[]): string {
  const ou = LIEU_EN_CLAIR[d.lieu];
  if (d.but === 'avant-match') return 'Échauffement avant le match';
  if (d.but === 'recup') return `Récup · ${minutes} min ${ou}`;
  const quoi = chantiers.length ? chantiers.slice(0, 2).join(' et ') : d.but === 'legere' ? 'Séance légère' : 'Séance du jour';
  return `${quoi} · ${minutes} min ${ou}`;
}

/** Ce qu'il faut pour enregistrer la séance composée. */
export function seanceAEnregistrer(c: SeanceComposee, programmeId?: string) {
  return {
    date: c.date,
    titre: c.titre,
    origine: 'programme' as const,
    ...(programmeId ? { programmeId } : {}),
    lieu: c.lieu,
    blocs: c.blocs,
    statut: 'prevue' as const,
  };
}
