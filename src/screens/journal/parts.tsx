import { useId, type ReactNode } from 'react';
import { href } from '../../app/router';
import { MicIcon } from '../../components/icons';
import { Chip, cx, inputClass } from '../../components/ui';
import type { AIMode } from '../../lib/ai';
import { noteStatus, type Contexte, type Note, type Segment } from '../../lib/data/schemas';
import {
  ETIQUETTE_LABELS,
  SEANCE_TYPE_LABELS,
  SEANCE_TYPES,
  SUJET_LABELS,
  type Etiquette,
} from '../../lib/data/vocab';
import { formatDuration } from '../../lib/journal/audio';

/** Briques communes du Journal : étiquettes, cartes de note, champs de contexte. */

export const KIND_LABELS: Record<Note['kind'], string> = {
  rapide: 'Note rapide',
  bilan: 'Bilan de séance',
  match: 'Note de match',
};

export function dateOf(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Mar. 15 déc. » */
export function formatDayShort(day: string): string {
  return capitalize(
    new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).format(dateOf(day)),
  );
}

/** « Mardi 15 décembre » */
export function formatDayLong(day: string): string {
  return capitalize(
    new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(dateOf(day)),
  );
}

export function noteTypeLabel(note: Pick<Note, 'kind' | 'contexte'>): string {
  if (note.kind === 'match') return 'Match';
  const seance = note.contexte?.seance;
  if (seance) return SEANCE_TYPE_LABELS[seance];
  return KIND_LABELS[note.kind];
}

/** Couleur de l'étiquette : réussite, à travailler, critique, conseil, question ou neutre. */
export function tagClass(etiquette: Etiquette): string {
  switch (etiquette) {
    case 'positif':
      return 'vt-tag-pos';
    case 'a-travailler':
    case 'lacune':
      return 'vt-tag-work';
    case 'negatif':
    case 'reproche':
      return 'vt-tag-critic';
    case 'conseil':
      return 'vt-tag-advice';
    case 'question':
      return 'vt-tag-question';
    default:
      return 'vt-tag-claim';
  }
}

export function TagChip({ etiquette, sujet }: Pick<Segment, 'etiquette' | 'sujet'>) {
  return (
    <span className={cx('rounded-full px-2.5 py-1 text-xs font-semibold', tagClass(etiquette))}>
      {ETIQUETTE_LABELS[etiquette]}
      {sujet !== 'autre' ? ` · ${SUJET_LABELS[sujet]}` : ''}
    </span>
  );
}

