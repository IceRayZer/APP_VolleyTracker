import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  deleteKey,
  disableLock,
  enableLock,
  getKey,
  loadSecrets,
  lockNow,
  resetVault,
  saveKey,
  secretsStore,
  unlock,
} from './secrets';

const FAST = 1_000;

beforeEach(async () => {
  await db.delete();
  await db.open();
  await loadSecrets();
});

describe('clés IA', () => {
  it('enregistre une clé sans verrou et la retrouve après redémarrage', async () => {
    await saveKey('gemini', '  AIzaSyCleDeTest1234  ');
    await loadSecrets();
    expect(getKey('gemini')).toBe('AIzaSyCleDeTest1234');
    expect(secretsStore.get().keys.gemini).toEqual({ state: 'ready', hint: '1234' });
  });

  it('refuse un code de moins de 6 caractères', async () => {
    await expect(enableLock('12345', FAST)).rejects.toMatchObject({ code: 'code-too-short' });
  });

  it('chiffre les clés avec le verrou, sans laisser de copie en clair', async () => {
    await saveKey('gemini', 'AIzaSyCleSecrete9999');
    await enableLock('code-solide', FAST);
    const row = await db.secrets.get('gemini');
    expect(row?.mode).toBe('locked');
    expect(row?.value).toBeUndefined();
    expect(JSON.stringify(row)).not.toContain('CleSecrete');

    // Au redémarrage, la clé est verrouillée jusqu'au code.
    await loadSecrets();
    expect(getKey('gemini')).toBeNull();
    expect(secretsStore.get().keys.gemini.state).toBe('locked');

    await expect(unlock('mauvais-code')).rejects.toMatchObject({ code: 'wrong-code' });
    await unlock('code-solide');
    expect(getKey('gemini')).toBe('AIzaSyCleSecrete9999');

    await lockNow();
    expect(getKey('gemini')).toBeNull();
  });

  it('ajoute une clé chiffrée quand le verrou est ouvert, refuse quand il est fermé', async () => {
    await enableLock('code-solide', FAST);
    await saveKey('groq', 'gsk_cleGroqDeTest42');
    expect((await db.secrets.get('groq'))?.mode).toBe('locked');
    await lockNow();
    await expect(saveKey('gemini', 'AIzaAutre')).rejects.toMatchObject({ code: 'locked' });
  });

  it('retire le verrou avec le bon code', async () => {
    await saveKey('gemini', 'AIzaSyCleSecrete9999');
    await enableLock('code-solide', FAST);
    await lockNow();
    await disableLock('code-solide');
    expect((await db.secrets.get('gemini'))?.mode).toBe('plain');
    expect(secretsStore.get().lockEnabled).toBe(false);
  });

  it('code oublié : tout est effacé proprement', async () => {
    await saveKey('gemini', 'AIzaSyCleSecrete9999');
    await enableLock('code-solide', FAST);
    await resetVault();
    expect(secretsStore.get()).toMatchObject({ lockEnabled: false, keys: { gemini: { state: 'absent' } } });
  });

  it('supprime une clé', async () => {
    await saveKey('groq', 'gsk_abcdefghijkl');
    await deleteKey('groq');
    expect(getKey('groq')).toBeNull();
  });
});
