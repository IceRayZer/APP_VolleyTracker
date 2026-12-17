import { useState } from 'react';
import { navigate } from '../app/router';
import { InstallCard } from '../components/InstallCard';
import { KeyCard } from '../components/KeyCard';
import { BallMark, CheckIcon, JournalIcon, MicIcon, ProgrammeIcon } from '../components/icons';
import { Button, Card, cx } from '../components/ui';
import { useAIMode } from '../lib/ai';
import { log } from '../lib/log/techlog';
import { requestPersistentStorage } from '../lib/platform/device';
import { updateSettings } from '../lib/store/settings';
import { useSecrets } from '../lib/store/secrets';

const STEPS = ['Bienvenue', 'Installer', 'Clé IA', 'C’est prêt'] as const;

function Dots({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2" aria-label={`Étape ${step + 1} sur ${STEPS.length}`}>
      {STEPS.map((s, i) => (
        <span
          key={s}
          className={cx('h-1.5 rounded-full transition-all', i === step ? 'w-8 bg-accent' : 'w-4 bg-line')}
        />
      ))}
    </div>
  );
}

function Point({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent-ink">
        {icon}
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-sm leading-snug text-muted">{text}</span>
      </div>
    </li>
  );
}

export default function Onboarding() {
  const [step, setStep] = useState(0);
  const mode = useAIMode();
  const secrets = useSecrets();
  const hasKey = secrets.keys.gemini.state === 'ready' || secrets.keys.groq.state === 'ready';

  async function finish() {
    await updateSettings({ onboardingDone: true });
    void log('info', 'accueil', `Accueil terminé (${mode.label})`);
    navigate('coach');
  }

  const next = () => setStep((s) => Math.min(s + 1, STEPS.length - 1));

  return (
    <div className="flex h-full flex-col">
      <main className="vt-scroll pt-safe flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-5 pt-8 pb-6">
          <div className="flex items-center justify-between">
            <Dots step={step} />
            <span className="text-sm text-muted">{STEPS[step]}</span>
          </div>

          {step === 0 ? (
            <>
              <div className="flex flex-col gap-4">
                <BallMark size={64} />
                <h1 className="m-0 font-display text-[32px] leading-tight font-bold">Bienvenue sur VolleyTracker</h1>
                <p className="m-0 text-[17px] leading-relaxed text-soft">
                  Ton carnet de bord et ton coach de volley, dans ta poche. Avant, pendant et après chaque séance.
                </p>
              </div>
              <ul className="m-0 flex list-none flex-col gap-4 p-0">
                <Point
                  icon={<MicIcon size={20} />}
                  title="Note tes séances à la voix"
                  text="Ce qui a marché, ce qui coince, ce qu’on t’a dit. Même sans réseau."
                />
                <Point
                  icon={<JournalIcon size={20} />}
                  title="Vois ta progression"
                  text="Une synthèse de ton journal : ta priorité du moment, tes forces, tes points à travailler."
                />
                <Point
                  icon={<ProgrammeIcon size={20} />}
                  title="Des exercices faits pour toi"
                  text="Technique, placement, renfo, mental : tirés de sources ouvertes et adaptés à ton niveau."
                />
              </ul>
              <p className="m-0 text-sm leading-snug text-faint">
                Gratuit, sans compte. Tes données restent sur ton appareil.
              </p>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <div className="flex flex-col gap-3">
                <h1 className="m-0 font-display text-[28px] leading-tight font-bold">Installe l’app</h1>
                <p className="m-0 text-[16px] leading-relaxed text-soft">
                  Installée, elle s’ouvre en plein écran comme une vraie app, et marche en mode avion au gymnase.
                </p>
              </div>
              <Card>
                <InstallCard />
              </Card>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <div className="flex flex-col gap-3">
                <h1 className="m-0 font-display text-[28px] leading-tight font-bold">Active l’IA gratuite</h1>
                <p className="m-0 text-[16px] leading-relaxed text-soft">
                  Deux minutes, avec ton compte Google (18 ans et plus), sans carte bancaire. Tu peux aussi le faire plus
                  tard : l’app marche sans.
                </p>
              </div>
              <Card>
                <KeyCard provider="gemini" compact />
              </Card>
              {hasKey ? (
                <p className="m-0 text-sm leading-snug text-muted">
                  Astuce : dans les réglages, tu peux protéger ta clé par un code et ajouter une clé Groq de secours.
                </p>
              ) : null}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <div className="flex flex-col gap-3">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-ok-soft text-ok">
                  <CheckIcon size={30} />
                </span>
                <h1 className="m-0 font-display text-[28px] leading-tight font-bold">C’est prêt</h1>
                <p className="m-0 text-[16px] leading-relaxed text-soft">
                  {hasKey
                    ? 'Ta clé IA est enregistrée sur ton appareil.'
                    : 'Tu démarres sans IA : ajoute ta clé quand tu veux, dans les réglages.'}
                </p>
              </div>
              <Card tone="raised">
                <span className="text-sm font-semibold text-accent-text">Par où commencer</span>
                <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px] leading-relaxed text-soft">
                  <li>
                    <strong className="text-text">Programme</strong> : coche tes jours de volley, ta semaine se prépare autour.
                  </li>
                  <li>
                    <strong className="text-text">Journal</strong> : après chaque séance, deux minutes à la voix sur ce qui a marché ou coincé.
                  </li>
                  <li>
                    <strong className="text-text">Synthèse</strong> : au fil des notes, ta priorité du moment et ta progression.
                  </li>
                  <li>
                    <strong className="text-text">Coach</strong> : une question, une séance, un point de règle, quand tu veux.
                  </li>
                </ul>
                <p className="m-0 text-sm leading-snug text-muted">Ton suivi reste sur cet appareil : pense à le sauvegarder de temps en temps (Réglages, Mes données).</p>
              </Card>
            </>
          ) : null}
        </div>
      </main>

      <div className="pb-safe border-t border-surface-2 bg-nav">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-5 py-3">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
              Retour
            </Button>
          ) : (
            <span />
          )}
          {step === 0 ? (
            <Button variant="primary" onClick={next}>
              Commencer
            </Button>
          ) : step === 1 ? (
            <Button
              variant="primary"
              onClick={() => {
                void requestPersistentStorage();
                next();
              }}
            >
              Continuer
            </Button>
          ) : step === 2 ? (
            <Button variant={hasKey ? 'primary' : 'secondary'} onClick={next}>
              {hasKey ? 'Continuer' : 'Plus tard'}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void finish()}>
              Ouvrir l’app
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
