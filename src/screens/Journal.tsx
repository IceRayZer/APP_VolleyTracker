import { useEffect, useRef, useState } from 'react';
import { href } from '../app/router';
import { PreviewList } from '../components/ComingSoon';
import { CopyIcon, MicIcon, StopIcon, TrashIcon } from '../components/icons';
import { LiveEditor, type LiveEditorHandle } from '../components/LiveEditor';
import { Screen } from '../components/Shell';
import { Banner, Button, Card, Chip, cx, Eyebrow, Segmented } from '../components/ui';
import {
  buildBenchReport,
  clearTrials,
  countWords,
  detectCapabilities,
  loadTrials,
  saveTrial,
  summarize,
  trialsStore,
  type Capabilities,
  type Trial,
} from '../lib/dictation/bench';
import {
  DEFAULT_LIVE_MODEL,
  DictationError,
  ENGINE_LABELS,
  ENGINES,
  engineAvailability,
  type DictationSession,
  type DictationState,
  type EngineId,
} from '../lib/dictation';
import { log } from '../lib/log/techlog';
import { useOnline } from '../lib/platform/online';
import { useObservable } from '../lib/store/observable';
import { useSecrets } from '../lib/store/secrets';
import { updateSettings, useSettings } from '../lib/store/settings';

const ACTIVE: DictationState[] = ['connecting', 'listening', 'reconnecting', 'stopping'];

interface Metrics {
  startAt: number;
  firstTextAt: number | null;
  finals: number;
  edits: number;
  debug: string[];
  error?: string;
  engine: EngineId;
  mode?: 'SMART' | 'VERBATIM';
  model?: string;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}

function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function StatusLine({ state, elapsed }: { state: DictationState; elapsed: number }) {
  const label: Record<DictationState, string> = {
    idle: 'Touche le micro et parle normalement.',
    connecting: 'Connexion…',
    listening: `Je t’écoute · ${formatClock(elapsed)}`,
    reconnecting: 'Reconnexion… je garde le son en attendant.',
    stopping: 'Je termine la phrase…',
  };
  return (
    <p role="status" className="m-0 flex items-center gap-2 text-sm text-muted" data-testid="etat-dictee">
      {state === 'listening' ? (
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
      ) : null}
      {label[state]}
    </p>
  );
}

