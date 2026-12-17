import { liveQuery } from 'dexie';
import { useEffect, useState, type DependencyList } from 'react';
import { log } from '../log/techlog';

/**
 * Lecture « en direct » de la base : l'écran se met à jour tout seul quand les données changent,
 * y compris quand la file d'attente finit une transcription ou une analyse en arrière-plan.
 * Rend `undefined` tant que la première lecture n'est pas finie.
 */
export function useLiveQuery<T>(query: () => Promise<T>, deps: DependencyList): T | undefined {
  const [value, setValue] = useState<{ v: T } | undefined>(undefined);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue({ v }),
      error: (err: unknown) => void log('error', 'donnees', 'Lecture en direct impossible', err),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value?.v;
}
