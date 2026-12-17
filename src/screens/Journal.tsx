import { useMemo } from 'react';
import { href, useSubPath } from '../app/router';
import { CheckIcon, MicIcon, OfflineIcon, PencilIcon, SearchIcon } from '../components/icons';
import { Screen } from '../components/Shell';
import { Banner, Button, Card, cx, inputClass, LinkButton } from '../components/ui';
import { useAIMode, type AIMode } from '../lib/ai';
import { noteStatus, NOTE_KINDS, type Note } from '../lib/data/schemas';
import { SUJET_LABELS, SUJETS, type Sujet } from '../lib/data/vocab';
import { retryNote, setQuestionResolved, useNotes } from '../lib/journal/notes';
import {
  FILTRE_LABELS,
  FILTRES,
  filterNotes,
  PERIODE_LABELS,
  PERIODES,
  questionsOf,
  type Filtre,
  type OpenQuestion,
  type Periode,
} from '../lib/journal/search';
import { useOnline } from '../lib/platform/online';
import { observable, useObservable } from '../lib/store/observable';
import { Composer } from './journal/Composer';
import { NoteDetail } from './journal/NoteDetail';
import { formatDayShort, NoteCard, ToggleChip } from './journal/parts';

/**
 * Journal de bord : le fil de tes notes (filtres, recherche, « Mes questions »), l'écriture d'une
 * note (rapide, bilan guidé, match) et le détail de chaque note.
 */

interface FeedState {
  filtre: Filtre;
  sujet: Sujet | 'tous';
  periode: Periode;
  query: string;
}

const INITIAL: FeedState = { filtre: 'tout', sujet: 'tous', periode: 'tout', query: '' };
/** Filtres gardés le temps de la visite : on les retrouve en revenant d'une note. */
const feedState = observable<FeedState>(INITIAL);

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

function JournalBanner({ notes, ai, online }: { notes: Note[]; ai: AIMode; online: boolean }) {
  const audio = notes.filter((n) => n.pipeline.transcription === 'en-attente').length;
  const analyse = notes.filter((n) => n.pipeline.analyse === 'en-attente' && n.pipeline.transcription !== 'en-attente').length;
  const failed = notes.filter((n) => noteStatus(n) === 'echec');
  const waiting = audio + analyse;

  if (!online) {
    let text = 'Hors ligne : tes notes sont gardées sur ton appareil.';
    if (audio) {
      text = `Hors ligne : ${plural(audio, 'note vocale attend', 'notes vocales attendent')} le réseau pour être ${audio > 1 ? 'transcrites' : 'transcrite'}.`;
    } else if (analyse) {
      text = `Hors ligne : ${plural(analyse, 'note attend', 'notes attendent')} le réseau pour être ${analyse > 1 ? 'analysées' : 'analysée'}.`;
    }
    return (
      <Banner tone="warn" icon={<OfflineIcon size={18} />}>
        {text}
      </Banner>
    );
  }
  if (failed.length) {
    return (
      <Banner
        tone="danger"
        action={
          <button
            type="button"
            className="min-h-11 shrink-0 font-semibold underline"
            onClick={() => failed.forEach((n) => void retryNote(n.id))}
          >
            Réessayer
          </button>
        }
      >
        {failed.length > 1 ? `${failed.length} notes n’ont pas pu être traitées.` : 'Une note n’a pas pu être traitée.'}
      </Banner>
    );
  }
  if (!waiting || ai.level !== 'degrade') return null;
  const who = plural(waiting, 'note attend', 'notes attendent');
  if (ai.reason === 'no-key' || ai.reason === 'locked') {
    return (
      <Banner
        tone="warn"
        action={
          <a href={href('reglages')} className="shrink-0 font-semibold underline">
            {ai.reason === 'locked' ? 'Déverrouiller' : 'Ajouter'}
          </a>
        }
      >
        {ai.reason === 'locked'
          ? `${who} que tu déverrouilles ta clé IA.`
          : `${who} ta clé IA gratuite pour ${audio ? 'la transcription et ' : ''}les étiquettes.`}
      </Banner>
    );
  }
  return (
    <Banner tone="warn">
      Quota gratuit atteint pour le moment : {who} et {waiting > 1 ? 'repartiront toutes seules' : 'repartira toute seule'}{' '}
      plus tard.
    </Banner>
  );
}

