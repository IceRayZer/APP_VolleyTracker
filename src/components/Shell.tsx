import type { ReactNode } from 'react';
import { href, lastTab, type Route } from '../app/router';
import { useObservable } from '../lib/store/observable';
import { useAIMode } from '../lib/ai';
import { useOnline } from '../lib/platform/online';
import { dbOutdated } from '../lib/store/db';
import {
  BackIcon,
  CoachIcon,
  JournalIcon,
  LibraryIcon,
  LockIcon,
  OfflineIcon,
  ProgrammeIcon,
  RefreshIcon,
  SettingsIcon,
  SyntheseIcon,
} from './icons';
import { Banner, cx } from './ui';

const TABS: Array<{ route: Route; label: string; Icon: typeof CoachIcon }> = [
  { route: 'coach', label: 'Coach', Icon: CoachIcon },
  { route: 'journal', label: 'Journal', Icon: JournalIcon },
  { route: 'synthese', label: 'Synthèse', Icon: SyntheseIcon },
  { route: 'programme', label: 'Programme', Icon: ProgrammeIcon },
];

function today(): string {
  const s = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const roundButton =
  'flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-text hover:bg-surface-2';

export function Header({
  title,
  back,
  backTo,
  onBack,
  subtitle,
}: {
  title: string;
  back?: boolean;
  backTo?: Route;
  /** Retour géré par l'écran (par exemple pour confirmer l'abandon d'une note). */
  onBack?: () => void;
  /** Ligne au-dessus du titre (la date du jour par défaut). */
  subtitle?: string;
}) {
  const previous = useObservable(lastTab);
  const target = backTo ?? previous;
  return (
    <header className="pt-safe">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-5 pt-5 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          {back && onBack ? (
            <button type="button" aria-label="Retour" className={roundButton} onClick={onBack}>
              <BackIcon size={20} />
            </button>
          ) : back ? (
            <a href={href(target)} aria-label="Retour" className={roundButton}>
              <BackIcon size={20} />
            </a>
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            {subtitle !== undefined ? (
              <span className="text-[13px] text-muted">{subtitle}</span>
            ) : !back ? (
              <span className="text-[13px] text-muted">{today()}</span>
            ) : null}
            <h1 className="m-0 truncate font-display text-[28px] leading-tight font-bold">{title}</h1>
          </div>
        </div>
        {!back ? (
          <div className="flex gap-2">
            <a href={href('bibliotheque')} aria-label="Bibliothèque" className={roundButton}>
              <LibraryIcon size={20} />
            </a>
            <a href={href('reglages')} aria-label="Réglages" className={roundButton}>
              <SettingsIcon size={20} />
            </a>
          </div>
        ) : null}
      </div>
    </header>
  );
}

export function TabBar({ current }: { current: Route }) {
  return (
    <nav aria-label="Onglets" className="pb-safe border-t border-surface-2 bg-nav">
      <div className="mx-auto flex h-[72px] w-full max-w-2xl items-center justify-around">
        {TABS.map(({ route, label, Icon }) => {
          const active = current === route;
          return (
            <a
              key={route}
              href={href(route)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs no-underline',
                active ? 'font-semibold text-accent-ink' : 'text-muted hover:text-text',
              )}
            >
              <Icon size={22} />
              {label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}

/** Bandeaux d'état : hors ligne, IA verrouillée ou absente. */
export function StatusBanners({ showAI }: { showAI: boolean }) {
  const online = useOnline();
  const mode = useAIMode();
  const outdated = useObservable(dbOutdated);
  if (outdated) {
    return (
      <Banner
        tone="danger"
        icon={<RefreshIcon size={18} />}
        action={
          <button
            type="button"
            className="min-h-11 shrink-0 font-semibold underline"
            onClick={() => window.location.reload()}
          >
            Recharger
          </button>
        }
      >
        Une version plus récente de l’app est ouverte dans un autre onglet. Recharge pour continuer.
      </Banner>
    );
  }
  if (!online) {
    return (
      <Banner tone="info" icon={<OfflineIcon size={18} />}>
        Hors ligne : tout ce que tu fais est gardé sur ton appareil.
      </Banner>
    );
  }
  if (!showAI || mode.level === 'complet') return null;
  if (mode.reason === 'locked') {
    return (
      <Banner
        tone="accent"
        icon={<LockIcon size={18} />}
        action={
          <a href={href('reglages')} className="shrink-0 font-semibold text-accent-text underline">
            Déverrouiller
          </a>
        }
      >
        Clé IA verrouillée.
      </Banner>
    );
  }
  if (mode.reason === 'no-key') {
    return (
      <Banner
        tone="accent"
        action={
          <a href={href('reglages')} className="shrink-0 font-semibold text-accent-text underline">
            Ajouter
          </a>
        }
      >
        Mode sans IA : ajoute ta clé gratuite quand tu veux.
      </Banner>
    );
  }
  return <Banner tone="info">{mode.detail}</Banner>;
}

export function Screen({
  title,
  route,
  back,
  backTo,
  onBack,
  subtitle,
  showAI = true,
  banners = true,
  children,
  footer,
}: {
  title: string;
  route: Route;
  back?: boolean;
  backTo?: Route;
  onBack?: () => void;
  subtitle?: string;
  showAI?: boolean;
  /** Faux si l'écran affiche lui-même l'état du réseau et de l'IA. */
  banners?: boolean;
  children: ReactNode;
  /** Barre d'actions fixe au-dessus des onglets, à portée de pouce. */
  footer?: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col">
      <Header
        title={title}
        back={back ?? false}
        {...(backTo ? { backTo } : {})}
        {...(onBack ? { onBack } : {})}
        {...(subtitle !== undefined ? { subtitle } : {})}
      />
      <main id="contenu" className="vt-scroll flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-5 pt-1 pb-6">
          {banners ? <StatusBanners showAI={showAI} /> : null}
          {children}
        </div>
      </main>
      {footer ? <div className="border-t border-surface-2 bg-bg">{footer}</div> : null}
      {!back ? <TabBar current={route} /> : null}
    </div>
  );
}
