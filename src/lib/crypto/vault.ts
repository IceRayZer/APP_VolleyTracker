/**
 * Chiffrement local, natif au navigateur (WebCrypto).
 * Clé dérivée d'un code ou d'une phrase secrète par PBKDF2-SHA256 (600 000 itérations,
 * sel aléatoire), puis AES-GCM 256 bits avec un vecteur d'initialisation unique par message.
 * Sert au verrou de la clé IA et aux sauvegardes chiffrées.
 */

export const DEFAULT_ITERATIONS = 600_000;
export const MIN_CODE_LENGTH = 6;

export interface KdfParams {
  alg: 'PBKDF2-SHA256';
  iterations: number;
  /** Sel aléatoire de 16 octets, en base64. */
  salt: string;
}

export interface SealedBox {
  v: 1;
  /** Vecteur d'initialisation AES-GCM de 12 octets, en base64. */
  iv: string;
  /** Texte chiffré (avec l'étiquette d'authentification), en base64. */
  ct: string;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  // Par paquets : rapide même pour un enregistrement de plusieurs mégaoctets.
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function newKdfParams(iterations = DEFAULT_ITERATIONS): KdfParams {
  return { alg: 'PBKDF2-SHA256', iterations, salt: toBase64(randomBytes(16)) };
}

/** Dérive une clé AES-GCM non exportable : elle n'existe qu'en mémoire. */
export async function deriveKey(secret: string, params: KdfParams): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(params.salt), iterations: params.iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function seal(key: CryptoKey, plaintext: string): Promise<SealedBox> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return { v: 1, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

export class WrongSecretError extends Error {
  constructor() {
    super('Code incorrect ou données abîmées.');
    this.name = 'WrongSecretError';
  }
}

export async function open(key: CryptoKey, box: SealedBox): Promise<string> {
  try {
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(box.iv) },
      key,
      fromBase64(box.ct),
    );
    return dec.decode(pt);
  } catch {
    throw new WrongSecretError();
  }
}

/** Chiffre un texte avec une phrase secrète (sel et vecteur neufs à chaque appel). */
export async function sealWithSecret(
  secret: string,
  plaintext: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<{ kdf: KdfParams; box: SealedBox }> {
  const kdf = newKdfParams(iterations);
  const key = await deriveKey(secret, kdf);
  return { kdf, box: await seal(key, plaintext) };
}

export async function openWithSecret(
  secret: string,
  payload: { kdf: KdfParams; box: SealedBox },
): Promise<string> {
  const key = await deriveKey(secret, payload.kdf);
  return open(key, payload.box);
}

/** Vecteur d'initialisation AES-GCM neuf (12 octets) : jamais deux fois le même avec une même clé. */
export function newIv(): Uint8Array<ArrayBuffer> {
  return randomBytes(12);
}

function gcm(iv: Uint8Array<ArrayBuffer>, aad?: Uint8Array<ArrayBuffer>): AesGcmParams {
  return aad ? { name: 'AES-GCM', iv, additionalData: aad } : { name: 'AES-GCM', iv };
}

/**
 * Chiffre des octets (sauvegardes). `aad` est authentifié sans être chiffré : l'en-tête du fichier
 * y passe, pour qu'il ne puisse pas être modifié sans que le déchiffrement échoue.
 */
export async function encryptBytes(
  key: CryptoKey,
  data: Uint8Array<ArrayBuffer>,
  opts: { iv: Uint8Array<ArrayBuffer>; aad?: Uint8Array<ArrayBuffer> },
): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.encrypt(gcm(opts.iv, opts.aad), key, data));
}

export async function decryptBytes(
  key: CryptoKey,
  ct: Uint8Array<ArrayBuffer>,
  opts: { iv: Uint8Array<ArrayBuffer>; aad?: Uint8Array<ArrayBuffer> },
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt(gcm(opts.iv, opts.aad), key, ct));
  } catch {
    throw new WrongSecretError();
  }
}
