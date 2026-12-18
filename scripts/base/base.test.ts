import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AIError } from '../../src/lib/ai/errors';
import type { AIProvider } from '../../src/lib/ai/types';
import { lirePack, type Pack } from '../../src/lib/base/pack';
import { DOMAINES, ficheSchema, type Fiche } from '../../src/lib/data/schemas';
import { ficheId } from '../../src/lib/data/ids';
import { CONSIGNES_VERSION, construirePrompt, ficheIASchema, type FicheIA } from './consignes';
import { controlerFiche, controlerPack } from './controle';
import { clesDeNom, memeExercice, trouverJumeau } from './dedup';
import { ErreurBloquante, QuotaEpuise, choisirModele, creerGenerateurGemini, type GenerateurIA } from './ia';
import { genererLot, idElement, type DepsLot } from './lot';
import { creerChargeur, materiauFedb, type Chargeur, type ExdsExercise, type FedbExercise, type Materiau } from './materiaux';
import { rapportABlanc, rapportMarkdown } from './rapport';
import { VALIDATION, type ElementSelection } from './selection';
import { DOCUMENTS_INVENTAIRE } from './inventaire';
import { DOCUMENTS, SOURCES } from './sources';
import { decouper, extraits, plier, plusLongueCopie, score, texteDepuisBalises, texteDepuisCsv } from './texte';

// ---------------------------------------------------------------------------------------------
// Données de test

const FEDB: FedbExercise[] = [
  {
    id: 'Dead_Bug',
    name: 'Dead Bug',
    level: 'beginner',
    equipment: 'body only',
    primaryMuscles: ['abdominals'],
    instructions: ['Begin lying on your back.', 'Extend one leg.'],
    category: 'strength',
    images: ['Dead_Bug/0.jpg', 'Dead_Bug/1.jpg'],
  },
  { id: 'Plank', name: 'Plank', level: 'beginner', instructions: ['Hold.'], images: ['Plank/0.jpg'] },
];
const EXDS: ExdsExercise[] = [
  { id: '0276', name: 'dead bug', equipment: 'body weight', instruction_steps: { fr: ['Allonge-toi sur le dos.'] } },
  { id: '9999', name: 'jumping jack', instruction_steps: { en: ['Jump.'] } },
];
const MANUEL = [
  'Chapter VI. The forearm pass is the basic technique for receiving the serve. Keep the platform stable and angled toward the target.',
  'Chapter X. Physical conditioning for adults.',
];

function chargeurTest(overrides: Partial<Chargeur> = {}): Chargeur {
  return {
    freeExerciseDb: async () => FEDB,
    exercisesDataset: async () => EXDS,
    document: async () => MANUEL,
    wikipedia: async (titre) => ({ titre, texte: 'La manchette sert à recevoir le service.' }),
    ...overrides,
  };
}

function ficheIA(overrides: Partial<FicheIA> = {}): FicheIA {
  return {
    titre: 'Dead bug',
    resume: 'Gainage sur le dos qui apprend à garder le bas du dos plaqué pendant que les membres bougent.',
    objectif: 'Stabiliser le tronc pour mieux transmettre la force au smash.',
    gestes: ['physique', 'attaque'],
    postes: [],
    niveau: 'debutant',
    lieux: ['maison', 'salle'],
    materiel: ['aucun'],
    joueursMin: 1,
    joueursMax: 1,
    avecBallon: false,
    dureeMin: 5,
    dosage: { series: 3, repetitions: '8 par côté', duree: '', repos: '45 s' },
    muscles: ['Abdominaux', 'obliques'],
    etapes: ['Allonge-toi sur le dos, bras tendus vers le plafond.', 'Monte les genoux à 90 degrés.', 'Descends un bras et la jambe opposée sans décoller le bas du dos.'],
    pointsCles: ['Le bas du dos reste collé au sol.'],
    repereVisuel: 'Tu sens ton bas du dos appuyer contre le sol du début à la fin.',
    aEviter: [{ faute: 'Le dos se cambre.', correction: 'Réduis l’amplitude.' }],
    variantesPlusFaciles: ['Bouge seulement les jambes.'],
    variantesPlusDures: ['Tiens un ballon entre les mains et le genou opposé.'],
    precautions: [],
    ajoutsHorsSource: ['Le lien avec le smash.'],
    doutesSurLaSource: [],
    ...overrides,
  };
}

