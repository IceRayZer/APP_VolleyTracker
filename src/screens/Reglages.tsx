import { useEffect, useId, useState, type ReactNode } from 'react';
import { ROADMAP } from '../app/roadmap';
import { href, navigate, useSubPath } from '../app/router';
import { BackupCard } from '../components/BackupCard';
import { InviterCard } from '../components/InviterCard';
import { SyncCard } from '../components/SyncCard';
import { InstallCard } from '../components/InstallCard';
import { KeyCard } from '../components/KeyCard';
import { LockCard } from '../components/LockCard';
import { ProfilCard } from '../components/ProfilCard';
import { CheckIcon, ChevronIcon, CopyIcon, ExternalIcon } from '../components/icons';
import { Screen } from '../components/Shell';
import { Button, Card, Chip, cx, Eyebrow, inputClass, LinkButton, Segmented } from '../components/ui';
import { ai, useAIMode } from '../lib/ai';
import { defaultModel, TASK_LABELS, TASKS } from '../lib/ai/models';
import type { AITask } from '../lib/ai/types';
import { buildReport } from '../lib/log/report';
import { clearLogs, formatEntry, logVersion, recentLogs } from '../lib/log/techlog';
import { formatBytes, storageInfo, type StorageInfo } from '../lib/platform/device';
import type { LogEntry, ProviderId } from '../lib/store/db';
import { useObservable } from '../lib/store/observable';
import { updateSettings, useSettings } from '../lib/store/settings';

const REPO_URL = 'https://github.com/IceRayZer/APP_VolleyTracker';

