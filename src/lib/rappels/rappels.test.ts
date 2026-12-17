import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { chantierSchema, profilSchema, seanceSchema, type Note, type Programme } from '../data/schemas';
import { nouveauChantier } from '../programme/chantiers';
import { ecarterRappel, lireRappelsVus, MAX_RAPPELS, rappelsDuJour, type EntreeRappels } from './rappels';

const JOUR = 86_400_000;
const midi = (day: string) => new Date(`${day}T12:00:00`).getTime();

function note(day: string): Note {
  return { id: `n_${day}`, day, createdAt: midi(day), updatedAt: midi(day), kind: 'rapide' } as unknown as Note;
}

function entree(partiel: Partial<EntreeRappels> = {}): EntreeRappels {
  return {
    today: '2026-12-17', // jeudi
    now: midi('2026-12-17'),
    notes: [],
    seances: [],
    chantiers: [],
    programmes: [],
    profil: profilSchema.parse({}),
    derniereSauvegarde: null,
    derniereSynchro: null,
    vus: {},
    ...partiel,
  };
}

const ids = (e: EntreeRappels) => rappelsDuJour(e).map((r) => r.id);

describe('rappels à l’ouverture', () => {
  it('rien pour une app neuve', () => {
    expect(rappelsDuJour(entree())).toEqual([]);
  });

  it('la sauvegarde : pas le premier jour, puis après 7 jours sans fichier ni synchro', () => {
    expect(ids(entree({ notes: [note('2026-12-17')] }))).toEqual([]);
    const vieux = entree({ notes: [note('2026-12-09')] });
    expect(rappelsDuJour(vieux)[0]).toMatchObject({ id: 'sauvegarde', action: { href: '#/reglages/donnees' } });
    expect(rappelsDuJour(vieux)[0]!.texte).toContain('nulle part');
    expect(ids({ ...vieux, derniereSauvegarde: midi('2026-12-12') })).toEqual([]);
    expect(rappelsDuJour({ ...vieux, derniereSauvegarde: midi('2026-12-08') })[0]!.texte).toBe('Ta dernière sauvegarde date de 9 jours.');
    // Une synchro récente compte comme une sauvegarde.
    expect(ids({ ...vieux, derniereSauvegarde: midi('2026-12-01'), derniereSynchro: midi('2026-12-16') })).toEqual([]);
    // Une note supprimée ne compte pas.
    expect(ids(entree({ notes: [{ ...note('2026-12-01'), deletedAt: 5 }] }))).toEqual([]);
  });

  it('la séance prévue aujourd’hui par le Programme', () => {
    const s = seanceSchema.parse({ id: 's_1', createdAt: midi('2026-12-15'), updatedAt: 1, date: '2026-12-17', titre: 'Séance complète', origine: 'programme', statut: 'prevue', blocs: [] });
    const [r] = rappelsDuJour(entree({ seances: [s] }));
    expect(r).toMatchObject({ id: 'seance-s_1', action: { label: 'Lancer', href: '#/seance/s_1' } });
    expect(ids(entree({ seances: [{ ...s, statut: 'faite' }] }))).toEqual([]);
    expect(ids(entree({ seances: [{ ...s, origine: 'coach' }] }))).toEqual([]);
  });

  it('le bilan d’hier si c’était un jour de volley, sauf si une note existe déjà', () => {
    const profil = profilSchema.parse({ joursVolley: [2] }); // mercredi
    expect(ids(entree({ profil }))).toEqual(['bilan-2026-12-16']);
    expect(ids(entree({ profil, notes: [note('2026-12-16')] }))).toEqual([]);
    expect(ids(entree({ profil: profilSchema.parse({ joursVolley: [1] }) }))).toEqual([]);
  });

  it('le point d’étape d’un chantier ouvert depuis 14 jours', () => {
    const c = chantierSchema.parse({
      id: 'ch_contre',
      createdAt: midi('2026-12-01'),
      updatedAt: midi('2026-12-01'),
      ...nouveauChantier('contre', { origine: 'moi', chantiers: [] }),
    });
    const ceJour = entree({ chantiers: [c], derniereSauvegarde: midi('2026-12-16') });
    expect(ids(ceJour)).toEqual(['chantier-ch_contre']);
    expect(ids({ ...ceJour, chantiers: [{ ...c, createdAt: midi('2026-12-10') }] })).toEqual([]);
  });

  it('la semaine à préparer le dimanche (pour la suivante) et le lundi, si on suit le Programme', () => {
    const c = chantierSchema.parse({ id: 'ch_r', createdAt: midi('2026-12-20'), updatedAt: 1, ...nouveauChantier('reception', { origine: 'moi', chantiers: [] }) });
    const dimanche = entree({ today: '2026-12-20', now: midi('2026-12-20'), chantiers: [c] });
    expect(rappelsDuJour(dimanche).map((r) => r.id)).toEqual(['semaine-2026-12-21']);
    const lundi = entree({ today: '2026-12-21', now: midi('2026-12-21'), chantiers: [c] });
    expect(ids(lundi)).toEqual(['semaine-2026-12-21']);
    const prete = { id: 'p', semaine: '2026-12-21', createdAt: 1, updatedAt: 1 } as unknown as Programme;
    expect(ids({ ...lundi, programmes: [prete] })).toEqual([]);
    // Sans chantier ni séance faite : pas de rappel, l'utilisateur ne suit pas le Programme.
    expect(ids(entree({ today: '2026-12-21', now: midi('2026-12-21') }))).toEqual([]);
    // Mardi : plus de rappel.
    expect(ids(entree({ today: '2026-12-22', now: midi('2026-12-22'), chantiers: [c] }))).toEqual([]);
  });

  it('au plus deux, et « Plus tard » cache jusqu’au lendemain', async () => {
    const profil = profilSchema.parse({ joursVolley: [2] });
    const s = seanceSchema.parse({ id: 's_1', createdAt: 1, updatedAt: 1, date: '2026-12-17', titre: 'Séance', origine: 'programme', statut: 'prevue', blocs: [] });
    const e = entree({ profil, seances: [s], notes: [note('2026-12-01')] });
    expect(ids(e)).toEqual(['seance-s_1', 'bilan-2026-12-16']);
    expect(MAX_RAPPELS).toBe(2);
    await ecarterRappel('seance-s_1', '2026-12-17');
    const vus = await lireRappelsVus();
    expect(ids({ ...e, vus })).toEqual(['bilan-2026-12-16', 'sauvegarde']);
    await ecarterRappel('sauvegarde', '2026-12-17');
    expect(ids({ ...e, vus: await lireRappelsVus() })).toEqual(['bilan-2026-12-16']);
    const demain = { ...e, today: '2026-12-18', now: midi('2026-12-18') + JOUR / 4, vus: await lireRappelsVus() };
    expect(ids(demain)).toEqual(['sauvegarde']);
  });
});
