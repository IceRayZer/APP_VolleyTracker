import { describe, expect, it } from 'vitest';
import { decoderVecteur, encoderVecteur, normaliser } from '../../src/lib/ai/embeddings';
import { vecteursSchema } from '../../src/lib/base/catalogue';
import { lirePack, type Pack } from '../../src/lib/base/pack';
import type { FicheIA } from './consignes';
import { classerExds, classerFedb, selectionExercices } from './domaines';
import { QuotaEpuise, type GenerateurIA, type Vectoriseur } from './ia';
import { elementsDepuisInventaires, grouper, inventorier, memeSujet, type FichierInventaire } from './inventaire';
import { genererLot, type DepsLot } from './lot';
import { definirLot, titreValidation } from './lots';
import type { Chargeur, ExdsExercise, FedbExercise } from './materiaux';
import { VALIDATION, type ElementSelection } from './selection';
import { vectoriserPack } from './vecteurs';

// ---------------------------------------------------------------------------------------------
// Données de test (base complète, étape 6)

const FEDB: FedbExercise[] = [
  { id: 'Dead_Bug', name: 'Dead Bug', equipment: 'body only', category: 'strength', instructions: ['Lie on your back.'], images: ['Dead_Bug/0.jpg'] },
  { id: 'Barbell_Curl', name: 'Barbell Curl', equipment: 'barbell', category: 'strength', instructions: ['Curl.'], images: [] },
  { id: 'Band_Pull_Apart', name: 'Band Pull Apart', equipment: 'bands', category: 'strength', instructions: ['Pull.'], images: [] },
  { id: 'Box_Jump', name: 'Box Jump', equipment: 'other', category: 'plyometrics', instructions: ['Jump.'], images: [] },
  { id: 'Calf_Stretch', name: 'Calf Stretch', equipment: 'body only', category: 'stretching', instructions: ['Stretch.'], images: [] },
];
const EXDS: ExdsExercise[] = [
  { id: '0276', name: 'dead bug', equipment: 'body weight' },
  { id: '1001', name: 'lateral hop', equipment: 'body weight' },
  { id: '1002', name: 'hip mobility rotation', equipment: 'body weight' },
  { id: '1003', name: 'lever seated row', equipment: 'leverage machine' },
];

function chargeur(document: string[] = ['The forearm pass and the platform.', 'Rotation 5-1 system and serve receive.']): Chargeur {
  return {
    freeExerciseDb: async () => FEDB,
    exercisesDataset: async () => EXDS,
    document: async () => document,
    wikipedia: async (titre) => ({ titre, texte: '' }),
  };
}

function ficheIA(titre: string): FicheIA {
  return {
    titre,
    resume: 'Exercice simple pour renforcer le tronc avant de sauter au filet.',
    objectif: 'Stabiliser le tronc pour mieux transmettre la force au smash.',
    gestes: ['physique'],
    postes: [],
    niveau: 'debutant',
    lieux: ['maison', 'salle'],
    materiel: ['aucun'],
    joueursMin: 1,
    joueursMax: 1,
    avecBallon: false,
    dureeMin: 5,
    dosage: { series: 3, repetitions: '10', duree: '', repos: '45 s' },
    muscles: ['abdominaux'],
    etapes: ['Mets-toi en position de départ.', 'Fais le mouvement lentement.', 'Reviens sans à-coup.'],
    pointsCles: ['Le dos reste neutre.'],
    repereVisuel: 'Tu sens ton ventre travailler.',
    aEviter: [{ faute: 'Aller trop vite.', correction: 'Ralentis.' }],
    variantesPlusFaciles: ['Fais moins de répétitions.'],
    variantesPlusDures: ['Ajoute une pause.'],
    precautions: [],
    ajoutsHorsSource: [],
    doutesSurLaSource: [],
  };
}