function RatingCard({
  trial,
  onSave,
  onDiscard,
}: {
  trial: Trial;
  onSave: (t: Trial) => void;
  onDiscard: () => void;
}) {
  const [rating, setRating] = useState<number | null>(null);
  const [context, setContext] = useState<Trial['context']>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);
  return (
    <div ref={boxRef}>
    <Card tone="raised">
      <span className="text-sm font-semibold text-accent-text">Comment c’était ?</span>
      <p className="m-0 text-sm text-muted">
        {trial.words} mots en {Math.round(trial.durationMs / 1000)} s
        {trial.firstTextMs !== null ? `, premiers mots affichés après ${(trial.firstTextMs / 1000).toFixed(1).replace('.', ',')} s` : ''}
        {trial.edits ? `, ${plural(trial.edits, 'correction')} à la main` : ''}.
      </p>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-soft">Tu parlais…</span>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['calme', 'Au calme'],
              ['essouffle', 'Essoufflé'],
              ['bruit', 'Avec du bruit'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={context === value}
              onClick={() => setContext(value)}
              className={cx(
                'min-h-11 rounded-full border px-4 text-sm',
                context === value ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line text-soft',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-soft">Ta note, de 1 (inutilisable) à 5 (parfait)</span>
        <div className="flex gap-2" role="radiogroup" aria-label="Note de l’essai">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              onClick={() => setRating(n)}
              className={cx(
                'h-12 w-12 rounded-xl border text-base font-semibold',
                rating !== null && n <= rating ? 'border-accent bg-accent text-on-accent' : 'border-line text-soft',
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={rating === null} onClick={() => onSave({ ...trial, rating, context })}>
          Enregistrer l’essai
        </Button>
        <Button variant="ghost" onClick={onDiscard}>
          Ne pas garder
        </Button>
      </div>
      <p className="m-0 text-xs leading-snug text-faint">
        Pour bien choisir, essaie les deux moteurs au calme, essoufflé après l’effort et avec du bruit.
      </p>
    </Card>
    </div>
  );
}

function Results({ caps }: { caps: Capabilities | null }) {
  const trials = useObservable(trialsStore);
  const [copied, setCopied] = useState(false);
  const summary = summarize(trials);
  if (trials.length === 0) return null;
  return (
    <Card>
      <h2 className="m-0 font-display text-[17px] font-semibold">Résultats du banc d’essai</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {summary.map((s) => (
          <li key={s.engine} className="flex flex-col gap-0.5 rounded-xl bg-surface-2 px-3 py-2.5">
            <span className="text-[15px] font-semibold">{ENGINE_LABELS[s.engine]}</span>
            <span className="text-sm text-muted">
              {plural(s.count, 'essai')} · note {s.avgRating ?? '–'}/5 · premiers mots{' '}
              {s.medianFirstTextMs !== null ? `${(s.medianFirstTextMs / 1000).toFixed(1).replace('.', ',')} s` : '–'} ·{' '}
              {s.editsPer100Words ?? '–'} corrections / 100 mots
            </span>
          </li>
        ))}
      </ul>
      <details>
        <summary className="min-h-8 cursor-pointer text-sm text-soft">
          {trials.length === 1 ? 'Voir l’essai' : `Voir les ${trials.length} essais`}
        </summary>
        <ul className="mt-2 flex list-none flex-col gap-2 p-0">
          {trials.map((t) => (
            <li key={t.id} className="flex flex-col gap-1 border-t border-line pt-2 text-sm">
              <span className="text-muted">
                {new Date(t.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} ·{' '}
                {ENGINE_LABELS[t.engine]}
                {t.mode === 'VERBATIM' ? ' (mot à mot)' : ''} · {t.rating ?? '–'}/5
                {t.error ? ` · erreur ${t.error}` : ''}
              </span>
              <span className="line-clamp-3 text-soft">{t.text || '(vide)'}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() =>
            void navigator.clipboard
              .writeText(buildBenchReport(trials, caps))
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }
        >
          <CopyIcon size={18} /> Copier le rapport
        </Button>
        <Button variant="ghost" onClick={() => void clearTrials()}>
          Effacer les essais
        </Button>
        {copied ? <span className="text-sm text-ok">Copié : colle-le-moi dans la conversation.</span> : null}
      </div>
    </Card>
  );
}

function CapabilitiesCard({ caps }: { caps: Capabilities | null }) {
  if (!caps) return null;
  const yes = (v: boolean) => (v ? 'oui' : 'non');
  return (
    <details className="rounded-2xl border border-line bg-surface p-4">
      <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Ce que ton appareil sait faire</summary>
      <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-sm text-soft">
        <li>Dictée intégrée au navigateur : {yes(caps.webSpeech)}</li>
        <li>Traitement audio en direct (AudioWorklet) : {yes(caps.audioWorklet)}</li>
        <li>Carte graphique pour l’IA locale (WebGPU) : {caps.webGpu}</li>
        <li>
          Mémoire annoncée : {caps.deviceMemoryGb !== null ? `${caps.deviceMemoryGb} Go` : 'inconnue'} · cœurs : {caps.cores ?? '?'}
        </li>
        <li>
          Stockage : {caps.storageQuota} disponibles, protégé :{' '}
          {caps.storagePersisted === null ? 'inconnu' : yes(caps.storagePersisted)}
        </li>
      </ul>
    </details>
  );
}

export default function Journal() {
  const settings = useSettings();
  const secrets = useSecrets();
  const online = useOnline();
  const engineId = settings.dictation.engine;
  const editor = useRef<LiveEditorHandle>(null);
  const session = useRef<DictationSession | null>(null);
  const metrics = useRef<Metrics | null>(null);
  const [state, setState] = useState<DictationState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState<Trial | null>(null);
  const [hasText, setHasText] = useState(false);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [copied, setCopied] = useState(false);

  const active = ACTIVE.includes(state);
  const availability = engineAvailability(engineId, { online, geminiKey: secrets.keys.gemini.state });

  useEffect(() => {
    void loadTrials();
    void detectCapabilities().then(setCaps);
    return () => {
      void session.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!active || !metrics.current) return;
    const id = setInterval(() => setElapsed(performance.now() - (metrics.current?.startAt ?? 0)), 250);
    return () => clearInterval(id);
  }, [active]);

  const finishTrial = () => {
    const m = metrics.current;
    if (!m) return;
    metrics.current = null;
    session.current = null;
    const text = editor.current?.getText() ?? '';
    const trial: Trial = {
      id: `${Date.now()}`,
      at: Date.now(),
      engine: m.engine,
      ...(m.mode ? { mode: m.mode } : {}),
      ...(m.model ? { model: m.model } : {}),
      durationMs: Math.round(performance.now() - m.startAt),
      firstTextMs: m.firstTextAt !== null ? Math.round(m.firstTextAt - m.startAt) : null,
      finals: m.finals,
      words: countWords(text),
      edits: m.edits,
      rating: null,
      context: null,
      ...(m.error ? { error: m.error } : {}),
      text,
      debug: m.debug,
    };
    void log('info', 'dictee', `Essai ${m.engine} : ${trial.words} mots, premiers mots ${trial.firstTextMs ?? '–'} ms`);
    if (trial.words > 0 || trial.error) setPending(trial);
  };

  const onState = (s: DictationState) => {
    setState(s);
    if (s === 'idle') finishTrial();
  };

  const start = async () => {
    setError(null);
    setPending(null);
    setCopied(false);
    setElapsed(0);
    const m: Metrics = {
      startAt: performance.now(),
      firstTextAt: null,
      finals: 0,
      edits: 0,
      debug: [],
      engine: engineId,
      ...(engineId === 'gemini-live'
        ? { mode: settings.dictation.mode, model: settings.dictation.model ?? DEFAULT_LIVE_MODEL }
        : {}),
    };
    metrics.current = m;
    const markFirst = (t: string) => {
      if (m.firstTextAt === null && t.trim()) m.firstTextAt = performance.now();
    };
    try {
      session.current = await ENGINES[engineId].start({
        onInterim: (t) => {
          markFirst(t);
          editor.current?.setInterim(t);
        },
        onFinal: (t, continuation) => {
          markFirst(t);
          m.finals += 1;
          editor.current?.commit(t, continuation);
        },
        onState,
        onError: (e) => {
          m.error = e.kind;
          setError(e.message);
          void log('warn', 'dictee', e.message, e.detail);
        },
        onDebug: (line) => m.debug.push(line),
      });
    } catch (err) {
      const message = err instanceof DictationError ? err.message : 'Impossible de démarrer la dictée.';
      setError(message);
      metrics.current = null;
      setState('idle');
      void log('warn', 'dictee', message, err instanceof DictationError ? err.detail : err);
    }
  };

  const stop = async () => {
    await session.current?.stop();
  };

  return (
    <Screen
      title="Journal"
      route="journal"
      showAI={false}
      footer={
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-5 py-3">
          <Button
            variant="ghost"
            aria-label="Effacer le texte"
            disabled={!hasText || active}
            onClick={() => {
              editor.current?.clear();
              setPending(null);
            }}
          >
            <TrashIcon size={20} />
          </Button>
          <button
            type="button"
            aria-label={active ? 'Arrêter la dictée' : 'Démarrer la dictée'}
            disabled={(!active && !availability.ok) || state === 'stopping'}
            onClick={() => void (active ? stop() : start())}
            className={cx(
              'flex h-16 w-16 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40',
              active ? 'bg-danger text-white' : 'bg-accent text-on-accent',
            )}
          >
            {active ? <StopIcon size={26} /> : <MicIcon size={28} strokeWidth={2.2} />}
          </button>
          <Button
            variant="ghost"
            aria-label="Copier le texte"
            disabled={!hasText}
            onClick={() =>
              void navigator.clipboard
                .writeText(editor.current?.getText() ?? '')
                .then(() => setCopied(true))
                .catch(() => setCopied(false))
            }
          >
            <CopyIcon size={20} />
          </Button>
        </div>
      }
    >
      <Card tone="raised">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">Étape 2 sur 13</Chip>
          <span className="text-xs text-muted">Banc d’essai de la dictée</span>
        </div>
        <p className="m-0 text-[15px] leading-relaxed text-soft">
          Le texte s’écrit pendant que tu parles. Touche un mot pour le corriger sans couper le micro, puis continue.
        </p>
      </Card>

      <div className={cx('flex flex-col gap-2', active && 'pointer-events-none opacity-60')}>
        <Eyebrow>Moteur</Eyebrow>
        <Segmented
          label="Moteur de dictée"
          value={engineId}
          options={[
            { value: 'gemini-live', label: ENGINE_LABELS['gemini-live'] },
            { value: 'web-speech', label: ENGINE_LABELS['web-speech'] },
          ]}
          onChange={(engine) => void updateSettings({ dictation: { ...settings.dictation, engine } })}
        />
        {engineId === 'gemini-live' ? (
          <Segmented
            label="Ponctuation"
            value={settings.dictation.mode}
            options={[
              { value: 'SMART', label: 'Ponctuée' },
              { value: 'VERBATIM', label: 'Mot à mot' },
            ]}
            onChange={(mode) => void updateSettings({ dictation: { ...settings.dictation, mode } })}
          />
        ) : (
          <p className="m-0 text-xs leading-snug text-faint">
            Gratuite et sans clé, mais en général sans ponctuation sur téléphone.
          </p>
        )}
      </div>

      {!availability.ok && !active ? (
        <Banner
          tone="accent"
          action={
            availability.action === 'reglages' ? (
              <a href={href('reglages')} className="shrink-0 font-semibold text-accent-text underline">
                {secrets.keys.gemini.state === 'locked' ? 'Déverrouiller' : 'Ajouter ma clé'}
              </a>
            ) : undefined
          }
        >
          {availability.reason}
        </Banner>
      ) : null}

      <div className="flex flex-col gap-2">
        <StatusLine state={state} elapsed={elapsed} />
        <LiveEditor
          ref={editor}
          placeholder="Ce qui a marché, ce qui coince, ce qu’on t’a dit…"
          onUserEdit={() => {
            if (metrics.current) metrics.current.edits += 1;
          }}
          onTextChange={(t) => setHasText(t.trim().length > 0)}
        />
        {copied ? <span className="text-sm text-ok">Texte copié.</span> : null}
      </div>

      {error ? <Banner tone="danger">{error}</Banner> : null}

      {pending ? (
        <RatingCard
          trial={pending}
          onSave={(t) => {
            void saveTrial(t);
            setPending(null);
          }}
          onDiscard={() => setPending(null)}
        />
      ) : null}

      <Results caps={caps} />
      <CapabilitiesCard caps={caps} />

      <div className="flex flex-col gap-2 pt-2">
        <Eyebrow>Le Journal de bord complet arrive à l’étape 4</Eyebrow>
        <PreviewList
          items={[
            'Bilan de séance guidé : ce qui a marché, ce qui coince, ce qu’on t’a dit.',
            'Étiquettes automatiques : positif, à travailler, conseil, question…',
            'Notes gardées sur ton appareil, même sans réseau.',
          ]}
        />
      </div>
    </Screen>
  );
}
