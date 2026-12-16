# VolleyTracker 🏐

Ton carnet de bord et ton coach de volley, dans ta poche : notes de séance à la voix, synthèse de ta progression et exercices adaptés, même hors ligne.

**Ouvrir l'app : https://icerayzer.github.io/APP_VolleyTracker/**

C'est une application web installable (PWA) : gratuite, sans compte, sans serveur. Tes données restent dans le navigateur de ton appareil.

## L'installer en 3 gestes

| Appareil | Geste |
| --- | --- |
| Android (Chrome) | Ouvrir le lien, puis menu ⋮ et « Installer l'application » |
| iPhone (Safari) | Ouvrir le lien, toucher Partager, puis « Sur l'écran d'accueil » |
| Ordinateur (Chrome, Edge) | Ouvrir le lien, puis l'icône d'installation dans la barre d'adresse |

Une fois installée, l'app a son icône, s'ouvre en plein écran et marche en mode avion. Les mises à jour arrivent toutes seules : un bandeau « Nouvelle version disponible » propose de recharger.

Sur iPhone, installe l'app avant d'y mettre ton journal : Safari peut effacer les données d'un site qui n'est pas sur l'écran d'accueil.

## L'IA, gratuite

L'IA utilise **ta propre clé gratuite** Google AI Studio (compte Google, pas de carte bancaire), avec une clé Groq en secours si tu veux. L'écran d'accueil te guide en 2 minutes.

- La clé reste sur ton appareil, n'entre dans aucune sauvegarde et n'est envoyée qu'au service IA.
- Tu peux la protéger par un code d'au moins 6 caractères : elle est alors chiffrée (PBKDF2-SHA256, 600 000 itérations, puis AES-GCM).
- Sans clé, ou quand les quotas gratuits sont épuisés, l'app reste utilisable en mode sans IA.

## La dictée en direct

Comme sur Claude : les mots s'affichent pendant que tu parles, avec la ponctuation, et tu peux corriger le texte sans couper le micro. La suite s'écrit là où se trouve ton curseur.

- **Gemini en direct** (Gemini 3.5 Transcribe Live, avec ta clé gratuite) : ponctuation et majuscules automatiques, vocabulaire volley fourni au moteur.
- **Navigateur** (secours, sans clé) : la dictée intégrée à Chrome ou Safari, en général sans ponctuation sur téléphone.

Le banc d'essai de l'onglet Journal compare les deux sur ton téléphone : note chaque essai, puis « Copier le rapport ».

## Où en est l'app

| Étape | Contenu | État |
| --- | --- | --- |
| 1 | Socle : app installable, hors ligne, clé IA, porte d'entrée unique vers l'IA, mode dégradé, journal technique | ✅ |
| 2 | Dictée en direct (mots et ponctuation qui s'affichent pendant que tu parles) et banc d'essai | à l'essai dans l'onglet Journal |
| 3 | Contrat de données et sécurité | à venir |
| 4 | Journal de bord | à venir |
| 5-6 | Base de connaissances et Bibliothèque | à venir |
| 7 | Schémas interactifs | à venir |
| 8 | Coach | à venir |
| 9 | Mode séance | à venir |
| 10 | Synthèse | à venir |
| 11 | Programme | à venir |
| 12 | Sauvegarde, synchronisation, finitions | à venir |
| 13 | Ouverture aux amis | à venir |

## Pour les développeurs

React 19, TypeScript, Vite, Tailwind CSS et vite-plugin-pwa (Workbox). Données locales dans IndexedDB via Dexie, réponses IA vérifiées par Zod.

```bash
npm install
npm run dev          # app en local sur http://localhost:5173/APP_VolleyTracker/
npm run typecheck    # vérification des types
npm test             # tests unitaires (Vitest)
npm run test:e2e     # tests de bout en bout, téléphone et ordinateur, hors ligne compris (Playwright)
npm run build        # version de production dans dist/
npm run icons        # régénère les icônes PNG à partir du dessin SVG
```

À chaque modification de `main`, GitHub Actions lance les tests puis publie l'app sur GitHub Pages (`.github/workflows/publier.yml`).

```
src/
  app/          navigation, feuille de route, racine de l'app
  components/   interface commune (onglets, bandeaux, clé IA, verrou…)
  screens/      écrans : accueil, Coach, Journal, Synthèse, Programme, Bibliothèque, Réglages
  lib/ai/       porte d'entrée unique vers l'IA (Gemini, Groq), essais, bascule, contrôle Zod
  lib/dictation/ dictée en direct : micro en PCM 16 kHz, Gemini Live, dictée du navigateur, banc d'essai
  lib/crypto/   chiffrement WebCrypto (verrou de la clé, futures sauvegardes)
  lib/store/    base locale Dexie, réglages, clés
  lib/log/      journal technique local et rapport de débogage
tests/e2e/      scénarios Playwright
```

Les polices Inter et Space Grotesk (licence SIL Open Font) sont embarquées dans l'app.