function iaTest(reponses: Array<string | Error>): GenerateurIA & { appels: number } {
  const ia = {
    modele: 'gemini-test',
    appels: 0,
    async generer() {
      const next = reponses[Math.min(ia.appels, reponses.length - 1)];
      ia.appels += 1;
      if (next instanceof Error) throw next;
      return next ?? '';
    },
  };
  return ia;
}

const DEAD_BUG: ElementSelection = {
  cle: 'Dead_Bug',
  domaine: 'renfo',
  type: 'exercice',
  sujet: 'Exercice de renforcement.',
  materiaux: [{ kind: 'free-exercise-db', id: 'Dead_Bug' }],
};
const MANCHETTE: ElementSelection = {
  cle: 'technique/manchette',
  domaine: 'technique',
  type: 'conseil',
  sujet: 'La manchette.',
  materiaux: [{ kind: 'document', document: 'fivb-manuel', motsCles: ['forearm pass', 'platform'] }],
};

function depsTest(overrides: Partial<DepsLot> = {}): DepsLot & { images: string[]; enregistrements: Pack[] } {
  const images: string[] = [];
  const enregistrements: Pack[] = [];
  return {
    lot: 'validation',
    selection: [DEAD_BUG],
    chargeur: chargeurTest(),
    copierImage: async (_url, fichier) => {
      images.push(fichier);
    },
    enregistrer: async (pack) => {
      enregistrements.push(structuredClone(pack));
    },
    maintenant: () => new Date('2026-12-17T10:00:00Z'),
    images,
    enregistrements,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------------------------

describe('texte des sources', () => {
  it('plie les accents, la casse et la ponctuation', () => {
    expect(plier('Réception : l’épaule !')).toBe('reception l epaule');
  });

  it('lit le texte d’une page HTML sans scripts ni menus', () => {
    const html = '<html><head><title>x</title></head><body><nav>Menu</nav><p>La passe&nbsp;haute.</p><script>alert(1)</script><p>Le contre &amp; la défense.</p></body></html>';
    expect(texteDepuisBalises(html)).toBe('La passe haute.\n\nLe contre & la défense.');
  });

  it('découpe sans couper un paragraphe', () => {
    const morceaux = decouper(['a'.repeat(600), 'b'.repeat(600), 'c'.repeat(600)].join('\n\n'), 1300);
    expect(morceaux).toHaveLength(2);
    expect(morceaux[0]).toContain('b');
    expect(morceaux[1]).toBe('c'.repeat(600));
  });

  it('compte un mot-clé court seulement comme mot entier', () => {
    expect(score('The set and the setter settle', ['set'])).toBe(1);
    expect(score('Le passeur fait une passe', ['passe'])).toBe(2);
  });

  it('garde les passages les plus utiles, dans l’ordre du document et dans le budget', () => {
    const morceaux = ['rien ici', 'block block', 'un block', 'encore rien', 'block block block'];
    expect(extraits(morceaux, ['block'], 100)).toEqual(['block block', 'un block', 'block block block']);
    expect(extraits(morceaux, ['block'], 30)).toEqual(['block block', 'block block block']);
    expect(extraits(morceaux, ['smash'])).toEqual([]);
  });

  it('repère la plus longue suite de mots recopiée', () => {
    const source = 'Le joueur doit garder les bras tendus et serrés pour former un plateau stable vers la cible.';
    expect(plusLongueCopie('Astuce : garder les bras tendus et serrés pour former un plateau stable, toujours.', source).mots).toBe(11);
    expect(plusLongueCopie('Tends les bras et vise la cible avec un plateau bien stable.', source).mots).toBe(0);
  });
});

describe('dédoublonnage', () => {
  it('reconnaît le même exercice malgré l’écriture', () => {
    expect(memeExercice('Dead Bug', 'dead bug')).toBe(true);
    expect(memeExercice('Pushups', 'push-up')).toBe(true);
    expect(memeExercice('Freehand Jump Squat', 'jump squat')).toBe(true);
    expect(memeExercice('Calf Stretch Hands Against Wall', 'calf stretch with hands against wall')).toBe(true);
  });

  it('ne fusionne pas deux exercices différents', () => {
    expect(memeExercice('Bodyweight Squat', 'jump squat')).toBe(false);
    expect(memeExercice('Lateral Bound', 'Lateral Cone Hops')).toBe(false);
    expect(clesDeNom('Bodyweight').mots).toBe('');
    expect(memeExercice('Bodyweight', 'Freehand')).toBe(false);
  });

  it('ne choisit pas entre deux candidats', () => {
    const noms = ['dead bug', 'Dead Bugs'];
    expect(trouverJumeau('Dead Bug', noms, (n) => n)).toBeUndefined();
    expect(trouverJumeau('Dead Bug', ['dead bug', 'plank'], (n) => n)).toBe('dead bug');
  });
});

async function ficheValide(overrides: Partial<FicheIA> = {}, materiaux: Materiau[] = [materiauFedb(FEDB[0] as FedbExercise)]): Promise<Fiche> {
  const { versFiche } = await import('./fiche');
  return ficheSchema.parse(
    versFiche(ficheIA(overrides), { id: 'f_test', alias: [], element: DEAD_BUG, materiaux, medias: [], empreinte: 'x', verifiee: false }),
  );
}

describe('contrôle automatique', () => {
  it('laisse passer une fiche correcte', async () => {
    const fiche = await ficheValide();
    expect(controlerFiche(fiche, [materiauFedb(FEDB[0] as FedbExercise)])).toEqual({ erreurs: [], avertissements: [] });
  });

  it('refuse une fiche sans assez d’étapes ni point clé', async () => {
    const fiche = await ficheValide({ etapes: ['Une seule étape.'], pointsCles: [] });
    expect(controlerFiche(fiche, []).erreurs).toEqual(['Il faut au moins 3 étapes (il y en a 1).', 'Il faut au moins un point clé.']);
  });

  it('signale les anglicismes et l’anglais oublié', async () => {
    const fiche = await ficheValide({ resume: 'Fais un bump propre with the arms.', etapes: ['Le libero recule.', 'Attaque le spike.', 'Repos.'] });
    const { avertissements } = controlerFiche(fiche, []);
    expect(avertissements).toContain('Mot à remplacer : « bump » (attendu : manchette).');
    expect(avertissements).toContain('Mot à remplacer : « spike » (attendu : attaque ou smash).');
    expect(avertissements).toContain('Mot à remplacer : « libero » (attendu : libéro (avec l’accent)).');
    expect(avertissements.some((a) => a.startsWith('Passage peut-être resté en anglais'))).toBe(true);
  });

  it('signale un chiffre qui ne vient d’aucune source', async () => {
    const fiche = await ficheValide({ resume: 'Cet exercice réduit les blessures de 40 % en 6 semaines.' });
    const { avertissements } = controlerFiche(fiche, [materiauFedb(FEDB[0] as FedbExercise)]);
    expect(avertissements).toContain('Chiffre absent des sources : « 40 % ».');
    expect(avertissements).toContain('Chiffre absent des sources : « 6 semaines ».');
  });

  it('refuse une copie d’un document protégé, pas d’une source libre', async () => {
    const texte = 'Keep the platform stable and angled toward the target while you move your feet under the ball every time.';
    const protege: Materiau = { ...materiauFedb(FEDB[0] as FedbExercise), libre: false, titre: 'Manuel', texte, source: 'fivb-manuel' };
    const fiche = await ficheValide({ etapes: [texte, 'Deux.', 'Trois.'] });
    expect(controlerFiche(fiche, [protege]).erreurs[0]).toMatch(/^19 mots recopiés tels quels de « Manuel »/);
    expect(controlerFiche(fiche, [{ ...protege, libre: true }]).erreurs).toEqual([]);
  });

  it('exige l’attribution des licences qui la demandent', async () => {
    const fiche = await ficheValide();
    const sansAttribution = { ...fiche, sources: [{ id: 'wikipedia-fr', originalId: 'Volley-ball', licence: 'CC BY-SA 4.0' }] };
    expect(controlerFiche(sansAttribution, []).erreurs).toEqual(['Attribution obligatoire manquante pour wikipedia-fr.']);
  });

  it('repère un identifiant en double dans le pack', async () => {
    const a = await ficheValide();
    const b = { ...a, titre: 'Autre', id: 'f_autre', alias: ['f_test'] };
    expect(controlerPack([a, b])).toEqual(['Identifiant f_test en double : « Dead bug » et « Autre ».']);
    expect(controlerPack([a])).toEqual([]);
  });
});

describe('fiche produite', () => {
  it('nettoie le matériel, le ballon et les joueurs', async () => {
    const fiche = await ficheValide({ materiel: ['aucun', 'mur'], avecBallon: true, joueursMin: 0, joueursMax: 0, dureeMin: 0 });
    expect(fiche.materiel).toEqual(['mur', 'ballon']);
    expect(fiche.avecBallon).toBe(true);
    expect(fiche.joueurs).toEqual({ min: 1 });
    expect(fiche.dureeMin).toBeUndefined();
    expect(fiche.muscles).toEqual(['abdominaux', 'obliques']);
  });

  it('cite la source avec sa licence et son attribution', async () => {
    const fiche = await ficheValide();
    expect(fiche.sources).toEqual([
      expect.objectContaining({ id: 'free-exercise-db', originalId: 'Dead_Bug', licence: 'Unlicense (domaine public)' }),
    ]);
    expect(fiche.verification).toBe('generee');
  });
});

describe('génération d’un lot', () => {
  it('fait la fiche, fusionne le doublon et copie les photos', async () => {
    const ia = iaTest([JSON.stringify(ficheIA())]);
    const deps = depsTest({ ia });
    const res = await genererLot(deps);

    expect(ia.appels).toBe(1);
    expect(res.elements[0]).toMatchObject({ statut: 'generee', titre: 'Dead bug', fusion: ['dead bug (exercises-dataset)'] });
    const fiche = res.pack.fiches[0] as Fiche;
    expect(fiche.id).toBe(await ficheId('free-exercise-db', 'Dead_Bug'));
    expect(fiche.alias).toEqual([await ficheId('exercises-dataset', '0276')]);
    expect(fiche.sources.map((s) => s.id)).toEqual(['free-exercise-db', 'exercises-dataset']);
    expect(fiche.medias).toEqual([
      { kind: 'image', url: `base/medias/${fiche.id}-0.jpg`, attribution: 'Photo : Free Exercise DB, domaine public' },
      { kind: 'image', url: `base/medias/${fiche.id}-1.jpg`, attribution: 'Photo : Free Exercise DB, domaine public' },
    ]);
    expect(deps.images).toEqual([`${fiche.id}-0.jpg`, `${fiche.id}-1.jpg`]);
    expect(res.pack.revue[fiche.id]).toMatchObject({ ajouts: ['Le lien avec le smash.'], modele: 'gemini-test', consignes: CONSIGNES_VERSION });
    expect(deps.enregistrements.length).toBeGreaterThanOrEqual(1);

    const lu = lirePack(JSON.parse(JSON.stringify(res.pack)));
    expect(lu.fiches).toHaveLength(1);
    expect(lu.ecartees).toBe(0);
  });

  it('ne refait pas une fiche dont rien n’a changé', async () => {
    const premier = await genererLot(depsTest({ ia: iaTest([JSON.stringify(ficheIA())]) }));
    const ia = iaTest([JSON.stringify(ficheIA({ titre: 'Autre titre' }))]);
    const second = await genererLot(depsTest({ ia, packExistant: premier.pack }));
    expect(ia.appels).toBe(0);
    expect(second.elements[0]?.statut).toBe('inchangee');
    expect((second.pack.fiches[0] as Fiche).titre).toBe('Dead bug');

    const force = await genererLot(depsTest({ ia, packExistant: premier.pack, forcer: true }));
    expect(ia.appels).toBe(1);
    expect((force.pack.fiches[0] as Fiche).titre).toBe('Autre titre');
  });

  it('marque vérifiée une fiche relue dont le contenu n’a pas bougé', async () => {
    const premier = await genererLot(depsTest({ ia: iaTest([JSON.stringify(ficheIA())]) }));
    const fiche = premier.pack.fiches[0] as Fiche;
    const second = await genererLot(depsTest({ packExistant: premier.pack, verifiees: { [fiche.id]: { empreinte: fiche.empreinte ?? '' } } }));
    expect((second.pack.fiches[0] as Fiche).verification).toBe('verifiee');
  });

  it('redemande une fois avec la liste des erreurs, puis accepte', async () => {
    const ia = iaTest(['pas du json', JSON.stringify(ficheIA())]);
    const res = await genererLot(depsTest({ ia }));
    expect(ia.appels).toBe(2);
    expect(res.elements[0]?.statut).toBe('generee');
  });

  it('refuse après deux réponses fausses et le dit dans le rapport', async () => {
    const ia = iaTest([JSON.stringify(ficheIA({ etapes: [] }))]);
    const res = await genererLot(depsTest({ ia }));
    expect(ia.appels).toBe(2);
    expect(res.elements[0]).toMatchObject({ statut: 'refusee', erreurs: ['Il faut au moins 3 étapes (il y en a 0).'] });
    expect(res.pack.fiches).toEqual([]);
    expect(rapportMarkdown(res)).toContain('## Refusées ou impossibles');
  });

  it('refuse une fiche qui recopie un document protégé', async () => {
    const copie = 'The forearm pass is the basic technique for receiving the serve. Keep the platform stable and angled toward the target.';
    const ia = iaTest([JSON.stringify(ficheIA({ etapes: [copie, 'Deux.', 'Trois.'] }))]);
    const res = await genererLot(depsTest({ ia, selection: [MANCHETTE] }));
    expect(res.elements[0]?.statut).toBe('refusee');
    expect(res.elements[0]?.erreurs[0]).toMatch(/mots recopiés tels quels/);
  });

  it('s’arrête proprement au quota du jour et garde ce qui est fait', async () => {
    const ia = iaTest([JSON.stringify(ficheIA()), new QuotaEpuise('quota du jour')]);
    const deps = depsTest({ ia, selection: [DEAD_BUG, MANCHETTE, { ...DEAD_BUG, cle: 'Plank', materiaux: [{ kind: 'free-exercise-db', id: 'Plank' }] }] });
    const res = await genererLot(deps);
    expect(res.arret).toMatch(/quota du jour/);
    expect(res.elements.map((e) => e.statut)).toEqual(['generee', 'reportee', 'reportee']);
    expect(res.pack.fiches).toHaveLength(1);
    expect(ia.appels).toBe(2);
  });

  it('respecte le nombre maximal de fiches par lancement', async () => {
    const ia = iaTest([JSON.stringify(ficheIA())]);
    const res = await genererLot(depsTest({ ia, max: 1, selection: [DEAD_BUG, MANCHETTE] }));
    expect(res.elements.map((e) => e.statut)).toEqual(['generee', 'reportee']);
  });

  it('ne régénère que les éléments demandés', async () => {
    const ia = iaTest([JSON.stringify(ficheIA())]);
    const res = await genererLot(depsTest({ ia, seulement: new Set(['technique/manchette']), selection: [DEAD_BUG, MANCHETTE] }));
    expect(res.elements.map((e) => e.statut)).toEqual(['reportee', 'generee']);
  });

  it('fait la fiche avec les sources restantes, ou la signale sans source', async () => {
    const chargeur = chargeurTest({
      document: async () => {
        throw new Error('Téléchargement impossible (403)');
      },
    });
    const ia = iaTest([JSON.stringify(ficheIA())]);
    const res = await genererLot(depsTest({ ia, chargeur, selection: [MANCHETTE, { ...MANCHETTE, cle: 'technique/x', materiaux: [...MANCHETTE.materiaux, { kind: 'wikipedia', titre: 'Volley-ball', motsCles: ['manchette'] }] }] }));
    expect(res.elements.map((e) => e.statut)).toEqual(['sans-materiau', 'generee']);
    expect(res.elements[1]?.indisponibles).toEqual(['Téléchargement impossible (403)']);
    expect((res.pack.fiches[0] as Fiche).sources[0]).toMatchObject({ id: 'wikipedia-fr', attribution: 'Contributeurs de Wikipédia, article « Volley-ball », CC BY-SA 4.0' });
  });

  it('à blanc : rassemble les sources sans appeler l’IA ni écrire', async () => {
    const deps = depsTest({ selection: [DEAD_BUG, MANCHETTE] });
    const res = await genererLot(deps);
    expect(res.elements.map((e) => e.statut)).toEqual(['a-blanc', 'a-blanc']);
    expect(res.elements[0]?.caracteres).toBeGreaterThan(1000);
    expect(deps.enregistrements).toEqual([]);
    const rapport = rapportABlanc(res);
    expect(rapport).toMatch(/\| Dead_Bug \| free-exercise-db \(\d+ car\.\), exercises-dataset \(\d+ car\.\) \|/);
    expect(rapport).toContain('2 éléments sur 2 ont au moins une source.');
    // Aucun extrait de document dans ce rapport public.
    expect(rapport).not.toContain('forearm pass');
  });

  it('arrête tout sur une clé refusée', async () => {
    const ia = iaTest([new ErreurBloquante('La clé GEMINI_API_KEY est refusée par Google.')]);
    await expect(genererLot(depsTest({ ia }))).rejects.toThrow('refusée');
  });
});

describe('consignes', () => {
  it('marque les droits de chaque document dans la demande', () => {
    const libre = materiauFedb(FEDB[0] as FedbExercise);
    const protege: Materiau = { ...libre, libre: false, titre: 'Manuel FIVB', licence: 'Synthèse originale', nom: undefined };
    const prompt = construirePrompt(MANCHETTE, [libre, protege]);
    expect(prompt).toContain('Droits : REPRISE AUTORISÉE (Unlicense (domaine public))');
    expect(prompt).toContain('Droits : SYNTHÈSE SEULEMENT (Synthèse originale)');
    expect(prompt).toContain('Sujet : La manchette.');
  });

  it('a un schéma de réponse sans champ facultatif', () => {
    const shape = ficheIASchema.shape;
    for (const [key, value] of Object.entries(shape)) expect(value.safeParse(undefined).success, key).toBe(false);
  });
});

describe('sélection du jeu de validation', () => {
  it('contient 30 à 50 éléments uniques couvrant les six domaines', async () => {
    expect(VALIDATION.length).toBeGreaterThanOrEqual(30);
    expect(VALIDATION.length).toBeLessThanOrEqual(50);
    expect(new Set(VALIDATION.map((e) => e.cle)).size).toBe(VALIDATION.length);
    expect(new Set(VALIDATION.map((e) => e.domaine))).toEqual(new Set(DOMAINES));
    const ids = await Promise.all(VALIDATION.map(idElement));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ne cite que des documents connus, avec des mots-clés', () => {
    for (const e of VALIDATION) {
      expect(e.materiaux.length, e.cle).toBeGreaterThan(0);
      for (const m of e.materiaux) {
        if (m.kind === 'document') {
          expect(Object.keys(DOCUMENTS)).toContain(m.document);
          expect(m.motsCles.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('IA du script', () => {
  function providerTest(generate: AIProvider['generate'], models = ['gemini-2.5-flash', 'gemini-3.5-flash']): AIProvider {
    return { id: 'gemini', label: 'test', generate, listModels: async () => models };
  }

  it('choisit le premier modèle préféré disponible, ou celui imposé', async () => {
    const provider = providerTest(async () => '');
    expect(await choisirModele('k', undefined, provider)).toBe('gemini-3.5-flash');
    expect(await choisirModele('k', 'gemini-x', provider)).toBe('gemini-x');
  });

  it('espace les appels et réessaie un quota par minute', async () => {
    let t = 0;
    const pauses: number[] = [];
    const generate = vi
      .fn<AIProvider['generate']>()
      .mockRejectedValueOnce(new AIError('quota', { retryAfterMs: 30_000 }))
      .mockResolvedValue('{}');
    const ia = await creerGenerateurGemini({
      key: 'k',
      provider: providerTest(generate),
      now: () => t,
      pause: async (ms) => {
        pauses.push(ms);
        t += ms;
      },
    });
    expect(await ia.generer('s', [{ role: 'user', text: 'x' }], {})).toBe('{}');
    expect(await ia.generer('s', [{ role: 'user', text: 'y' }], {})).toBe('{}');
    expect(pauses).toEqual([31_000, 7000]);
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it('s’arrête au quota du jour et bloque sur une clé refusée', async () => {
    const pause = async () => {};
    const quota = await creerGenerateurGemini({
      key: 'k',
      pause,
      provider: providerTest(async () => {
        throw new AIError('quota', { retryAfterMs: 5 * 3600_000 });
      }),
    });
    await expect(quota.generer('s', [], {})).rejects.toBeInstanceOf(QuotaEpuise);
    const auth = await creerGenerateurGemini({
      key: 'k',
      pause,
      provider: providerTest(async () => {
        throw new AIError('auth');
      }),
    });
    await expect(auth.generer('s', [], {})).rejects.toBeInstanceOf(ErreurBloquante);
  });
});

describe('documents inventoriés', () => {
  it('sont tous connus, téléchargeables, avec leurs droits', () => {
    expect(new Set(DOCUMENTS_INVENTAIRE).size).toBe(DOCUMENTS_INVENTAIRE.length);
    for (const id of DOCUMENTS_INVENTAIRE) {
      const doc = DOCUMENTS[id];
      expect(doc.telechargement.length, id).toBeGreaterThan(0);
      for (const url of doc.telechargement) expect(url, id).toMatch(/^https:\/\//);
      const source = SOURCES[doc.source];
      expect(source.licence, id).toBeTruthy();
      // Une source libre dit qui citer ; une source protégée n'est que résumée.
      if (source.libre) expect(source.attribution, id).toBeTruthy();
      else expect(source.licence, id).toMatch(/^Synthèse originale/);
    }
  });

  it('les documents de la FFVolley et les exercices de Let’s Talk Volleyball ne sont que résumés, l’étude libre est reprise avec attribution', () => {
    for (const id of ['ffvolley-educ-volley', 'ffvolley-smashy', 'ffvolley-cycle-smashy', 'letstalkvolleyball'] as const) {
      expect(SOURCES[id].libre, id).toBe(false);
      expect(DOCUMENTS_INVENTAIRE).toContain(id);
    }
    expect(SOURCES['tendinopathie-rotulienne']).toMatchObject({ libre: true, licence: 'CC BY 4.0' });
    expect(DOCUMENTS['tendinopathie-rotulienne'].telechargement[0]).toContain('europepmc');
  });
});

const LONG = 'Core stability exercises are done on the floor, then balance on one leg, then shoulder work with a band. '.repeat(5).trim();

describe('téléchargement des documents', () => {
  it('essaie l’adresse suivante quand la première ne répond pas', async () => {
    process.env.VT_BASE_CACHE = mkdtempSync(join(tmpdir(), 'vt-base-'));
    const vus: string[] = [];
    const fetchImpl = (async (url: string) => {
      vus.push(url);
      if (url.includes('europepmc')) return new Response('indisponible', { status: 503 });
      return new Response(`<html><body><p>The warm-up programme has three parts.</p><p>${LONG}</p></body></html>`, {
        headers: { 'content-type': 'text/html' },
      });
    }) as typeof fetch;
    try {
      const chargeur = creerChargeur({ fetchImpl, essais: 1 });
      expect(await chargeur.document('volleyveilig')).toEqual([`The warm-up programme has three parts.\n\n${LONG}`]);
    } finally {
      delete process.env.VT_BASE_CACHE;
    }
    expect(vus.filter((u) => u.includes('europepmc'))).toHaveLength(1);
    expect(vus.at(-1)).toContain('biomedcentral.com');
  });

  it('tableau d’exercices : page presque vide, alors le CSV, une ligne par paragraphe', async () => {
    process.env.VT_BASE_CACHE = mkdtempSync(join(tmpdir(), 'vt-base-'));
    const vus: string[] = [];
    const csv = ['Drill,Description', `Pepper,"${LONG}"`, `"Butterfly, serve receive","Serve, pass,\nthen ${LONG}"`].join('\r\n');
    const fetchImpl = (async (url: string) => {
      vus.push(url);
      if (url.endsWith('/htmlview')) return new Response('<html><body><p>Volleyball Drill Database</p></body></html>');
      return new Response(csv, { headers: { 'content-type': 'text/csv' } });
    }) as typeof fetch;
    try {
      const chargeur = creerChargeur({ fetchImpl, essais: 1 });
      const morceaux = await chargeur.document('letstalkvolleyball');
      expect(vus.map((u) => u.split('/').at(-1))).toEqual(['htmlview', 'export?format=csv']);
      expect(morceaux.join('\n\n').split('\n\n')).toEqual([
        'Drill | Description',
        `Pepper | ${LONG}`,
        `Butterfly, serve receive | Serve, pass, then ${LONG}`,
      ]);
    } finally {
      delete process.env.VT_BASE_CACHE;
    }
  });
});

describe('lecture d’un CSV', () => {
  it('gère guillemets, virgules et retours à la ligne dans une case, lignes vides et BOM', () => {
    expect(texteDepuisCsv('\uFEFFa,b\n\n"x, y","il dit ""go""\nfin"\r\n,,\nz,')).toBe('a | b\n\nx, y | il dit "go" fin\n\nz');
  });
});
