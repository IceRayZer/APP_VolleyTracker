import { DATA_TABLES, TABLE_SCHEMAS, type DataTable } from '../data/schemas';
import { log } from '../log/techlog';
import { db as defaultDb, type VolleyDB } from './db';

export interface IntegrityRow {
  table: DataTable;
  total: number;
  invalid: number;
  /** Les premiers éléments abîmés, pour le journal technique. */
  examples: string[];
}

/** Relit toutes les données perso avec le contrat de données. Ne modifie rien. */
export async function checkIntegrity(target: VolleyDB = defaultDb): Promise<IntegrityRow[]> {
  const rows: IntegrityRow[] = [];
  for (const table of DATA_TABLES) {
    const schema = TABLE_SCHEMAS[table];
    const records: unknown[] = await target.table(table).toArray();
    const bad = records.filter((r) => !schema.safeParse(r).success);
    rows.push({
      table,
      total: records.length,
      invalid: bad.length,
      examples: bad.slice(0, 3).map((r) => String((r as { id?: unknown; ficheId?: unknown }).id ?? (r as { ficheId?: unknown }).ficheId)),
    });
  }
  return rows;
}

/** Au démarrage, en tâche de fond : signale dans le journal technique les données hors contrat. */
export async function reportIntegrity(): Promise<void> {
  try {
    const rows = await checkIntegrity();
    const bad = rows.filter((r) => r.invalid > 0);
    if (bad.length > 0) {
      await log(
        'warn',
        'donnees',
        `Données hors contrat : ${bad.map((r) => `${r.table} ${r.invalid}/${r.total}`).join(', ')}`,
        bad,
      );
    }
  } catch (err) {
    await log('error', 'donnees', 'Vérification des données impossible', err);
  }
}
