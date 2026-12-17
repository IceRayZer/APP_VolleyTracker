// Permet de lancer directement les scripts TypeScript avec Node (sans compilation) :
//   node --import ./scripts/ts-resolve.mjs scripts/base/generer.ts
// Node retire lui-même les types ; ce crochet ajoute seulement « .ts » aux imports relatifs écrits
// sans extension, comme dans le code de l'app (src/), pour que les scripts puissent le réutiliser.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../');
      if (!relative || err?.code !== 'ERR_MODULE_NOT_FOUND') throw err;
      for (const suffix of ['.ts', '/index.ts']) {
        try {
          return nextResolve(specifier + suffix, context);
        } catch {
          // essaie la forme suivante
        }
      }
      throw err;
    }
  },
});
