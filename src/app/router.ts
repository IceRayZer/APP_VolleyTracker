import { startTransition, useEffect, useState } from 'react';
import { observable } from '../lib/store/observable';

/**
 * Navigation par « # » dans l'adresse (#/journal…) : marche sur GitHub Pages sans
 * réglage serveur, et hors ligne puisque la page reste la même.
 */

export const ROUTES = ['coach', 'journal', 'synthese', 'programme', 'bibliotheque', 'reglages', 'banc', 'seance'] as const;
export type Route = (typeof ROUTES)[number];

export const TAB_ROUTES: Route[] = ['coach', 'journal', 'synthese', 'programme'];

export function parseHash(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'coach';
}

/** Ce qui suit la route dans l'adresse : #/journal/note/n_123 → ['note', 'n_123']. */
export function parseSubPath(hash: string): string[] {
  const path = hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  return path.split('/').slice(1).filter(Boolean).map(decodeURIComponent);
}

export function href(route: Route, ...sub: string[]): string {
  return `#/${[route, ...sub.map(encodeURIComponent)].join('/')}`;
}

export function navigate(route: Route): void {
  if (parseHash(window.location.hash) !== route || !window.location.hash) {
    window.location.hash = `/${route}`;
  }
}

/**
 * La route courante. Le changement passe par une transition : React garde l'écran
 * affiché tant que le suivant n'est pas prêt, sans flash vide entre deux onglets.
 */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => startTransition(() => setRoute(parseHash(window.location.hash)));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

/** Sous-page courante de l'écran (journal : nouvelle note, détail d'une note…). */
export function useSubPath(): string[] {
  const [sub, setSub] = useState<string[]>(() => parseSubPath(window.location.hash));
  useEffect(() => {
    const onChange = () => startTransition(() => setSub(parseSubPath(window.location.hash)));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return sub;
}

/** Dernier onglet visité : le bouton Retour des pages secondaires y ramène. */
export const lastTab = observable<Route>('coach');
