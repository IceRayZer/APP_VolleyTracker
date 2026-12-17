import {
  deriveKey,
  MIN_CODE_LENGTH,
  newKdfParams,
  open,
  seal,
  WrongSecretError,
  type KdfParams,
  type SealedBox,
} from '../crypto/vault';
import { log } from '../log/techlog';
import { db, type SecretId, type SecretRecord } from './db';
import { observable, useObservable } from './observable';

/**
 * Clés IA de l'utilisateur, jeton GitHub et phrase de la synchronisation. Ils restent sur
 * l'appareil et ne vont jamais dans une sauvegarde.
 * Verrou facultatif : un code d'au moins 6 caractères chiffre les clés ; elles n'existent
 * alors en clair qu'en mémoire, tant que l'app est ouverte.
 */

export type KeyState = 'absent' | 'ready' | 'locked';

export interface SecretsSnapshot {
  loaded: boolean;
  lockEnabled: boolean;
  unlocked: boolean;
  keys: Record<SecretId, { state: KeyState; hint?: string }>;
}

const VERIFIER_TEXT = 'volleytracker-vault-v1';
const VAULT_KEY = 'vault';

const empty: SecretsSnapshot = {
  loaded: false,
  lockEnabled: false,
  unlocked: false,
  keys: { gemini: { state: 'absent' }, groq: { state: 'absent' }, github: { state: 'absent' }, sync: { state: 'absent' } },
};

export const secretsStore = observable<SecretsSnapshot>(empty);

/** Clés en clair, en mémoire seulement. */
const memory = new Map<SecretId, string>();
let vaultKey: CryptoKey | null = null;

export class SecretsError extends Error {
  constructor(
    public readonly code: 'code-too-short' | 'wrong-code' | 'locked' | 'empty-key',
    message: string,
  ) {
    super(message);
    this.name = 'SecretsError';
  }
}

async function readVault(): Promise<{ kdf: KdfParams; verifier: SealedBox } | null> {
  const rec = await db.kv.get(VAULT_KEY);
  return (rec?.value as { kdf: KdfParams; verifier: SealedBox } | undefined) ?? null;
}

async function refresh(): Promise<void> {
  const [vault, rows] = await Promise.all([readVault(), db.secrets.toArray()]);
  const keys: SecretsSnapshot['keys'] = {
    gemini: { state: 'absent' },
    groq: { state: 'absent' },
    github: { state: 'absent' },
    sync: { state: 'absent' },
  };
  for (const row of rows) {
    const available = row.mode === 'plain' || memory.has(row.id);
    keys[row.id] = { state: available ? 'ready' : 'locked', hint: row.hint };
  }
  secretsStore.set({ loaded: true, lockEnabled: vault !== null, unlocked: vaultKey !== null, keys });
}

export async function loadSecrets(): Promise<void> {
  memory.clear();
  for (const row of await db.secrets.toArray()) {
    if (row.mode === 'plain' && row.value) memory.set(row.id, row.value);
  }
  await refresh();
}

/** La clé en clair si elle est disponible (enregistrée sans verrou, ou verrou ouvert). */
export function getKey(provider: SecretId): string | null {
  return memory.get(provider) ?? null;
}

function hintOf(value: string): string {
  return value.slice(-4);
}

export async function saveKey(provider: SecretId, rawValue: string): Promise<void> {
  const value = rawValue.trim();
  if (!value) throw new SecretsError('empty-key', 'La clé est vide.');
  const vault = await readVault();
  let record: SecretRecord;
  if (vault) {
    if (!vaultKey) throw new SecretsError('locked', 'Déverrouille d’abord tes clés avec ton code.');
    record = {
      id: provider,
      mode: 'locked',
      box: await seal(vaultKey, value),
      hint: hintOf(value),
      updatedAt: Date.now(),
    };
  } else {
    record = { id: provider, mode: 'plain', value, hint: hintOf(value), updatedAt: Date.now() };
  }
  await db.secrets.put(record);
  memory.set(provider, value);
  void log('info', 'cles', `Clé ${provider} enregistrée${vault ? ' (verrouillée)' : ''}`);
  await refresh();
}

export async function deleteKey(provider: SecretId): Promise<void> {
  await db.secrets.delete(provider);
  memory.delete(provider);
  void log('info', 'cles', `Clé ${provider} supprimée`);
  await refresh();
}

export async function enableLock(code: string, iterations?: number): Promise<void> {
  if (code.length < MIN_CODE_LENGTH) {
    throw new SecretsError('code-too-short', `Le code doit faire au moins ${MIN_CODE_LENGTH} caractères.`);
  }
  if (await readVault()) throw new SecretsError('locked', 'Le verrou est déjà activé.');
  const kdf = newKdfParams(iterations);
  const key = await deriveKey(code, kdf);
  const verifier = await seal(key, VERIFIER_TEXT);
  const rows = await db.secrets.toArray();
  const sealedRows: SecretRecord[] = [];
  for (const row of rows) {
    const plain = row.mode === 'plain' ? row.value : memory.get(row.id);
    if (!plain) continue;
    sealedRows.push({ id: row.id, mode: 'locked', box: await seal(key, plain), hint: row.hint, updatedAt: Date.now() });
  }
  await db.transaction('rw', db.kv, db.secrets, async () => {
    await db.kv.put({ key: VAULT_KEY, value: { kdf, verifier }, updatedAt: Date.now() });
    await db.secrets.bulkPut(sealedRows);
  });
  vaultKey = key;
  void log('info', 'cles', 'Verrou activé');
  await refresh();
}

export async function unlock(code: string): Promise<void> {
  const vault = await readVault();
  if (!vault) return;
  const key = await deriveKey(code, vault.kdf);
  try {
    await open(key, vault.verifier);
  } catch (err) {
    if (err instanceof WrongSecretError) {
      void log('warn', 'cles', 'Code de déverrouillage incorrect');
      throw new SecretsError('wrong-code', 'Code incorrect.');
    }
    throw err;
  }
  for (const row of await db.secrets.toArray()) {
    if (row.mode === 'locked' && row.box) memory.set(row.id, await open(key, row.box));
  }
  vaultKey = key;
  await refresh();
}

/** Oublie les clés en mémoire : il faudra retaper le code. */
export async function lockNow(): Promise<void> {
  if (!(await readVault())) return;
  vaultKey = null;
  for (const row of await db.secrets.toArray()) {
    if (row.mode === 'locked') memory.delete(row.id);
  }
  await refresh();
}

export async function disableLock(code: string): Promise<void> {
  const vault = await readVault();
  if (!vault) return;
  await unlock(code);
  const rows = await db.secrets.toArray();
  await db.transaction('rw', db.kv, db.secrets, async () => {
    for (const row of rows) {
      const plain = memory.get(row.id);
      if (!plain) continue;
      await db.secrets.put({ id: row.id, mode: 'plain', value: plain, hint: row.hint, updatedAt: Date.now() });
    }
    await db.kv.delete(VAULT_KEY);
  });
  vaultKey = null;
  void log('info', 'cles', 'Verrou désactivé');
  await refresh();
}

/** Code oublié : on efface les clés et le verrou, il suffit de recoller ses clés. */
export async function resetVault(): Promise<void> {
  await db.transaction('rw', db.kv, db.secrets, async () => {
    await db.secrets.clear();
    await db.kv.delete(VAULT_KEY);
  });
  memory.clear();
  vaultKey = null;
  void log('warn', 'cles', 'Verrou réinitialisé, clés effacées');
  await refresh();
}

export function useSecrets(): SecretsSnapshot {
  return useObservable(secretsStore);
}