function QuestionItem({ q }: { q: OpenQuestion }) {
  const resolved = q.segment.resolueLe !== undefined;
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4" data-testid="question">
      <p className={cx('m-0 text-[15px] leading-relaxed', resolved && 'text-muted line-through')}>« {q.segment.citation} »</p>
      <div className="flex items-center gap-2">
        <a href={href('journal', 'note', q.note.id)} className="text-sm text-muted underline">
          {formatDayShort(q.note.day)}
          {q.segment.sujet !== 'autre' ? ` · ${SUJET_LABELS[q.segment.sujet]}` : ''}
        </a>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void setQuestionResolved(q.note.id, q.index, !resolved)}
          className="flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold text-soft"
        >
          {resolved ? (
            'Rouvrir'
          ) : (
            <>
              <CheckIcon size={16} /> Résolue
            </>
          )}
        </button>
      </div>
    </li>
  );
}

function QuestionsView({ notes, sujet }: { notes: Note[]; sujet: Sujet | 'tous' }) {
  const { open, resolved } = questionsOf(notes);
  const keep = (q: OpenQuestion) => sujet === 'tous' || q.segment.sujet === sujet;
  const o = open.filter(keep);
  const r = resolved.filter(keep);
  return (
    <section className="flex flex-col gap-3" aria-label="Mes questions">
      {o.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {o.map((q) => (
            <QuestionItem key={`${q.note.id}-${q.index}`} q={q} />
          ))}
        </ul>
      ) : (
        <Card>
          <p className="m-0 text-[15px] text-soft">
            Aucune question ouverte. Quand tu te demandes quelque chose dans une note (« comment mieux lire le
            passeur ? »), elle arrive ici et y reste jusqu’à ce que tu la marques résolue.
          </p>
        </Card>
      )}
      {r.length ? (
        <details>
          <summary className="min-h-10 cursor-pointer text-sm text-soft">
            {plural(r.length, 'question résolue', 'questions résolues')}
          </summary>
          <ul className="mt-2 flex list-none flex-col gap-2 p-0">
            {r.map((q) => (
              <QuestionItem key={`${q.note.id}-${q.index}`} q={q} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function EmptyJournal() {
  return (
    <Card tone="raised">
      <h2 className="m-0 font-display text-[19px] font-semibold">Ton journal est vide</h2>
      <p className="m-0 text-[15px] leading-relaxed text-soft">
        Après ta prochaine séance, touche le micro et raconte : ce qui a marché, ce qui a coincé, ce qu’on t’a dit.
        Le texte s’écrit pendant que tu parles, et l’app range tout : positif, à travailler, conseils, questions.
      </p>
      <p className="m-0 text-sm leading-snug text-muted">
        Pas de réseau au gymnase ? L’audio est gardé et transcrit plus tard, tout seul.
      </p>
    </Card>
  );
}

function Feed() {
  const all = useNotes();
  const online = useOnline();
  const ai = useAIMode();
  const state = useObservable(feedState);
  const notes = useMemo(() => all ?? [], [all]);
  const list = useMemo(() => filterNotes(notes, state), [notes, state]);
  const openCount = useMemo(() => questionsOf(notes).open.length, [notes]);
  const set = (patch: Partial<FeedState>) => feedState.set((s) => ({ ...s, ...patch }));
  const filtered = state.filtre !== 'tout' || state.sujet !== 'tous' || state.periode !== 'tout' || state.query.trim() !== '';

  const subtitle = all
    ? `${plural(notes.length, 'note', 'notes')} · ${plural(openCount, 'question ouverte', 'questions ouvertes')}`
    : '';

  return (
    <Screen
      title="Journal"
      route="journal"
      subtitle={subtitle}
      banners={false}
      footer={
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2 px-5 py-3">
          <div className="flex min-w-0 flex-1 gap-2">
            <LinkButton href={href('journal', 'nouvelle', 'bilan')} className="min-h-11 rounded-full px-3 text-sm">
              Bilan guidé
            </LinkButton>
            <LinkButton href={href('journal', 'nouvelle', 'match')} className="min-h-11 rounded-full px-3 text-sm">
              Match
            </LinkButton>
          </div>
          <a
            href={href('journal', 'nouvelle', 'rapide')}
            aria-label="Écrire une note"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-text"
          >
            <PencilIcon size={20} />
          </a>
          <a
            href={`${href('journal', 'nouvelle', 'rapide')}?micro=1`}
            aria-label="Note vocale rapide"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
          >
            <MicIcon size={28} strokeWidth={2.2} />
          </a>
        </div>
      }
    >
      <JournalBanner notes={notes} ai={ai} online={online} />

      {all && notes.length === 0 ? <EmptyJournal /> : null}

      {notes.length > 0 ? (
        <>
          <div className="relative">
            <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-faint" />
            <input
              type="search"
              aria-label="Chercher dans le journal"
              placeholder="Chercher : bloc, manchette, ce qu’on m’a dit…"
              value={state.query}
              onChange={(e) => set({ query: e.target.value })}
              className={cx(inputClass, 'pl-11')}
            />
          </div>
          <div className="vt-noscroll -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Filtrer par étiquette">
            {FILTRES.map((f) => (
              <ToggleChip key={f} pressed={state.filtre === f} onClick={() => set({ filtre: f })}>
                {FILTRE_LABELS[f]}
                {f === 'questions' && openCount ? ` (${openCount})` : ''}
              </ToggleChip>
            ))}
          </div>
          <div className="flex gap-2">
            <select
              aria-label="Sujet"
              value={state.sujet}
              onChange={(e) => set({ sujet: e.target.value as Sujet | 'tous' })}
              className={cx(inputClass, 'h-11 min-w-0 flex-1 text-sm')}
            >
              <option value="tous">Tous les sujets</option>
              {SUJETS.map((s) => (
                <option key={s} value={s}>
                  {SUJET_LABELS[s]}
                </option>
              ))}
            </select>
            <select
              aria-label="Période"
              value={state.periode}
              onChange={(e) => set({ periode: e.target.value as Periode })}
              className={cx(inputClass, 'h-11 min-w-0 flex-1 text-sm')}
            >
              {PERIODES.map((p) => (
                <option key={p} value={p}>
                  {PERIODE_LABELS[p]}
                </option>
              ))}
            </select>
          </div>

          {state.filtre === 'questions' ? (
            <QuestionsView notes={filterNotes(notes, { ...state, filtre: 'tout', sujet: 'tous' })} sujet={state.sujet} />
          ) : list.length ? (
            <div className="flex flex-col gap-3" data-testid="fil-journal">
              {list.map((n) => (
                <NoteCard key={n.id} note={n} ai={ai} online={online} />
              ))}
            </div>
          ) : (
            <Card>
              <p className="m-0 text-[15px] text-soft">Aucune note ne correspond.</p>
              {filtered ? (
                <div>
                  <Button variant="ghost" className="px-0" onClick={() => feedState.set(INITIAL)}>
                    Tout afficher
                  </Button>
                </div>
              ) : null}
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function hashQuery(): URLSearchParams {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '');
}

export default function Journal() {
  const sub = useSubPath();
  if (sub[0] === 'nouvelle') {
    const kind = (NOTE_KINDS as readonly string[]).includes(sub[1] ?? '') ? (sub[1] as Note['kind']) : 'rapide';
    const seanceId = hashQuery().get('seance');
    return <Composer key={kind} initialKind={kind} autoStart={hashQuery().get('micro') === '1'} {...(seanceId ? { seanceId } : {})} />;
  }
  if (sub[0] === 'note' && sub[1]) return <NoteDetail key={sub[1]} id={sub[1]} />;
  return <Feed />;
}
