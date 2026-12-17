import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../store/db';
import { clearLogs, log, MAX_ENTRIES, recentLogs, redact } from './techlog';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('journal technique', () => {
  it('masque les clés et jetons', () => {
    expect(redact('clé AIzaSyA1b2C3d4E5f6G7h8I9j0 refusée')).toBe('clé [masqué] refusée');
    expect(redact('Authorization: Bearer gsk_abcdefghijklmnop')).toBe('Authorization: Bearer [masqué]');
    expect(redact('https://x.test/v1?key=abc123&alt=json')).toBe('https://x.test/v1?key=[masqué]&alt=json');
    expect(redact('jeton ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123 refusé')).toBe('jeton [masqué] refusé');
    expect(redact('github_pat_11ABCDEFG0123456789_abcdefghijklmnop')).toBe('[masqué]');
  });

  it('écrit, relit dans l’ordre inverse et masque le détail', async () => {
    await log('info', 'test', 'premier');
    await log('error', 'ia', 'échec', new Error('clé AIzaSyA1b2C3d4E5f6G7h8I9j0 invalide'));
    const [last, first] = await recentLogs();
    expect(first?.message).toBe('premier');
    expect(last?.detail).toBe('Error: clé [masqué] invalide');
  });

  it(`garde au plus ${MAX_ENTRIES} entrées`, async () => {
    await db.logs.bulkAdd(
      Array.from({ length: MAX_ENTRIES }, (_, i) => ({ at: i, level: 'info' as const, area: 't', message: `m${i}` })),
    );
    await log('info', 't', 'dernière');
    expect(await db.logs.count()).toBe(MAX_ENTRIES);
    const [newest] = await recentLogs(1);
    expect(newest?.message).toBe('dernière');
    await clearLogs();
    expect(await db.logs.count()).toBe(0);
  });
});
