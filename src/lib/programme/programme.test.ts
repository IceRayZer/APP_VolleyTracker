import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { lirePack } from '../base/pack';
import { chantierSchema, profilSchema, seanceSchema, type Chantier, type Fiche, type Note } from '../data/schemas';
import { db } from '../store/db';
import { chantiers as chantiersStore, programmes, seances as seancesStore } from '../store/entities';
import { basculerEcartee, basculerFavori, preferencesDe, toutesFichesUser } from '../store/ficheUser';
import { profilEnClair } from '../store/profil';
import type { Sante } from '../synthese/calcul';
import { agendaIcs, echapper } from './agenda';
import { CRITERES, etatChantier, nouveauChantier, nouvellesPriorites, progressionEnClair, propositions } from './chantiers';
import { composerSeance, gardeFous, jourDeSemaine, materielDe, type Situation } from './composer';
import { ajuster, dureeEstimee, faisable, fichesPourSujet, historiqueDe, type Cadre } from './selection';
import { avancement, composerSemaine, planifierJours, programmeDeLaSemaine, semaineAPreparer } from './semaine';
import { creerChantier, encoreDesSoucis, enregistrerSemaine, marquerResolu, noterSeance, passerEnPremier, seanceEntamee } from './store';

const PACK = lirePack(JSON.parse(readFileSync(new URL('../../../tests/e2e/fixtures/programme.json', import.meta.url), 'utf8')));
const FICHES = PACK.fiches;
const par = (titre: string): Fiche => FICHES.find((f) => f.titre === titre)!;

const TODAY = '2026-12-17'; // jeudi
const LUNDI = '2026-12-14';
const PROFIL = profilSchema.parse({ joursVolley: [1, 3], seancesPerso: 2 }); // mardi et jeudi
const SANS_PREFS = { favoris: new Set<string>(), ecartees: new Set<string>() };

function chantier(sujet: Chantier['sujet'], partiel: Partial<Chantier> = {}): Chantier {
  return chantierSchema.parse({
    id: `ch_${sujet}`,
    createdAt: new Date(2026, 11, 1).getTime(),
    updatedAt: new Date(2026, 11, 1).getTime(),
    ...nouveauChantier(sujet, { origine: 'synthese', chantiers: [] }),
    ...partiel,
  });
}

function situation(partiel: Partial<Situation> = {}): Situation {
  return { fiches: FICHES, profil: PROFIL, chantiers: [], prefs: SANS_PREFS, seances: [], sante: null, ...partiel };
}

function noteAnalysee(id: string, day: string, segments: Array<{ sujet: string; etiquette: string }>): Note {
  return {
    id,
    day,
    createdAt: 0,
    updatedAt: 0,
    kind: 'rapide',
    analysis: { segments: segments.map((s) => ({ ...s, citation: 'x', locuteur: 'moi' })) },
  } as unknown as Note;
}

const SANTE_CALME: Sante = { douleurs: [], fatigue: { actuelle: null, avant: null }, charge: { cetteSemaine: 1, moyenneAvant: 1, lourde: false } };

describe('fiches faisables', () => {
  const maison: Cadre = { lieu: 'maison', partenaire: false, materiel: ['ballon'], niveau: 'debutant' };

  it('respecte le lieu, le matériel, les joueurs et le niveau', () => {
    expect(PACK.fiches).toHaveLength(15);
    expect(faisable(par('Manchettes contre le mur'), maison)).toBe(true);
    expect(faisable(par('Réception à deux, ballon lancé'), maison)).toBe(false); // salle ou dehors, à deux
    expect(faisable(par('Réception à deux, ballon lancé'), { ...maison, lieu: 'salle', partenaire: true })).toBe(true);
    expect(faisable(par('Rotation externe à l’élastique'), maison)).toBe(false);
    expect(faisable(par('Rotation externe à l’élastique'), { ...maison, materiel: ['elastique'] })).toBe(true);
    expect(faisable(par('Pliométrie sur box'), { ...maison, lieu: 'salle', materiel: ['box'] })).toBe(false); // deux crans au-dessus
    expect(faisable(par('Passes hautes au-dessus de soi'), { ...maison, materiel: [] })).toBe(false); // pas de ballon
  });

  it('classe d’abord ce qui sert le chantier, puis les favoris, et écarte « Pas pour moi »', () => {
    const base = { prefs: SANS_PREFS, histo: historiqueDe([]), niveau: 'debutant' as const, jour: TODAY };
    const contre = fichesPourSujet(FICHES, 'contre', maison, base).map((f) => f.titre);
    expect(contre.slice(0, 3).sort()).toEqual(['Lire la passeuse en vidéo', 'Mains de contre en miroir', 'Sauts de contre face au mur']);
    const mains = par('Mains de contre en miroir');
    const sansMains = fichesPourSujet(FICHES, 'contre', maison, { ...base, prefs: { favoris: new Set(), ecartees: new Set([mains.id]) } });
    expect(sansMains).not.toContain(mains);
    const favori = fichesPourSujet(FICHES, 'contre', maison, { ...base, prefs: { favoris: new Set([par('Lire la passeuse en vidéo').id]), ecartees: new Set() } });
    expect(favori[0]?.titre).toBe('Lire la passeuse en vidéo');
  });

  it('estime la durée d’une fiche depuis son dosage', () => {
    expect(dureeEstimee(par('Mains de contre en miroir'))).toBe(5);
    // 3 × 1 min + 2 × 30 s + 1 min d'installation
    expect(dureeEstimee(par('Manchettes contre le mur'))).toBe(5);
    expect(dureeEstimee(par('Squat au poids du corps'))).toBe(5);
  });
});