/** Paires étiquette · sujet de la note, sans doublon, dans l'ordre de la note. */
export function uniqueTags(segments: Segment[]): Array<Pick<Segment, 'etiquette' | 'sujet'>> {
  const seen = new Set<string>();
  const out: Array<Pick<Segment, 'etiquette' | 'sujet'>> = [];
  for (const s of segments) {
    const key = `${s.etiquette}|${s.sujet}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ etiquette: s.etiquette, sujet: s.sujet });
  }
  return out;
}

export function StatusChip({ note, ai, online }: { note: Note; ai: AIMode; online: boolean }) {
  const status = noteStatus(note);
  if (status === 'echec') return <Chip tone="danger">Échec</Chip>;
  if (status === 'en-attente') return <Chip tone="warn">En attente</Chip>;
  if (status === 'analysee') return <Chip tone="ok">Analysée</Chip>;
  if (note.pipeline.analyse === 'en-attente') {
    const waiting = !online || ai.level === 'degrade';
    return waiting ? <Chip tone="warn">En attente</Chip> : <Chip tone="info">Analyse…</Chip>;
  }
  return null;
}

/** Petite onde décorative, comme dans la maquette, pour les notes vocales. */
function Wave() {
  const bars = [6, 12, 8, 16, 10, 14, 7, 12, 5, 9, 13, 6];
  return (
    <span className="flex h-5 items-center gap-[3px]" aria-hidden="true">
      {bars.map((h, i) => (
        <span key={i} className="w-[3px] rounded-full bg-faint/60" style={{ height: h }} />
      ))}
    </span>
  );
}

const MAX_TAGS = 6;

export function NoteCard({
  note,
  ai,
  online,
}: {
  note: Note;
  ai: AIMode;
  online: boolean;
}) {
  const tags = uniqueTags(note.analysis?.segments ?? []);
  const shown = tags.slice(0, MAX_TAGS);
  const placeholder =
    note.pipeline.transcription === 'en-attente'
      ? 'Note vocale : le texte arrivera après la transcription.'
      : '(note vide)';
  return (
    <a
      href={href('journal', 'note', note.id)}
      data-testid="carte-note"
      className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 text-text no-underline hover:bg-surface-2/60"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-muted">
          {formatDayShort(note.day)} · {noteTypeLabel(note)}
          {note.match?.score ? ` · ${note.match.score}` : ''}
        </span>
        <StatusChip note={note} ai={ai} online={online} />
      </div>
      {note.audio ? (
        <span className="flex items-center gap-2.5 text-sm text-muted">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-soft">
            <MicIcon size={16} />
          </span>
          <Wave />
          <span>{formatDuration(note.audio.durationMs)}</span>
        </span>
      ) : null}
      <p className={cx('m-0 line-clamp-4 text-[15px] leading-relaxed whitespace-pre-line', !note.text && 'text-muted italic')}>
        {note.text || placeholder}
      </p>
      {shown.length ? (
        <div className="flex flex-wrap gap-1.5">
          {shown.map((t) => (
            <TagChip key={`${t.etiquette}|${t.sujet}`} {...t} />
          ))}
          {tags.length > MAX_TAGS ? <Chip>+{tags.length - MAX_TAGS}</Chip> : null}
        </div>
      ) : null}
    </a>
  );
}

// ---------------------------------------------------------------------------------------------
// Champs du contexte (type de séance, énergie, douleur…), utilisés à l'écriture et dans le détail.

export function ToggleChip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cx(
        'min-h-11 shrink-0 rounded-full border px-4 text-sm whitespace-nowrap',
        pressed ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line text-soft',
      )}
    >
      {children}
    </button>
  );
}

export function ScaleField({
  label,
  low,
  high,
  value,
  onChange,
}: {
  label: string;
  low: string;
  high: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-soft">{label}</span>
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 text-xs text-faint">{low}</span>
        <div className="flex flex-1 gap-1.5" role="radiogroup" aria-label={label}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={`${label} ${n} sur 5`}
              onClick={() => onChange(value === n ? undefined : n)}
              className={cx(
                'h-11 flex-1 rounded-xl border text-sm font-semibold',
                value === n ? 'border-accent bg-accent text-on-accent' : 'border-line text-soft',
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <span className="w-14 shrink-0 text-right text-xs text-faint">{high}</span>
      </div>
    </div>
  );
}

export function ContextFields({
  value,
  onChange,
  showSeance = true,
}: {
  value: Contexte;
  onChange: (c: Contexte) => void;
  showSeance?: boolean;
}) {
  const id = useId();
  const set = <K extends keyof Contexte>(k: K, v: Contexte[K] | undefined) => {
    const next = { ...value };
    if (v === undefined) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  const zone = value.douleur?.zone ?? '';
  const intensite = value.douleur?.intensite ?? 3;
  return (
    <div className="flex flex-col gap-4">
      {showSeance ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-soft">Type de séance</span>
          <div className="flex flex-wrap gap-2">
            {SEANCE_TYPES.map((t) => (
              <ToggleChip key={t} pressed={value.seance === t} onClick={() => set('seance', value.seance === t ? undefined : t)}>
                {SEANCE_TYPE_LABELS[t]}
              </ToggleChip>
            ))}
          </div>
        </div>
      ) : null}
      <ScaleField label="Énergie" low="À plat" high="En feu" value={value.energie} onChange={(v) => set('energie', v)} />
      <ScaleField label="Fatigue" low="Frais" high="Épuisé" value={value.fatigue} onChange={(v) => set('fatigue', v)} />
      <ScaleField label="Humeur" low="Mauvaise" high="Excellente" value={value.humeur} onChange={(v) => set('humeur', v)} />
      <ScaleField label="Confiance" low="Aucune" high="Totale" value={value.confiance} onChange={(v) => set('confiance', v)} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-zone`} className="text-sm text-soft">
          Douleur (facultatif)
        </label>
        <input
          id={`${id}-zone`}
          className={inputClass}
          placeholder="Genou droit, épaule…"
          value={zone}
          onChange={(e) => {
            const z = e.target.value;
            set('douleur', z.trim() ? { zone: z, intensite } : undefined);
          }}
        />
        {zone.trim() ? (
          <div className="flex items-center gap-3">
            <label htmlFor={`${id}-intensite`} className="shrink-0 text-sm text-soft">
              Intensité {intensite}/10
            </label>
            <input
              id={`${id}-intensite`}
              type="range"
              min={0}
              max={10}
              value={intensite}
              onChange={(e) => set('douleur', { zone, intensite: Number(e.target.value) })}
              className="flex-1 accent-[var(--vt-accent)]"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
