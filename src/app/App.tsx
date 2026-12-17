import { lazy, Suspense, useEffect } from 'react';
import { UpdatePrompt } from '../components/UpdatePrompt';
import { useSettings } from '../lib/store/settings';
import { lastTab, TAB_ROUTES, useRoute, type Route } from './router';

// Chaque écran se charge à la demande, pour un premier affichage rapide,
// puis les autres sont préchargés dès que le téléphone a un moment de libre.
const loaders: Record<Route, () => Promise<{ default: () => React.JSX.Element }>> = {
  coach: () => import('../screens/Coach'),
  journal: () => import('../screens/Journal'),
  synthese: () => import('../screens/Synthese'),
  programme: () => import('../screens/Programme'),
  bibliotheque: () => import('../screens/Bibliotheque'),
  reglages: () => import('../screens/Reglages'),
  banc: () => import('../screens/Banc'),
  seance: () => import('../screens/Seance'),
};
const screens = Object.fromEntries(
  Object.entries(loaders).map(([route, load]) => [route, lazy(load)]),
) as Record<Route, React.LazyExoticComponent<() => React.JSX.Element>>;
const Onboarding = lazy(() => import('../screens/Onboarding'));

function preloadScreens() {
  const run = () => Object.values(loaders).forEach((load) => void load());
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 1500);
}

const TITLES: Record<Route, string> = {
  coach: 'Coach',
  journal: 'Journal',
  synthese: 'Synthèse',
  programme: 'Programme',
  bibliotheque: 'Bibliothèque',
  reglages: 'Réglages',
  banc: 'Banc d’essai',
  seance: 'Séance',
};

function useApplyAppearance() {
  const { theme, textSize } = useSettings();
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.textSize = textSize;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#F4F6FA' : '#0E1726');
  }, [theme, textSize]);
}

export function App() {
  const settings = useSettings();
  const route = useRoute();
  useApplyAppearance();

  useEffect(preloadScreens, []);

  useEffect(() => {
    if (TAB_ROUTES.includes(route)) lastTab.set(route);
    document.title = `${TITLES[route]} · VolleyTracker`;
  }, [route]);

  const Current = screens[route];
  return (
    <>
      <Suspense fallback={<div className="h-full bg-bg" />}>
        {settings.onboardingDone ? <Current /> : <Onboarding />}
      </Suspense>
      <UpdatePrompt />
    </>
  );
}
