import { describe, expect, it } from 'vitest';
import {
  deriveKey,
  newKdfParams,
  open,
  openWithSecret,
  seal,
  sealWithSecret,
  WrongSecretError,
} from './vault';

// Moins d'itérations dans les tests pour qu'ils restent rapides ; l'app utilise 600 000.
const FAST = 1_000;

describe('vault', () => {
  it('chiffre puis déchiffre avec le bon code', async () => {
    const payload = await sealWithSecret('mon-code-123', 'AIzaSyExempleDeCle', FAST);
    expect(payload.box.ct).not.toContain('AIza');
    await expect(openWithSecret('mon-code-123', payload)).resolves.toBe('AIzaSyExempleDeCle');
  });

  it('refuse un mauvais code', async () => {
    const payload = await sealWithSecret('mon-code-123', 'secret', FAST);
    await expect(openWithSecret('mauvais-code', payload)).rejects.toBeInstanceOf(WrongSecretError);
  });

  it('utilise un sel et un vecteur différents à chaque fois', async () => {
    const a = await sealWithSecret('code-identique', 'même texte', FAST);
    const b = await sealWithSecret('code-identique', 'même texte', FAST);
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.box.iv).not.toBe(b.box.iv);
    expect(a.box.ct).not.toBe(b.box.ct);
  });

  it('détecte un texte chiffré modifié', async () => {
    const kdf = newKdfParams(FAST);
    const key = await deriveKey('code-solide', kdf);
    const box = await seal(key, 'données');
    const tampered = { ...box, ct: box.ct.slice(0, -4) + (box.ct.endsWith('AAAA') ? 'BBBB' : 'AAAA') };
    await expect(open(key, tampered)).rejects.toBeInstanceOf(WrongSecretError);
  });

  it('garde par défaut 600 000 itérations', () => {
    expect(newKdfParams().iterations).toBe(600_000);
  });
});