describe('boucle de progression', () => {
  it('propose la variante plus facile après « Dur », plus dure après « Facile »', () => {
    const sauts = par('Sauts de contre face au mur');
    expect(ajuster(sauts, 4).note).toBe('C’était dur la dernière fois : commence par « Sans sauter, bras tendus au-dessus de la tête »');
    expect(ajuster(sauts, 2).note).toBe('Facile la dernière fois : passe à « Avec un pas chassé avant chaque saut »');
    expect(ajuster(sauts, 3)).toEqual({ dosage: sauts.dosage });
    const gainage = par('Gainage planche');
    expect(ajuster(gainage, 5)).toEqual({ dosage: { ...gainage.dosage, series: 2 }, note: 'C’était dur la dernière fois : une série de moins' });
    expect(ajuster(gainage, 1).dosage?.series).toBe(4);
  });

  it('retient le dernier ressenti de chaque exercice fait', () => {
    const s = seanceSchema.parse({
      id: 's_1',
      createdAt: 1,
      updatedAt: 1,
      date: '2026-12-10',
      titre: 'x',
      origine: 'programme',
      statut: 'faite',
      faiteLe: 10,
      blocs: [{ titre: 'b', items: [{ ficheId: 'f_a', titre: 'a', fait: true, ressenti: 4 }, { ficheId: 'f_b', titre: 'b', fait: false, ressenti: 2 }] }],
    });
    const h = historiqueDe([s]);
    expect(h.ressenti.get('f_a')).toBe(4);
    expect(h.ressenti.has('f_b')).toBe(false);
    expect(h.derniereFois.get('f_a')).toBe('2026-12-10');
  });
});