function iaTest(reponse: (appel: number, prompt: string) => string | Error): GenerateurIA & { appels: number; prompts: string[] } {
  const ia = {
    modele: 'gemini-test',
    appels: 0,
    prompts: [] as string[],
    async generer(_s: string, messages: Array<{ text: string }>) {
      ia.appels += 1;
      const prompt = messages[0]?.text ?? '';
      ia.prompts.push(prompt);
      const r = reponse(ia.appels, prompt);
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return ia;
}

const el = (id: string): ElementSelection => ({ cle: id, domaine: 'renfo', type: 'exercice', sujet: 'Renfo.', materiaux: [{ kind: 'free-exercise-db', id }] });

function deps(overrides: Partial<DepsLot>): DepsLot & { packs: Pack[] } {
  const packs: Pack[] = [];
  return {
    lot: 'renfo',
    selection: [el('Dead_Bug'), el('Band_Pull_Apart')],
    chargeur: chargeur(),
    copierImage: async () => {},
    enregistrer: async (p) => {
      packs.push(structuredClone(p));
    },
    maintenant: () => new Date('2026-12-17T10:00:00Z'),
    packs,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------------------------

describe('génération par paquets', () => {
  it('rédige plusieurs exercices en un seul appel', async () => {
    const ia = iaTest(() => JSON.stringify({ fiches: [{ cle: 'Dead_Bug', ...ficheIA('Dead bug') }, { cle: 'Band_Pull_Apart', ...ficheIA('Écarté à l’élastique') }] }));
    const res = await genererLot(deps({ ia, paquet: 5, photos: 'lier' }));
    expect(ia.appels).toBe(1);
    expect(res.appels).toBe(1);
    expect(res.elements.map((e) => e.statut)).toEqual(['generee', 'generee']);
    expect(ia.prompts[0]).toContain('clé « Dead_Bug »');
    // Photos laissées à leur adresse d'origine.
    const pack = lirePack(res.pack);
    expect(pack.fiches[0]?.medias[0]).toMatchObject({ url: expect.stringMatching(/^https:\/\/raw\.githubusercontent\.com\//) });
  });

  it('refait seule une fiche absente du paquet', async () => {
    const ia = iaTest((n) => (n === 1 ? JSON.stringify({ fiches: [{ cle: 'Dead_Bug', ...ficheIA('Dead bug') }] }) : JSON.stringify(ficheIA('Écarté à l’élastique'))));
    const res = await genererLot(deps({ ia, paquet: 5 }));
    expect(ia.appels).toBe(2);
    expect(res.elements.map((e) => e.statut)).toEqual(['generee', 'generee']);
    expect(ia.prompts[1]).toContain('FICHE À RÉDIGER');
  });

  it('s’arrête proprement au quota au milieu d’un paquet', async () => {
    const ia = iaTest(() => new QuotaEpuise('quota du jour'));
    const res = await genererLot(deps({ ia, paquet: 5 }));
    expect(res.arret).toContain('quota');
    expect(res.elements.map((e) => e.statut)).toEqual(['reportee', 'reportee']);
  });

  it('s’arrête quand le temps du lancement est écoulé', async () => {
    const ia = iaTest(() => '{}');
    const res = await genererLot(deps({ ia, paquet: 5, jusqua: 0 }));
    expect(ia.appels).toBe(0);
    expect(res.arret).toContain('temps');
  });

  it('reprend une fiche déjà faite dans un autre pack sans appeler l’IA', async () => {
    const ia1 = iaTest(() => JSON.stringify(ficheIA('Dead bug')));
    const validation = await genererLot(deps({ lot: 'validation', selection: [el('Dead_Bug')], ia: ia1 }));
    const ia2 = iaTest(() => JSON.stringify(ficheIA('Écarté à l’élastique')));
    const res = await genererLot(deps({ ia: ia2, autresPacks: [validation.pack] }));
    expect(res.elements.map((e) => e.statut)).toEqual(['reprise', 'generee']);
    expect(ia2.appels).toBe(1);
    expect(lirePack(res.pack).fiches.map((f) => f.titre)).toEqual(['Dead bug', 'Écarté à l’élastique']);
  });
});

describe('exercices par domaine', () => {
  it('classe les exercices des deux bases', () => {
    expect(classerFedb(FEDB[3] as FedbExercise)).toBe('detente');
    expect(classerFedb(FEDB[4] as FedbExercise)).toBe('prevention');
    expect(classerExds(EXDS[1] as ExdsExercise)).toBe('detente');
    expect(classerExds(EXDS[2] as ExdsExercise)).toBe('prevention');
    expect(classerExds(EXDS[3] as ExdsExercise)).toBe('renfo');
  });

  it('met le jeu de validation en premier, puis le matériel simple, sans doublon entre les bases', () => {
    const s = selectionExercices(FEDB, EXDS);
    expect(s.renfo.map((e) => e.cle)).toEqual(['Dead_Bug', 'Band_Pull_Apart', 'Barbell_Curl', '1003']);
    // La fiche du jeu de validation garde exactement sa définition.
    expect(s.renfo[0]).toBe(VALIDATION.find((e) => e.cle === 'Dead_Bug'));
    expect(s.detente.map((e) => e.cle)).toEqual(['Box_Jump', '1001']);
    expect(s.prevention.map((e) => e.cle)).toEqual(['Calf_Stretch', '1002']);
  });

  it('définit les lots par domaine', async () => {
    const renfo = await definirLot('renfo', { chargeur: chargeur(), inventaires: [] });
    expect(renfo.paquet).toBe(5);
    expect(renfo.photos).toBe('lier');
    expect(renfo.selection.filter((e) => e.cle === 'Dead_Bug')).toHaveLength(1);
    const validation = await definirLot('validation', { chargeur: chargeur(), inventaires: [] });
    expect(validation.selection).toBe(VALIDATION);
    expect(validation.photos).toBe('copier');
  });
});

describe('inventaire des documents', () => {
  it('regroupe les pages par taille', () => {
    expect(grouper(['a'.repeat(6), 'b'.repeat(6), 'c'.repeat(6)], 12)).toEqual([['a'.repeat(6), 'b'.repeat(6)], ['c'.repeat(6)]]);
  });

  it('reconnaît deux titres qui parlent de la même chose', () => {
    expect(memeSujet('Le système 5-1 en réception', 'Système 5-1 en réception')).toBe(true);
    expect(memeSujet('La manchette', 'Le contre à deux')).toBe(false);
  });

  it('garde les sujets dont les mots-clés sont dans les pages, et ne relit pas un groupe déjà lu', async () => {
    const reponse = JSON.stringify({
      sujets: [
        { titre: 'Le système 5-1', domaine: 'placement', type: 'theorie', sujet: 'Comment tourne une équipe en 5-1.', motsCles: ['5-1 system', 'mot absent'] },
        { titre: 'Sujet inventé', domaine: 'mental', type: 'conseil', sujet: 'Rien.', motsCles: ['introuvable'] },
      ],
    });
    const ia = iaTest(() => reponse);
    const premier = await inventorier({ document: 'fivb-manuel', chargeur: chargeur(), ia, dejaCouverts: ['La manchette'] });
    expect(ia.appels).toBe(1);
    expect(ia.prompts[0]).toContain('- La manchette');
    const sujets = premier.fichier.groupes.flatMap((g) => g.sujets);
    expect(sujets).toHaveLength(1);
    expect(sujets[0]?.motsCles).toEqual(['5-1 system']);

    const ia2 = iaTest(() => reponse);
    const second = await inventorier({ document: 'fivb-manuel', chargeur: chargeur(), ia: ia2, existant: premier.fichier, dejaCouverts: [] });
    expect(ia2.appels).toBe(0);
    expect(second.fichier).toEqual(premier.fichier);
  });

  it('garde l’inventaire déjà fait quand le document est injoignable', async () => {
    const existant: FichierInventaire = { version: 1, document: 'mobilesport', groupes: [{ empreinte: 'x', sujets: [] }] };
    const res = await inventorier({
      document: 'mobilesport',
      chargeur: { ...chargeur(), document: async () => Promise.reject(new Error('injoignable')) },
      existant,
      dejaCouverts: [],
    });
    expect(res.indisponible).toBe('injoignable');
    expect(res.fichier).toEqual(existant);
  });

  it('fusionne un sujet présent dans deux documents et saute ceux du jeu de validation', () => {
    const sujet = (titre: string, motsCles: string[]) => ({ titre, domaine: 'placement' as const, type: 'theorie' as const, sujet: 'Détail.', motsCles });
    const inventaires: FichierInventaire[] = [
      { version: 1, document: 'fivb-manuel', groupes: [{ empreinte: 'a', sujets: [sujet('Le système 5-1', ['5-1']), sujet('Le rôle du libéro', ['libero'])] }] },
      { version: 1, document: 'mobilesport', groupes: [{ empreinte: 'b', sujets: [sujet('Système 5-1', ['système 5-1'])] }] },
    ];
    const elements = elementsDepuisInventaires(inventaires, [{ titre: 'Le libéro', domaine: 'placement' }]);
    expect(elements).toHaveLength(1);
    expect(elements[0]?.cle).toBe('placement/le-systeme-5-1');
    expect(elements[0]?.materiaux.map((m) => (m.kind === 'document' ? m.document : ''))).toEqual(['fivb-manuel', 'mobilesport']);
  });

  it('donne un titre court aux sujets du jeu de validation', () => {
    const manchette = VALIDATION.find((e) => e.cle === 'technique/manchette') as ElementSelection;
    expect(titreValidation(manchette)).toBe('La manchette');
  });
});

describe('vecteurs de sens', () => {
  it('range un vecteur en entiers sur 8 bits sans perdre sa direction', () => {
    const v = normaliser(Float32Array.from([0.5, -0.25, 0.1, 0]));
    const d = decoderVecteur(encoderVecteur(v));
    expect(Array.from(d)).toEqual([127, -63, 25, 0]);
  });

  it('ne recalcule que les fiches changées, et s’arrête au quota', async () => {
    const ia = iaTest(() => JSON.stringify({ fiches: [{ cle: 'Dead_Bug', ...ficheIA('Dead bug') }, { cle: 'Band_Pull_Apart', ...ficheIA('Écarté') }] }));
    const fiches = lirePack((await genererLot(deps({ ia, paquet: 5 }))).pack).fiches;
    let appels = 0;
    const vectoriseur: Vectoriseur = {
      modele: 'emb-test',
      dimension: 4,
      async vectoriser(textes) {
        appels += 1;
        return textes.map(() => normaliser(Float32Array.from([1, 0, 0, 0])));
      },
    };
    const premier = await vectoriserPack({ lot: 'renfo', fiches, vectoriseur });
    expect(premier.nouveaux).toBe(2);
    expect(vecteursSchema.parse(premier.fichier).vecteurs[fiches[0]?.id ?? '']?.e).toBe(fiches[0]?.empreinte);
    const second = await vectoriserPack({ lot: 'renfo', fiches, vectoriseur, existant: premier.fichier });
    expect(second.nouveaux).toBe(0);
    expect(appels).toBe(1);
    // Autre modèle : tout est à refaire ; quota : arrêt propre.
    const quota: Vectoriseur = { ...vectoriseur, modele: 'autre', vectoriser: async () => Promise.reject(new QuotaEpuise('jour')) };
    const troisieme = await vectoriserPack({ lot: 'renfo', fiches, vectoriseur: quota, existant: premier.fichier });
    expect(troisieme.arret).toContain('Quota');
    expect(Object.keys(troisieme.fichier.vecteurs)).toHaveLength(0);
  });
});
