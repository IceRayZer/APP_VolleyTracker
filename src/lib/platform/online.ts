import { observable, useObservable } from '../store/observable';

export const onlineStore = observable<boolean>(
  typeof navigator === 'undefined' ? true : navigator.onLine,
);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => onlineStore.set(true));
  window.addEventListener('offline', () => onlineStore.set(false));
}

export function useOnline(): boolean {
  return useObservable(onlineStore);
}