describe('séance du jour', () => {
  it('suit la structure échauffement, chantiers, physique, retour au calme, avec la raison de chaque exercice', () => {
    const c = composerSeance({ date: '2026-12-19', lieu: 'maison', minutes: 30, partenaire: false, but: 'complete' }, situation({ chantiers: [chantier('contre')], sante: SANTE_CALME }));
    expect(c.blocs.map((b) => b.titre)).toEqual(['Échauffement', 'Tes chantiers', 'Physique', 'Retour au calme']);
    expect(c.titre).toBe('Contre · 30 min à la maison');
    const travail = c.blocs[1]!.items;
    expect(travail.length).toBeGreaterThan(0);
    for (const it of travail) {
      expect(it.raison).toMatch(/^Ton chantier « Contre »/);
      expect(it.chantierId).toBe('ch_contre');
    }
    for (const it of c.blocs.flatMap((b) => b.items)) expect(it.raison).toBeTruthy();
    expect(c.minutes).toBeGreaterThanOrEqual(20);
    expect(c.minutes).toBeLessThanOrEqual(40);
    expect(c.gardeFous).toEqual([]);
    // Pas deux fois la même fiche.
    const ids = c.blocs.flatMap((b) => b.items.map((i) => i.ficheId));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('veille de volley : ni renfo ni sauts, et le dit', () => {
    // Lundi 21 : volley le mardi 22.
    const c = composerSeance({ date: '2026-12-21', lieu: 'maison', minutes: 30, partenaire: false, but: 'complete' }, situation({ chantiers: [chantier('contre')] }));
    expect(c.gardeFous).toEqual(['Tu joues demain : pas de renfo lourd ni de sauts aujourd’hui, juste de la technique et de la mobilité.']);
    const domaines = c.blocs.flatMap((b) => b.items).map((i) => FICHES.find((f) => f.id === i.ficheId)!.domaine);
    expect(domaines).not.toContain('renfo');
    expect(domaines).not.toContain('detente');
    expect(c.blocs.map((b) => b.titre)).not.toContain('Physique');
  });

  it('douleur forte ou qui revient souvent : « va voir un pro », sans sauts ni renfo', () => {
    const sante: Sante = { ...SANTE_CALME, douleurs: [{ zone: 'genou', fois: 3, intensiteMax: 6, derniere: TODAY, revient: true, voirUnPro: true, notes: [] }] };
    const g = gardeFous({ date: '2026-12-19', lieu: 'maison', minutes: 30, partenaire: false, but: 'complete' }, { profil: PROFIL, sante });
    expect([...g.interdits].sort()).toEqual(['detente', 'renfo']);
    expect(g.messages[0]).toMatch(/^Ta douleur \(genou\) est forte ou revient souvent : montre-la à un professionnel de santé/);
  });

  it('grosse semaine : séance raccourcie', () => {
    const sante: Sante = { ...SANTE_CALME, charge: { cetteSemaine: 5, moyenneAvant: 2, lourde: true } };
    const g = gardeFous({ date: '2026-12-19', lieu: 'maison', minutes: 30, partenaire: false, but: 'complete' }, { profil: PROFIL, sante });
    expect(g.facteur).toBe(0.7);
    expect(g.messages).toEqual(['Grosse semaine (5 séances contre 2 d’habitude) : séance raccourcie, sans sauts.']);
  });

  it('échauffement avant le match et récup', () => {
    const match = composerSeance({ date: '2026-12-17', lieu: 'salle', minutes: 15, partenaire: false, but: 'avant-match' }, situation());
    expect(match.titre).toBe('Échauffement avant le match');
    expect(match.blocs.map((b) => b.titre)).toEqual(['Mobilité', 'Activation', 'Avec ballon']);
    const recup = composerSeance({ date: '2026-12-18', lieu: 'maison', minutes: 10, partenaire: false, but: 'recup' }, situation());
    expect(recup.blocs.map((b) => b.titre)).toEqual(['Mobilité et étirements', 'Tête']);
  });

  it('dit quand un chantier n’a aucun exercice faisable ici', () => {
    const c = composerSeance({ date: '2026-12-19', lieu: 'maison', minutes: 20, partenaire: false, but: 'complete' }, situation({ chantiers: [chantier('service')] }));
    expect(c.remarques).toEqual(['Pas d’exercice faisable à la maison pour « Service » dans la Bibliothèque. Essaie en salle, ou avec un partenaire.']);
  });

  it('sans aucune fiche : une remarque, pas de bloc', () => {
    const c = composerSeance({ date: '2026-12-19', lieu: 'maison', minutes: 20, partenaire: false, but: 'complete' }, situation({ fiches: [] }));
    expect(c.blocs).toEqual([]);
    expect(c.remarques[0]).toMatch(/^Aucun exercice faisable à la maison/);
  });
});

describe('ma semaine', () => {
  it('place les séances perso autour des jours de volley', () => {
    expect(jourDeSemaine(LUNDI)).toBe(0);
    const jours = planifierJours(LUNDI, LUNDI, PROFIL);
    expect(jours.map((j) => (j.type === 'perso' ? j.but : j.type))).toEqual(['repos', 'volley', 'repos', 'volley', 'recup', 'repos', 'complete']);
  });

  it('ne planifie rien sur les jours passés ni sur un jour déjà pris', () => {
    const jours = planifierJours(LUNDI, TODAY, PROFIL);
    expect(jours.filter((j) => j.date < TODAY).every((j) => j.type !== 'perso')).toBe(true);
    expect(jours.filter((j) => j.type === 'perso').map((j) => j.date)).toEqual(['2026-12-18', '2026-12-20']);
    const pris = planifierJours(LUNDI, TODAY, PROFIL, new Set(['2026-12-18']));
    expect(pris.filter((j) => j.type === 'perso').map((j) => j.date)).toEqual(['2026-12-20']); // pas collé au vendredi
  });

  it('sans jour de volley : séances complètes, le plus espacées possible', () => {
    const jours = planifierJours(LUNDI, LUNDI, profilSchema.parse({ seancesPerso: 3 }));
    expect(jours.filter((j) => j.type === 'perso').map((j) => j.index)).toEqual([0, 3, 6]);
    expect(jours.filter((j) => j.type === 'perso').every((j) => j.but === 'complete')).toBe(true);
  });

  it('résume la semaine et explique les ajustements', () => {
    const c = composerSemaine(LUNDI, LUNDI, situation({ chantiers: [chantier('contre')] }));
    expect(c.programme.titre).toBe('Semaine du 14 décembre');
    expect(c.seances.map((s) => s.date)).toEqual(['2026-12-18', '2026-12-20']);
    expect(c.programme.resume).toBe('2 jours de volley et 2 séances perso (' + c.seances.map((s) => `${s.minutes} min`).join(', ') + '), centrée sur : contre.');
    expect(semaineAPreparer('2026-12-19', LUNDI)).toBe('2026-12-21');
    expect(semaineAPreparer(TODAY, LUNDI)).toBe(LUNDI);
  });
});

describe('chantiers', () => {
  it('propose les sujets à travailler qui n’ont pas de chantier', () => {
    expect(propositions({ aTravailler: ['contre', 'reception', 'autre'] }, [chantier('contre')])).toEqual(['reception']);
    expect(nouveauChantier('reception', { origine: 'synthese', chantiers: [chantier('contre')] })).toMatchObject({
      titre: 'Réception',
      priorite: 2,
      critere: CRITERES.reception,
    });
    const ordre = nouvellesPriorites([chantier('contre'), chantier('reception', { id: 'ch_r', priorite: 2 })], 'ch_r');
    expect([...ordre]).toEqual([
      ['ch_r', 1],
      ['ch_contre', 2],
    ]);
  });

  it('mesure la progression et pose la question au bout de 14 jours sans difficulté', () => {
    const c = chantier('contre');
    const notes = [
      noteAnalysee('n1', '2026-11-25', [{ sujet: 'contre', etiquette: 'negatif' }, { sujet: 'contre', etiquette: 'lacune' }]),
      noteAnalysee('n2', '2026-12-01', [{ sujet: 'contre', etiquette: 'a-travailler' }]),
      noteAnalysee('n3', '2026-12-10', [{ sujet: 'contre', etiquette: 'positif' }]),
    ];
    const e = etatChantier(c, notes, [], TODAY);
    expect(e).toMatchObject({ depuisJours: 16, difficultesRecentes: 0, difficultesAvant: 3, reussitesRecentes: 1, derniereDifficulte: '2026-12-01', aVerifier: true });
    expect(progressionEnClair(e)).toBe('Difficultés notées : 3 les 2 semaines d’avant, 0 ces 2 dernières · pas encore d’exercice fait.');
    // « Oui, encore » il y a 3 jours : pas de nouvelle question avant 7 jours.
    expect(etatChantier({ ...c, verifieLe: new Date(2026, 11, 14).getTime() }, notes, [], TODAY).aVerifier).toBe(false);
    // Une difficulté récente : pas de question.
    const recente = [...notes, noteAnalysee('n4', '2026-12-15', [{ sujet: 'contre', etiquette: 'negatif' }])];
    expect(etatChantier(c, recente, [], TODAY).aVerifier).toBe(false);
  });
});

describe('profil', () => {
  it('suppose un ballon tant que le matériel n’est pas rempli', () => {
    expect(profilSchema.parse({}).materiel).toBeUndefined();
    expect(materielDe(profilSchema.parse({}))).toEqual(['ballon']);
    expect(materielDe(profilSchema.parse({ materiel: [] }))).toEqual([]);
  });

  it('dit les jours de volley et les séances perso à l’IA', () => {
    expect(profilEnClair(PROFIL)).toContain('joue au volley le mardi, le jeudi, veut 2 séance(s) perso par semaine en plus');
  });
});

describe('enregistrement', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('enregistre la semaine, puis la refait en gardant les séances commencées', async () => {
    const s = situation({ chantiers: [chantier('contre')] });
    const premiere = await enregistrerSemaine(composerSemaine(LUNDI, LUNDI, s));
    expect(premiere.seances).toHaveLength(2);
    const toutes = await seancesStore.all();
    expect(toutes.every((x) => x.programmeId === premiere.id && x.origine === 'programme')).toBe(true);
    expect(programmeDeLaSemaine(await programmes.all(), LUNDI)?.id).toBe(premiere.id);

    // La première séance est faite, puis notée « Dur ».
    const faite = toutes.find((x) => x.date === '2026-12-18')!;
    await seancesStore.update(faite.id, (x) => ({ ...x, statut: 'faite', faiteLe: Date.now(), blocs: x.blocs.map((b) => ({ ...b, items: b.items.map((i) => ({ ...i, fait: true })) })) }));
    const notee = await noterSeance(faite.id, 4);
    expect(notee.blocs.flatMap((b) => b.items).every((i) => i.ressenti === 4)).toBe(true);
    expect(avancement(premiere, await seancesStore.all())).toEqual({ faites: 1, total: 2 });

    const apres = await seancesStore.all();
    const gardees = apres.filter((x) => premiere.seances.includes(x.id) && seanceEntamee(x));
    const refaite = await enregistrerSemaine(composerSemaine(LUNDI, '2026-12-15', { ...s, seances: apres }, { precedent: premiere, occupes: new Set(gardees.map((g) => g.date)) }), {
      remplacer: premiere,
      gardees,
    });
    expect(refaite.seances).toContain(faite.id);
    expect(programmeDeLaSemaine(await programmes.all(), LUNDI)?.id).toBe(refaite.id);
    const restantes = await seancesStore.all();
    expect(restantes.filter((x) => refaite.seances.includes(x.id))).toHaveLength(refaite.seances.length);
    expect(restantes.some((x) => x.programmeId === premiere.id)).toBe(false);
  });

  it('crée un chantier une seule fois, le passe en n°1, puis le résout', async () => {
    const a = await creerChantier('contre', { origine: 'synthese' });
    const encore = await creerChantier('contre', { origine: 'moi' });
    expect(encore.id).toBe(a.id);
    const b = await creerChantier('reception', { origine: 'moi' });
    expect(b.priorite).toBe(2);
    await passerEnPremier(b.id);
    expect((await chantiersStore.get(b.id))?.priorite).toBe(1);
    expect((await chantiersStore.get(a.id))?.priorite).toBe(2);
    expect((await encoreDesSoucis(a.id)).verifieLe).toBeTypeOf('number');
    const r = await marquerResolu(a.id);
    expect(r.statut).toBe('resolu');
    expect(r.resoluLe).toBeTypeOf('number');
  });

  it('favoris et « Pas pour moi » s’excluent', async () => {
    const f = par('Gainage planche');
    await basculerFavori(f, true);
    let prefs = preferencesDe(await toutesFichesUser());
    expect(prefs.favoris.has(f.id)).toBe(true);
    expect(prefs.listeFavoris[0]?.copie?.titre).toBe('Gainage planche');
    await basculerEcartee(f, true);
    prefs = preferencesDe(await toutesFichesUser());
    expect(prefs.favoris.has(f.id)).toBe(false);
    expect(prefs.ecartees.has(f.id)).toBe(true);
    await basculerFavori(f, true);
    prefs = preferencesDe(await toutesFichesUser());
    expect(prefs.ecartees.has(f.id)).toBe(false);
  });
});

describe('agenda', () => {
  it('écrit un fichier calendrier avec un rappel 15 minutes avant', () => {
    const s = seanceSchema.parse({
      id: 's_agenda',
      createdAt: 1,
      updatedAt: 1,
      date: '2026-12-18',
      titre: 'Contre · 25 min à la maison',
      origine: 'programme',
      statut: 'prevue',
      blocs: [{ titre: 'b', items: [{ ficheId: 'f_a', titre: 'Sauts de contre, face au mur', dureeMin: 25, raison: 'Ton chantier « Contre »', fait: false }] }],
    });
    const ics = agendaIcs([s, { ...s, id: 's_faite', statut: 'faite' }], { heure: '18:30', maintenant: Date.UTC(2026, 11, 14, 8, 0, 0), urlApp: 'https://exemple.test/app/' });
    const lignes = ics.split('\r\n');
    expect(lignes[0]).toBe('BEGIN:VCALENDAR');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(lignes).toContain('DTSTART:20261218T183000');
    expect(lignes).toContain('DURATION:PT25M');
    expect(lignes).toContain('DTSTAMP:20261214T080000Z');
    expect(lignes).toContain('TRIGGER:-PT15M');
    expect(ics).toContain('SUMMARY:Volley : Contre · 25 min à la maison');
    expect(ics).toContain('Sauts de contre\\, face au mur');
    for (const l of lignes) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(echapper('a;b,c\nd\\')).toBe('a\\;b\\,c\\nd\\\\');
  });
});