function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <h2 id={id} className="m-0 font-display text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function AIStatusCard() {
  const mode = useAIMode();
  const cooldowns = useObservable(ai.cooldowns);
  const paused = Object.entries(cooldowns).filter(([, until]) => (until ?? 0) > Date.now());
  const tone = mode.level === 'complet' ? 'ok' : mode.level === 'secours' ? 'info' : 'accent';
  return (
    <Card tone="raised">
      <div className="flex items-center gap-2">
        <Chip tone={tone}>{mode.label}</Chip>
      </div>
      <p className="m-0 text-[15px] leading-relaxed text-soft">{mode.detail}</p>
      {paused.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {paused.map(([p, until]) => (
            <span key={p} className="text-sm text-muted">
              {p} en pause jusqu’à{' '}
              {new Date(until ?? 0).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          ))}
          <Button variant="ghost" className="min-h-10" onClick={() => ai.clearCooldowns()}>
            Réessayer maintenant
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function ModelOverrides() {
  const settings = useSettings();
  const baseId = useId();
  const [draft, setDraft] = useState(settings.modelOverrides);
  const [saved, setSaved] = useState(false);
  const providers: Array<{ id: ProviderId; label: string }> = [
    { id: 'gemini', label: 'Gemini' },
    { id: 'groq', label: 'Groq' },
  ];

  function setValue(p: ProviderId, task: AITask, value: string) {
    setSaved(false);
    setDraft((d) => {
      const next = { ...d[p] };
      if (value.trim()) next[task] = value.trim();
      else delete next[task];
      return { ...d, [p]: next };
    });
  }

  return (
    <details className="rounded-2xl border border-line bg-surface p-4">
      <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Modèles (réglage avancé)</summary>
      <div className="mt-3 flex flex-col gap-4">
        <p className="m-0 text-sm leading-snug text-muted">
          Laisse vide pour le choix automatique. À remplir seulement si Google ou Groq renomme un modèle.
        </p>
        {providers.map((p) => (
          <div key={p.id} className="flex flex-col gap-2">
            <Eyebrow>{p.label}</Eyebrow>
            {TASKS.map((task) => {
              const id = `${baseId}-${p.id}-${task}`;
              const auto = settings.resolvedModels[p.id][task] ?? defaultModel(p.id, task);
              return (
                <div key={task} className="flex flex-col gap-1">
                  <label htmlFor={id} className="text-sm text-soft">
                    {TASK_LABELS[task]}
                  </label>
                  <input
                    id={id}
                    className={inputClass}
                    placeholder={`auto : ${auto}`}
                    autoCapitalize="off"
                    spellCheck={false}
                    value={draft[p.id][task] ?? ''}
                    onChange={(e) => setValue(p.id, task, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={() => void updateSettings({ modelOverrides: draft }).then(() => setSaved(true))}
          >
            Enregistrer
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              const empty = { gemini: {}, groq: {} };
              setDraft(empty);
              void updateSettings({ modelOverrides: empty }).then(() => setSaved(true));
            }}
          >
            Tout remettre en automatique
          </Button>
          {saved ? (
            <span role="status" className="flex items-center gap-1 text-sm text-ok">
              <CheckIcon size={16} /> Enregistré
            </span>
          ) : null}
        </div>
      </div>
    </details>
  );
}

function Appearance() {
  const settings = useSettings();
  return (
    <Card>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-soft">Thème</span>
        <Segmented
          label="Thème"
          value={settings.theme}
          options={[
            { value: 'dark', label: 'Sombre' },
            { value: 'light', label: 'Clair' },
          ]}
          onChange={(theme) => void updateSettings({ theme })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-soft">Taille du texte</span>
        <Segmented
          label="Taille du texte"
          value={settings.textSize}
          options={[
            { value: 'normal', label: 'Normale' },
            { value: 'large', label: 'Grande' },
            { value: 'xlarge', label: 'Très grande' },
          ]}
          onChange={(textSize) => void updateSettings({ textSize })}
        />
      </div>
    </Card>
  );
}

function StorageCard() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  useEffect(() => {
    void storageInfo().then(setInfo);
  }, []);
  return (
    <Card>
      <InstallCard />
      {info ? (
        <p className="m-0 text-sm text-muted">
          Espace utilisé : {formatBytes(info.usage)} sur {formatBytes(info.quota)} disponibles pour l’app.
        </p>
      ) : null}
    </Card>
  );
}

function TechLog() {
  const version = useObservable(logVersion);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);

  useEffect(() => {
    void recentLogs(50).then(setEntries);
  }, [version]);

  async function copy() {
    const report = await buildReport();
    try {
      await navigator.clipboard.writeText(report);
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
  }

  return (
    <Card>
      <p className="m-0 text-sm leading-snug text-muted">
        Erreurs IA, état du stockage et de l’installation. Il reste sur ton appareil ; les clés y sont toujours
        masquées.
      </p>
      <div className="vt-scroll max-h-64 overflow-y-auto rounded-xl bg-bg p-3 font-mono text-xs leading-relaxed" data-testid="journal-technique">
        {entries.length === 0 ? (
          <span className="text-faint">Rien à signaler pour l’instant.</span>
        ) : (
          entries.map((e) => (
            <div
              key={e.id}
              className={cx(
                'break-words',
                e.level === 'error' ? 'text-danger' : e.level === 'warn' ? 'text-accent-text' : 'text-soft',
              )}
            >
              {formatEntry(e)}
            </div>
          ))
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void copy()}>
          <CopyIcon size={18} /> Copier le rapport
        </Button>
        <Button variant="ghost" onClick={() => void clearLogs()}>
          Vider
        </Button>
        {copied === 'ok' ? <span className="text-sm text-ok">Copié.</span> : null}
        {copied === 'fail' ? <span className="text-sm text-danger">Copie refusée par le navigateur.</span> : null}
      </div>
    </Card>
  );
}

function About() {
  return (
    <Card>
      <p className="m-0 text-sm text-muted">
        Version {__APP_VERSION__} · {__COMMIT__} · construite le{' '}
        {new Date(__BUILD_DATE__).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
      <div className="flex flex-col gap-2">
        <Eyebrow>Feuille de route</Eyebrow>
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {ROADMAP.map((s) => (
            <li key={s.n} className="flex items-center gap-3 text-sm">
              <span
                className={cx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  s.current ? 'bg-accent text-on-accent' : s.done ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted',
                )}
              >
                {s.n}
              </span>
              <span className={s.current ? 'font-semibold text-text' : 'text-soft'}>
                {s.title}
                {s.current ? ' (en cours)' : ''}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line px-4 text-[15px] text-text no-underline hover:bg-surface-2"
        >
          Code source <ExternalIcon size={16} />
        </a>
        <Button
          variant="ghost"
          onClick={() => {
            void updateSettings({ onboardingDone: false }).then(() => navigate('coach'));
          }}
        >
          Revoir l’accueil
        </Button>
      </div>
    </Card>
  );
}

function DictationCard() {
  const settings = useSettings();
  const d = settings.dictation;
  return (
    <Card>
      <span className="text-[15px] font-medium">Moteur de dictée</span>
      <Segmented
        label="Moteur de dictée"
        value={d.engine}
        options={[
          { value: 'gemini-live', label: 'Gemini en direct' },
          { value: 'web-speech', label: 'Navigateur' },
        ]}
        onChange={(engine) => void updateSettings({ dictation: { ...d, engine } })}
      />
      {d.engine === 'gemini-live' ? (
        <Segmented
          label="Ponctuation"
          value={d.mode}
          options={[
            { value: 'SMART', label: 'Ponctuée' },
            { value: 'VERBATIM', label: 'Mot à mot' },
          ]}
          onChange={(mode) => void updateSettings({ dictation: { ...d, mode } })}
        />
      ) : null}
      <p className="m-0 text-sm leading-snug text-muted">
        Gemini en direct écrit avec la ponctuation et garde l’audio d’origine. Sans réseau, le Journal enregistre
        l’audio seul et le transcrit plus tard.
      </p>
      <LinkButton href={href('banc')} className="justify-between">
        Banc d’essai de la dictée <ChevronIcon size={18} />
      </LinkButton>
    </Card>
  );
}

export default function Reglages() {
  const sub = useSubPath();
  useEffect(() => {
    // #/reglages/profil : on arrive directement sur le profil (lien du Coach).
    if (sub[0]) document.getElementById(`reglages-${sub[0]}`)?.scrollIntoView({ block: 'start' });
  }, [sub]);
  return (
    <Screen title="Réglages" route="reglages" back showAI={false}>
      <Section title="Mon profil de joueur" id="reglages-profil">
        <Card>
          <ProfilCard />
        </Card>
      </Section>
      <Section title="Intelligence artificielle">
        <AIStatusCard />
        <Card>
          <KeyCard provider="gemini" />
        </Card>
        <Card>
          <KeyCard provider="groq" />
        </Card>
        <Card>
          <LockCard />
        </Card>
        <ModelOverrides />
        <LinkButton href={href('coach', 'essai')} className="justify-between">
          Essai du Coach : 20 questions types <ChevronIcon size={18} />
        </LinkButton>
      </Section>
      <Section title="Dictée">
        <DictationCard />
      </Section>
      <Section title="Apparence">
        <Appearance />
      </Section>
      <Section title="Mes données" id="reglages-donnees">
        <Card>
          <BackupCard />
        </Card>
        <Card>
          <SyncCard />
        </Card>
      </Section>
      <Section title="Inviter un ami" id="reglages-inviter">
        <Card>
          <InviterCard />
        </Card>
      </Section>
      <Section title="Appareil et stockage">
        <StorageCard />
      </Section>
      <Section title="Journal technique">
        <TechLog />
      </Section>
      <Section title="À propos">
        <About />
      </Section>
    </Screen>
  );
}
