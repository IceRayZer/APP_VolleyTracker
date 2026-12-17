import { useEffect, useId, useRef, useState } from 'react';
import { href } from '../../app/router';
import { MicIcon, StopIcon } from '../../components/icons';
import { LiveEditor, type LiveEditorHandle } from '../../components/LiveEditor';
import { Screen } from '../../components/Shell';
import { Banner, Button, Card, cx, Eyebrow, inputClass, Segmented } from '../../components/ui';
import { isoDay } from '../../lib/data/dates';
import type { Contexte, Note } from '../../lib/data/schemas';
import { POSTE_LABELS, POSTES, type Poste } from '../../lib/data/vocab';
import {
  DEFAULT_LIVE_MODEL,
  DictationError,
  ENGINES,
  engineAvailability,
  type DictationSession,
  type DictationState,
  type EngineId,
} from '../../lib/dictation';
import {
  canRecord,
  formatDuration,
  mergeRecordings,
  recordMicOnly,
  recordStream,
  type Recorder,
  type Recording,
} from '../../lib/journal/audio';
import { saveNote } from '../../lib/journal/notes';
import { log } from '../../lib/log/techlog';
import { useOnline } from '../../lib/platform/online';
import { useSecrets } from '../../lib/store/secrets';
import { useSettings } from '../../lib/store/settings';
import { ContextFields, KIND_LABELS, ToggleChip } from './parts';

/**
 * Écrire une note : dictée en direct (le texte s'écrit pendant que tu parles, corrigeable sans couper
 * le micro), ou clavier, ou audio seul quand il n'y a pas de réseau. La note est gardée tout de suite ;
 * transcription et étiquettes suivent dès que possible.
 */

type Phase = DictationState | 'recording';
const ACTIVE: Phase[] = ['connecting', 'listening', 'reconnecting', 'stopping', 'recording'];

interface SectionDef {
  key: string;
  label?: string;
  placeholder: string;
}

const BILAN: SectionDef[] = [
  { key: 'marche', label: 'Ce qui a marché', placeholder: 'Ce que tu as réussi, tes progrès…' },
  { key: 'coince', label: 'Ce qui a coincé', placeholder: 'Ce qui a raté, ce qui t’a gêné…' },
  { key: 'dit', label: 'Ce qu’on m’a dit', placeholder: 'Conseils du coach, remarques des coéquipiers…' },
];

function sectionsFor(kind: Note['kind'], oneGo: boolean): SectionDef[] {
  if (kind === 'bilan' && !oneGo) return BILAN;
  if (kind === 'match') {
    return [{ key: 'main', label: 'Ton ressenti', placeholder: 'Comment tu as joué, ce qui a marché, ce qui a coincé…' }];
  }
  if (kind === 'bilan') {
    return [{ key: 'main', placeholder: 'Raconte tout d’une traite : ce qui a marché, ce qui a coincé, ce qu’on t’a dit…' }];
  }
  return [{ key: 'main', placeholder: 'Raconte : ce qui a marché, ce qui a coincé, ce qu’on t’a dit…' }];
}

type Part = Recording & { live: boolean };

interface MatchInfo {
  adversaire?: string;
  score?: string;
  resultat?: 'victoire' | 'defaite' | 'nul';
  poste?: Poste;
}

