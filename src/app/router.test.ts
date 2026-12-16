import { describe, expect, it } from 'vitest';
import { parseHash } from './router';

describe('parseHash', () => {
  it('reconnaît les onglets et renvoie vers le Coach sinon', () => {
    expect(parseHash('#/journal')).toBe('journal');
    expect(parseHash('#/reglages?x=1')).toBe('reglages');
    expect(parseHash('')).toBe('coach');
    expect(parseHash('#/inconnu')).toBe('coach');
  });
});
