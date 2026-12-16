import { z } from 'zod';

/**
 * Format du fichier de sauvegarde (.vtbak), version 1.
 *
 *   « VTBK » (4 octets) | format (1 octet) | taille de l'en-tête (4 octets) | en-tête JSON | contenu chiffré
 *
 * L'en-tête, lisible sans la phrase secrète, ne contient que la date, les versions et les paramètres
 * de chiffrement. Il est authentifié par AES-GCM : le modifier rend le fichier illisible.
 * Le contenu chiffré, une fois ouvert :
 *
 *   taille du sommaire (4 octets) | sommaire JSON (notes, chantiers, réglages…) | audios et photos bout à bout
 */

const MAGIC = [0x56, 0x54, 0x42, 0x4b];
export const FILE_FORMAT = 1;
export const FILE_EXTENSION = '.vtbak';

export const headerSchema = z.object({
  app: z.literal('VolleyTracker'),
  format: z.literal(FILE_FORMAT),
  createdAt: z.number(),
  appVersion: z.string(),
  dbVersion: z.number().int().min(1),
  kdf: z.object({
    alg: z.literal('PBKDF2-SHA256'),
    iterations: z.number().int().min(1),
    salt: z.string(),
  }),
  iv: z.string(),
});
export type BackupHeader = z.infer<typeof headerSchema>;

export type BackupErrorCode = 'not-a-backup' | 'too-new' | 'wrong-passphrase' | 'passphrase-too-short' | 'corrupt';

const MESSAGES: Record<BackupErrorCode, string> = {
  'not-a-backup': 'Ce fichier n’est pas une sauvegarde VolleyTracker.',
  'too-new': 'Cette sauvegarde vient d’une version plus récente de l’app : mets d’abord l’app à jour.',
  'wrong-passphrase': 'Phrase secrète incorrecte (ou fichier abîmé).',
  'passphrase-too-short': 'La phrase secrète doit faire au moins 8 caractères.',
  corrupt: 'Le fichier de sauvegarde est abîmé.',
};

export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(MESSAGES[code]);
    this.name = 'BackupError';
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}

function readU32(bytes: Uint8Array, at: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at, false);
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

export function encodeHeader(header: BackupHeader): Uint8Array<ArrayBuffer> {
  return enc.encode(JSON.stringify(header));
}

export function packFile(headerBytes: Uint8Array, ciphertext: Uint8Array): Uint8Array<ArrayBuffer> {
  return concat([new Uint8Array(MAGIC), new Uint8Array([FILE_FORMAT]), u32(headerBytes.byteLength), headerBytes, ciphertext]);
}

const PREFIX = MAGIC.length + 1 + 4;

/** Lit l'en-tête seul (pour l'afficher avant de demander la phrase secrète). */
export function parseHeader(bytes: Uint8Array): { header: BackupHeader; headerBytes: Uint8Array<ArrayBuffer>; end: number } {
  if (bytes.byteLength < PREFIX || MAGIC.some((m, i) => bytes[i] !== m)) throw new BackupError('not-a-backup');
  if (bytes[MAGIC.length] !== FILE_FORMAT) throw new BackupError('too-new');
  const length = readU32(bytes, MAGIC.length + 1);
  const end = PREFIX + length;
  if (end > bytes.byteLength) throw new BackupError('corrupt');
  const headerBytes = bytes.slice(PREFIX, end);
  let json: unknown;
  try {
    json = JSON.parse(dec.decode(headerBytes));
  } catch {
    throw new BackupError('corrupt');
  }
  const parsed = headerSchema.safeParse(json);
  if (!parsed.success) throw new BackupError('corrupt');
  return { header: parsed.data, headerBytes, end };
}

/** Taille à lire au début du fichier pour être sûr d'avoir l'en-tête. */
export const HEADER_PEEK_BYTES = 64 * 1024;

export function unpackFile(bytes: Uint8Array<ArrayBuffer>): {
  header: BackupHeader;
  headerBytes: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
} {
  const { header, headerBytes, end } = parseHeader(bytes);
  return { header, headerBytes, ciphertext: bytes.subarray(end) };
}

export function packPayload(manifest: unknown, chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const json = enc.encode(JSON.stringify(manifest));
  return concat([u32(json.byteLength), json, ...chunks]);
}

export function unpackPayload(bytes: Uint8Array<ArrayBuffer>): { manifest: unknown; body: Uint8Array<ArrayBuffer> } {
  if (bytes.byteLength < 4) throw new BackupError('corrupt');
  const length = readU32(bytes, 0);
  if (4 + length > bytes.byteLength) throw new BackupError('corrupt');
  try {
    return { manifest: JSON.parse(dec.decode(bytes.subarray(4, 4 + length))), body: bytes.subarray(4 + length) };
  } catch {
    throw new BackupError('corrupt');
  }
}