export function Composer({ initialKind, autoStart, seanceId }: { initialKind: Note['kind']; autoStart: boolean; seanceId?: string }) {
  const id = useId();
  const settings = useSettings();
  const secrets = useSecrets();
  const online = useOnline();

  const [kind, setKind] = useState<Note['kind']>(initialKind);
  const [oneGo, setOneGo] = useState(false);
  const [carry, setCarry] = useState('');
  const [day, setDay] = useState(() => isoDay());
  // Bilan d'une séance du mode séance : c'était une séance perso.
  const [contexte, setContexte] = useState<Contexte>(seanceId ? { seance: 'perso' } : {});
  const [match, setMatch] = useState<MatchInfo>({});
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [hasText, setHasText] = useState(false);
  const [parts, setParts] = useState<Part[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [engineUsed, setEngineUsed] = useState<EngineId | 'audio' | null>(null);

  const sections = sectionsFor(kind, oneGo);
  const editors = useRef<Record<string, LiveEditorHandle | null>>({});
  const texts = useRef<Record<string, string>>({});
  const target = useRef<string>(sections[0]?.key ?? 'main');
  const session = useRef<DictationSession | null>(null);
  const liveRecorder = useRef<Recorder | null>(null);
  const audioRecorder = useRef<Recorder | null>(null);
  const finishing = useRef<Promise<void> | null>(null);
  const partsRef = useRef<Part[]>([]);
  const transcript = useRef<Note['transcript'] | null>(null);
  const typed = useRef(false);
  const startedAt = useRef(0);
  const autoStarted = useRef(false);

  const active = ACTIVE.includes(phase);
  const ctx = { online, geminiKey: secrets.keys.gemini.state };
  const preferred = settings.dictation.engine;
  const order: EngineId[] = preferred === 'gemini-live' ? ['gemini-live', 'web-speech'] : ['web-speech', 'gemini-live'];
  const liveEngine = order.find((e) => engineAvailability(e, ctx).ok) ?? null;
  const recordable = canRecord();
  const canStart = liveEngine !== null || recordable;
  const hasContent = hasText || parts.length > 0 || active;

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setElapsed(performance.now() - startedAt.current), 250);
    return () => clearInterval(t);
  }, [active]);

  // En quittant l'écran : on coupe le micro.
  useEffect(
    () => () => {
      void session.current?.stop();
      void audioRecorder.current?.stop();
      void liveRecorder.current?.stop();
    },
    [],
  );

  const addPart = (part: Part) => {
    partsRef.current = [...partsRef.current, part];
    setParts(partsRef.current);
  };

  const editor = () => editors.current[target.current] ?? editors.current[sections[0]?.key ?? 'main'] ?? null;

  const focusSection = (key: string) => {
    if (key === target.current) return;
    // L'aperçu en cours suit le curseur : la phrase s'écrira dans la nouvelle case.
    editors.current[target.current]?.setInterim('');
    target.current = key;
  };

  /**
   * Fin d'une dictée en direct : l'audio rejoint la note. Si la dictée a échoué avant d'écrire quoi que
   * ce soit (réseau coupé, clé refusée…), cet audio sera transcrit plus tard comme une note hors ligne.
   */
  const finishLive = async (outcome: { failed: boolean; gotText: boolean }) => {
    session.current = null;
    const rec = liveRecorder.current;
    liveRecorder.current = null;
    if (!rec) return;
    const r = await rec.stop();
    if (r) addPart({ ...r, live: !(outcome.failed && !outcome.gotText) });
  };

  const startLive = async (engineId: EngineId) => {
    transcript.current =
      engineId === 'gemini-live'
        ? {
            engine: 'gemini-live',
            model: settings.dictation.model ?? DEFAULT_LIVE_MODEL,
            mode: settings.dictation.mode,
            at: Date.now(),
          }
        : { engine: 'web-speech', at: Date.now() };
    setEngineUsed(engineId);
    const outcome = { failed: false, gotText: false };
    session.current = await ENGINES[engineId].start({
      onInterim: (t) => editor()?.setInterim(t),
      onFinal: (t, continuation) => {
        if (t.trim()) outcome.gotText = true;
        editor()?.commit(t, continuation);
      },
      onState: (s) => {
        setPhase(s);
        if (s === 'idle') finishing.current = finishLive(outcome);
      },
      onError: (e) => {
        outcome.failed = true;
        setError(
          liveRecorder.current && !outcome.gotText
            ? `${e.message} L’audio est gardé : il sera transcrit plus tard.`
            : e.message,
        );
        void log('warn', 'journal', e.message, e.detail);
      },
      ...(recordable
        ? {
            onStream: (stream: MediaStream) => {
              try {
                liveRecorder.current = recordStream(stream);
              } catch (err) {
                void log('warn', 'journal', 'Audio d’origine non enregistré', err);
              }
            },
          }
        : {}),
    });
  };

  const start = async () => {
    setError(null);
    setElapsed(0);
    startedAt.current = performance.now();
    try {
      if (liveEngine) {
        await startLive(liveEngine);
      } else if (recordable) {
        audioRecorder.current = await recordMicOnly();
        setEngineUsed('audio');
        setPhase('recording');
      }
    } catch (err) {
      const message = err instanceof DictationError ? err.message : 'Impossible de démarrer le micro.';
      setError(message);
      setPhase('idle');
      session.current = null;
      void finishLive({ failed: true, gotText: false });
      void log('warn', 'journal', message, err instanceof DictationError ? err.detail : err);
    }
  };

  const stop = async () => {
    if (session.current) {
      await session.current.stop();
      await finishing.current;
    }
    if (audioRecorder.current) {
      const rec = audioRecorder.current;
      audioRecorder.current = null;
      const r = await rec.stop();
      if (r) addPart({ ...r, live: false });
      setPhase('idle');
    }
  };

  useEffect(() => {
    if (!autoStart || autoStarted.current || !canStart) return;
    autoStarted.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const buildText = (): string => {
    const read = (key: string) => (editors.current[key]?.getText() ?? texts.current[key] ?? '').trim();
    if (sections.length === 1) return read(sections[0]?.key ?? 'main');
    return sections
      .map((s) => {
        const t = read(s.key);
        return t ? `${s.label} : ${t}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
  };

  const switchKind = (next: Note['kind'], nextOneGo = oneGo) => {
    setCarry(buildText());
    texts.current = {};
    editors.current = {};
    setKind(next);
    setOneGo(nextOneGo);
    target.current = sectionsFor(next, nextOneGo)[0]?.key ?? 'main';
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await stop();
      const text = buildText();
      const all = partsRef.current;
      const offline = all.filter((p) => !p.live);
      const live = all.filter((p) => p.live);
      // Une partie enregistrée sans réseau doit être transcrite : c'est elle qu'on garde.
      const keep = offline.length ? offline : live;
      let recording: Recording | null = null;
      try {
        recording = await mergeRecordings(keep);
      } catch (err) {
        void log('warn', 'journal', 'Assemblage des enregistrements impossible, je garde le premier', err);
        recording = keep[0] ?? null;
      }
      if (!text && !recording) {
        setError('Rien à enregistrer : parle ou écris quelque chose.');
        return;
      }
      const note = await saveNote({
        kind,
        day,
        text,
        edited: typed.current && transcript.current !== null,
        ...(transcript.current ? { transcript: transcript.current } : {}),
        contexte: kind === 'match' ? { ...contexte, seance: 'match' } : contexte,
        ...(kind === 'match' ? { match } : {}),
        ...(recording ? { recording } : {}),
        needsTranscription: offline.length > 0,
        ...(seanceId ? { seanceId } : {}),
      });
      void log('info', 'journal', `Note enregistrée (${note.kind}, ${note.text.length} caractères${recording ? ', avec audio' : ''})`);
      window.location.replace(href('journal', 'note', note.id));
    } catch (err) {
      setError('La note n’a pas pu être enregistrée. Réessaie.');
      void log('error', 'journal', 'Enregistrement de la note impossible', err);
    } finally {
      setSaving(false);
    }
  };

  const leave = async () => {
    await stop();
    window.location.hash = href('journal');
  };

  const status = (() => {
    switch (phase) {
      case 'connecting':
        return 'Connexion…';
      case 'listening':
        return `Je t’écoute · ${formatDuration(elapsed)}`;
      case 'reconnecting':
        return 'Reconnexion… je garde le son.';
      case 'stopping':
        return 'Je termine la phrase…';
      case 'recording':
        return `Enregistrement · ${formatDuration(elapsed)}`;
      default:
        if (!canStart) return 'Micro indisponible : écris ta note.';
        return liveEngine ? 'Touche le micro et parle, ou écris.' : 'Sans réseau : le micro garde l’audio.';
    }
  })();

  const offlineParts = parts.filter((p) => !p.live);
  const kinds: Array<{ value: Note['kind']; label: string }> = [
    { value: 'rapide', label: 'Rapide' },
    { value: 'bilan', label: 'Bilan' },
    { value: 'match', label: 'Match' },
  ];

  return (
    <Screen
      title={KIND_LABELS[kind]}
      route="journal"
      back
      onBack={() => (hasContent ? setConfirmLeave(true) : void leave())}
      banners={false}
      footer={
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-5 pt-2 pb-3">
          <p
            role="status"
            data-testid="etat-dictee"
            className="m-0 flex min-h-5 items-center justify-center gap-2 text-center text-sm text-muted"
          >
            {phase === 'listening' || phase === 'recording' ? (
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-danger" aria-hidden="true" />
            ) : null}
            {status}
          </p>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <span />
            <button
              type="button"
              aria-label={active ? 'Arrêter le micro' : 'Démarrer le micro'}
              disabled={(!active && !canStart) || phase === 'stopping' || saving}
              onClick={() => void (active ? stop() : start())}
              className={cx(
                'flex h-16 w-16 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40',
                active ? 'bg-danger text-white' : 'bg-accent text-on-accent',
              )}
            >
              {active ? <StopIcon size={26} /> : <MicIcon size={28} strokeWidth={2.2} />}
            </button>
            <div className="flex justify-end">
              <Button variant="primary" disabled={saving || !hasContent} onClick={() => void save()}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
            </div>
          </div>
        </div>
      }
    >
      {confirmLeave ? (
        <Banner
          tone="danger"
          action={
            <div className="flex shrink-0 gap-2">
              <button type="button" className="min-h-11 font-semibold underline" onClick={() => void leave()}>
                Abandonner
              </button>
              <button type="button" className="min-h-11 underline" onClick={() => setConfirmLeave(false)}>
                Continuer
              </button>
            </div>
          }
        >
          Abandonner cette note ? Ce que tu as dit ou écrit sera perdu.
        </Banner>
      ) : null}

      <div className={cx('flex flex-col gap-3', active && 'pointer-events-none opacity-60')}>
        <Segmented label="Type de note" value={kind} options={kinds} onChange={(k) => switchKind(k)} />
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor={`${id}-jour`} className="shrink-0 text-sm text-soft">
          Jour de la séance
        </label>
        <input
          id={`${id}-jour`}
          type="date"
          value={day}
          max={isoDay()}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className={cx(inputClass, 'h-11 w-auto flex-1')}
        />
      </div>

      {kind === 'match' ? (
        <Card>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-adv`} className="text-sm text-soft">
                Adversaire
              </label>
              <input
                id={`${id}-adv`}
                className={inputClass}
                value={match.adversaire ?? ''}
                onChange={(e) => setMatch({ ...match, adversaire: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-score`} className="text-sm text-soft">
                Score
              </label>
              <input
                id={`${id}-score`}
                className={inputClass}
                placeholder="25-20, 22-25…"
                value={match.score ?? ''}
                onChange={(e) => setMatch({ ...match, score: e.target.value })}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Résultat">
            {(
              [
                ['victoire', 'Victoire'],
                ['defaite', 'Défaite'],
                ['nul', 'Nul'],
              ] as const
            ).map(([value, label]) => (
              <ToggleChip
                key={value}
                pressed={match.resultat === value}
                onClick={() => {
                  const { resultat: _r, ...rest } = match;
                  setMatch(match.resultat === value ? rest : { ...rest, resultat: value });
                }}
              >
                {label}
              </ToggleChip>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-poste`} className="text-sm text-soft">
              Poste joué
            </label>
            <select
              id={`${id}-poste`}
              className={inputClass}
              value={match.poste ?? ''}
              onChange={(e) => {
                const { poste: _p, ...rest } = match;
                setMatch(e.target.value ? { ...rest, poste: e.target.value as Poste } : rest);
              }}
            >
              <option value="">Pas précisé</option>
              {POSTES.map((p) => (
                <option key={p} value={p}>
                  {POSTE_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </Card>
      ) : null}

      {kind === 'bilan' ? (
        <div className="flex items-center justify-between gap-2">
          <Eyebrow>{oneGo ? 'D’une traite' : 'Trois questions'}</Eyebrow>
          <button
            type="button"
            disabled={active}
            className="min-h-11 text-sm font-medium text-accent-ink underline disabled:opacity-50"
            onClick={() => switchKind('bilan', !oneGo)}
          >
            {oneGo ? 'Répondre question par question' : 'Tout raconter d’une traite'}
          </button>
        </div>
      ) : null}

      {sections.map((s, i) => (
        <div key={`${kind}-${oneGo}-${s.key}`} className="flex flex-col gap-2">
          {s.label ? <span className="text-[15px] font-semibold">{s.label}</span> : null}
          <LiveEditor
            ref={(h) => {
              editors.current[s.key] = h;
            }}
            placeholder={s.placeholder}
            label={s.label ?? 'Ta note'}
            testId={sections.length === 1 ? 'editeur-dictee' : `editeur-${s.key}`}
            compact={sections.length > 1}
            {...(i === 0 && carry ? { initialText: carry } : {})}
            onFocus={() => focusSection(s.key)}
            onUserEdit={() => {
              typed.current = true;
            }}
            onTextChange={(t) => {
              texts.current[s.key] = t;
              setHasText(Object.values(texts.current).some((v) => v.trim().length > 0));
            }}
          />
        </div>
      ))}

      {!liveEngine && recordable && phase === 'idle' && offlineParts.length === 0 ? (
        <p className="m-0 text-sm leading-snug text-muted">
          {online
            ? 'Dictée en direct indisponible (clé IA absente ou verrouillée) : le micro enregistre l’audio, il sera transcrit dès que ta clé sera là.'
            : 'Hors ligne : le micro enregistre l’audio, et le texte arrivera tout seul au retour du réseau.'}
        </p>
      ) : null}
      {offlineParts.length ? (
        <Banner tone="warn" icon={<MicIcon size={18} />}>
          {offlineParts.length === 1 ? 'Audio gardé' : `${offlineParts.length} enregistrements gardés`} (
          {formatDuration(offlineParts.reduce((n, p) => n + p.durationMs, 0))}) : il sera transcrit et ajouté à ta
          note dès que le réseau et ta clé IA seront là.
        </Banner>
      ) : null}
      {engineUsed === 'web-speech' ? (
        <p className="m-0 text-xs leading-snug text-faint">
          Dictée du navigateur : l’audio d’origine n’est pas gardé avec ce moteur.
        </p>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <details className="rounded-2xl border border-line bg-surface p-4">
        <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Contexte (facultatif)</summary>
        <div className="mt-3">
          <ContextFields value={contexte} onChange={setContexte} showSeance={kind !== 'match'} />
        </div>
      </details>
    </Screen>
  );
}
