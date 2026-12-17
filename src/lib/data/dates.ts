/** Jours au format AAAA-MM-JJ, à l'heure locale : c'est le jour de la séance qui compte, pas l'heure UTC. */

const pad = (n: number) => String(n).padStart(2, '0');

export function isoDay(at: number | Date = Date.now()): string {
  const d = at instanceof Date ? at : new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Numéro du jour (jours écoulés depuis 1970), sans effet des changements d'heure. */
export function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

export function addDays(day: string, n: number): string {
  const t = (dayNumber(day) + n) * 86_400_000;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Lundi de la semaine du jour donné. */
export function weekStart(day: string): string {
  const weekday = new Date(dayNumber(day) * 86_400_000).getUTCDay(); // 0 = dimanche
  return addDays(day, -((weekday + 6) % 7));
}

/** « aujourd’hui », « hier », « demain », sinon « lundi 14 décembre ». */
export function jourEnClair(day: string, today: string = isoDay()): string {
  const ecart = dayNumber(day) - dayNumber(today);
  if (ecart === 0) return 'aujourd’hui';
  if (ecart === -1) return 'hier';
  if (ecart === 1) return 'demain';
  return jourLong(day);
}

/** « lundi 14 décembre ». */
export function jourLong(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(dayNumber(day) * 86_400_000));
}
