import type { Seance } from '../data/schemas';
import { dureePrevueMin, itemsDe } from '../seance/deroule';

/**
 * Tes séances dans ton agenda : un fichier calendrier (.ics) que le téléphone ou l'ordinateur
 * ajoute à l'agenda, avec un rappel 15 minutes avant. C'est l'agenda qui sonne, pas l'app : aucun
 * serveur n'est nécessaire.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Texte d'un champ iCalendar : antislash, point-virgule, virgule et retours à la ligne protégés. */
export function echapper(texte: string): string {
  return texte.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Lignes de 75 octets au plus, la suite commence par une espace (RFC 5545). */
export function plier(ligne: string): string {
  const octets = new TextEncoder();
  if (octets.encode(ligne).length <= 75) return ligne;
  const morceaux: string[] = [];
  let courant = '';
  for (const c of ligne) {
    const limite = morceaux.length === 0 ? 75 : 74;
    if (octets.encode(courant + c).length > limite) {
      morceaux.push(courant);
      courant = c;
    } else courant += c;
  }
  morceaux.push(courant);
  return morceaux.join('\r\n ');
}

function horodatageUtc(at: number): string {
  const d = new Date(at);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

export function agendaIcs(seances: readonly Seance[], opts: { heure: string; maintenant: number; urlApp: string }): string {
  const [h, m] = opts.heure.split(':').map(Number);
  const lignes = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VolleyTracker//Programme//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const s of seances) {
    if (s.deletedAt !== undefined || s.statut !== 'prevue') continue;
    const exercices = itemsDe(s).map((i) => `- ${i.titre}${i.raison ? ` (${i.raison})` : ''}`);
    const url = `${opts.urlApp}#/seance/${s.id}`;
    lignes.push(
      'BEGIN:VEVENT',
      `UID:${s.id}@volleytracker`,
      `DTSTAMP:${horodatageUtc(opts.maintenant)}`,
      `DTSTART:${s.date.replace(/-/g, '')}T${pad(h ?? 18)}${pad(m ?? 0)}00`,
      `DURATION:PT${Math.max(5, dureePrevueMin(s))}M`,
      `SUMMARY:${echapper(`Volley : ${s.titre}`)}`,
      `DESCRIPTION:${echapper([...exercices, '', `Lancer la séance : ${url}`].join('\n'))}`,
      `URL:${url}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${echapper(s.titre)}`,
      'TRIGGER:-PT15M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lignes.push('END:VCALENDAR');
  return `${lignes.map(plier).join('\r\n')}\r\n`;
}
