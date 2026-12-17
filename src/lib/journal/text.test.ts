import { describe, expect, it } from 'vitest';
import { findLoose, fold, words } from './text';

describe('comparaison de textes', () => {
  it('ignore accents, majuscules, apostrophes et ponctuation', () => {
    expect(fold('Réception À L’ÉPAULE')).toBe("reception a l'epaule");
    expect(words('  Le coach m’a dit : « plie les genoux ! »')).toBe('le coach m a dit plie les genoux');
  });

  it('retrouve une citation dans la note et rend ses positions d’origine', () => {
    const text = 'Super séance. Le coach m’a dit : plie les genoux en réception !';
    const pos = findLoose(text, 'le coach m a dit, plie les genoux en reception');
    expect(pos).not.toBeNull();
    expect(text.slice(pos!.start, pos!.end)).toBe('Le coach m’a dit : plie les genoux en réception');
    expect(findLoose(text, 'je saute plus haut')).toBeNull();
    expect(findLoose(text, '')).toBeNull();
  });

  it('cherche après une position donnée', () => {
    const text = 'Service raté. Puis service réussi.';
    const second = findLoose(text, 'service', 5);
    expect(text.slice(second!.start, second!.end)).toBe('service');
    expect(second!.start).toBeGreaterThan(10);
  });
});
