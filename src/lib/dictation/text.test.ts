import { describe, expect, it } from 'vitest';
import { capitalizeFirst, joinSegment, stripCommittedPrefix } from './text';

describe('joinSegment', () => {
  it('met une majuscule au début du texte', () => {
    expect(joinSegment('', 'je rate mes manchettes', '')).toBe('Je rate mes manchettes');
  });
  it('ajoute une espace et une majuscule après une phrase finie', () => {
    expect(joinSegment('Bonne séance.', 'le service était dur.', '')).toBe(' Le service était dur.');
  });
  it('continue une phrase sans majuscule forcée', () => {
    expect(joinSegment('Je rate mes manchettes', 'quand le service flotte', '')).toBe(' quand le service flotte');
  });
  it('ne met pas d’espace avant une virgule ni après une espace', () => {
    expect(joinSegment('Bon', ', ça allait', '')).toBe(', ça allait');
    expect(joinSegment('Bon ', 'ça allait', '')).toBe('ça allait');
  });
  it('sépare de la suite quand on dicte au milieu du texte', () => {
    expect(joinSegment('Début. ', 'au milieu', 'fin.')).toBe('Au milieu ');
  });
  it('garde les espaces fournis par le service dans une phrase en cours', () => {
    expect(joinSegment('Je rate', ' mes manchettes', '', true)).toBe(' mes manchettes');
  });
  it('ignore un morceau vide', () => {
    expect(joinSegment('Texte', '   ', '')).toBe('');
  });
});

describe('capitalizeFirst', () => {
  it('saute la ponctuation d’ouverture', () => {
    expect(capitalizeFirst('« écoute')).toBe('« Écoute');
  });
});

describe('stripCommittedPrefix', () => {
  it('retire la partie déjà écrite d’un aperçu cumulatif', () => {
    expect(stripCommittedPrefix('Je rate mes manchettes quand', 'Je rate mes')).toBe('manchettes quand');
  });
  it('laisse un aperçu qui ne reprend pas le début', () => {
    expect(stripCommittedPrefix('quand le service', 'Je rate mes')).toBe('quand le service');
  });
});
