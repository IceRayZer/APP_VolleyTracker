# VolleyTracker 🏐

Ton carnet de bord et ton coach de volley, dans ta poche : notes de séance à la voix, synthèse de ta progression et exercices adaptés, même hors ligne.

**Ouvrir l'app : https://icerayzer.github.io/APP_VolleyTracker/**

<img src="docs/qr-app.svg" width="160" height="160" alt="QR code qui ouvre l'app">

C'est une application web installable (PWA) : gratuite, sans compte, sans serveur, sans publicité. Ton suivi reste dans le navigateur de ton appareil.

## Pour commencer, en 3 étapes

1. **Ouvre le lien** sur ton téléphone, ou scanne le QR code ci-dessus avec son appareil photo.
2. **Installe l'app** :

   | Appareil | Geste |
   | --- | --- |
   | Android (Chrome) | menu ⋮, puis « Installer l'application » |
   | iPhone (Safari) | Partager, puis « Sur l'écran d'accueil » |
   | Ordinateur (Chrome, Edge) | l'icône d'installation dans la barre d'adresse |

3. **Active l'IA gratuite** (facultatif) : l'accueil de l'app te guide pour créer ta propre clé Google AI Studio en 2 minutes, avec un compte Google, sans carte bancaire. Google la réserve aux 18 ans et plus. Sans clé, l'app marche en mode sans IA.

Une fois installée, l'app a son icône, s'ouvre en plein écran et marche en mode avion. Les mises à jour arrivent toutes seules : un bandeau « Nouvelle version disponible » propose de recharger.

Sur iPhone, installe l'app avant d'y mettre ton journal : Safari peut effacer les données d'un site qui n'est pas sur l'écran d'accueil.

## Chacun son suivi

- **Ton journal est à toi.** Il reste sur ton appareil : la personne qui t'a envoyé le lien ne le voit pas, et il n'y a ni compte ni serveur à gérer. Seul ce que l'IA doit traiter part vers le service de ta clé (Google, ou Groq en secours) : ta dictée, tes notes à analyser, tes questions au Coach, le bilan de ta Synthèse à mettre en mots. Et si tu actives la synchronisation, une copie chiffrée va dans ton propre compte GitHub.
- **Inviter quelqu'un** : Réglages → Inviter un ami. Le lien de l'app, à envoyer ou à faire scanner ; ton ami crée sa propre clé.
- **Montrer ta progression** : Synthèse → Semaine ou Mois → « Partager mon récap ». Une image (jours de volley, ce qui a marché, ce qui a coincé, ta priorité), que tu vois avant de l'envoyer. Le texte de tes notes n'y est jamais.
- **Changer de téléphone** : un fichier de sauvegarde chiffré (Réglages → Mes données).

## L'IA, gratuite

L'IA utilise **ta propre clé gratuite** Google AI Studio (compte Google, pas de carte bancaire), avec une clé Groq en secours si tu veux. L'écran d'accueil te guide en 2 minutes.

- La clé reste sur ton appareil, n'entre dans aucune sauvegarde et n'est envoyée qu'au service IA.
- Tu peux la protéger par un code d'au moins 6 caractères : elle est alors chiffrée (PBKDF2-SHA256, 600 000 itérations, puis AES-GCM).
- Sans clé, ou quand les quotas gratuits sont épuisés, l'app reste utilisable en mode sans IA.
- En Europe (Union européenne, Suisse, Royaume-Uni), Google applique aussi à son offre gratuite les règles de son offre payante : ce que l'app lui envoie ne sert pas à améliorer ses produits ([conditions du 23 mars 2026](https://ai.google.dev/gemini-api/terms)). Ailleurs, l'offre gratuite peut servir à les améliorer et être relue par des personnes.

## Tes données, et leur sauvegarde

Tout ton suivi (notes, audios, chantiers, programme, réglages) reste dans le navigateur de ton appareil. Dans **Réglages → Mes données** :

- **Créer une sauvegarde** produit un fichier `.vtbak` chiffré par une phrase secrète (PBKDF2-SHA256 puis AES-GCM). Sur téléphone, « Envoyer le fichier » ouvre le menu Partager (Drive, Fichiers, mail). « Restaurer une sauvegarde » le recharge sur n'importe quel appareil ; rien n'est effacé, la version la plus récente de chaque élément est gardée. Tes clés ne sont jamais dans le fichier.
- **Synchroniser mes appareils** (option avancée, avec un compte GitHub) : une copie chiffrée dans un Gist secret de ton compte, que ton téléphone et ton ordinateur fusionnent à chaque ouverture. Toujours gratuit, sans serveur ; GitHub ne voit qu'un texte illisible.
- Un **rappel** s'affiche à l'ouverture si ta dernière sauvegarde date de plus de 7 jours.

Détails : [docs/sauvegarde-et-synchro.md](docs/sauvegarde-et-synchro.md). Le format des données et de leurs évolutions : [docs/contrat-de-donnees.md](docs/contrat-de-donnees.md).

## Le journal de bord

Après la séance, touche le gros micro jaune de l'onglet Journal et raconte : le texte s'écrit pendant que tu parles. « Enregistrer », et c'est gardé.

- **Trois façons de noter** : note rapide (voix ou clavier), bilan guidé (ce qui a marché, ce qui a coincé, ce qu'on m'a dit) et note de match (adversaire, score, résultat, poste joué). Le contexte (type de séance, énergie, fatigue, humeur, confiance, douleur) se pose en un geste, s'il te sert.
- **Étiquettes automatiques** : l'IA découpe la note et pose sur chaque phrase une étiquette (positif, à travailler, lacune, conseil, reproche, question…), un sujet (réception, service, contre…) et qui parle (toi, le coach, un coéquipier). Chaque étiquette garde la phrase d'origine ; tu la corriges d'un toucher.
- **Relire** : le fil de tes notes, filtré par étiquette, sujet ou période, et une recherche qui connaît le volley (« bloc » trouve le contre, « ce qu'on m'a dit sur mon bloc » trouve les conseils reçus). « Mes questions » garde tes questions ouvertes jusqu'à ce que tu les marques résolues.
- **Sans réseau** : le micro garde l'audio, la note est enregistrée tout de suite, et la transcription puis les étiquettes arrivent toutes seules au retour du réseau (ou quand ta clé IA est ajoutée).
- L'audio d'origine est gardé avec la dictée Gemini (environ 0,25 Mo par minute) et se réécoute dans chaque note.

## La dictée en direct

Comme sur Claude : les mots s'affichent pendant que tu parles, avec la ponctuation, et tu peux corriger le texte sans couper le micro. La suite s'écrit là où se trouve ton curseur.

- **Gemini en direct** (Gemini 3.5 Transcribe Live, avec ta clé gratuite) : ponctuation et majuscules automatiques, vocabulaire volley fourni au moteur.
- **Navigateur** (secours, sans clé) : la dictée intégrée à Chrome ou Safari, en général sans ponctuation sur téléphone.

Le banc d'essai (Réglages → Dictée) compare les deux sur ton téléphone : note chaque essai, puis « Copier le rapport ». Sans réseau, la dictée en direct ne marche pas : le Journal enregistre alors l'audio seul et le transcrit plus tard (Gemini 3.5 Transcribe, ou Whisper chez Groq en secours).

## La Bibliothèque et la base de connaissances

Des fiches d'exercices, de technique, de placement, de prévention, de mental et de règles, en français, avec leurs étapes, points clés, repère visuel, fautes à éviter, variantes, dosage et sources. Elles sont fabriquées par GitHub Actions à partir de sources ouvertes (free-exercise-db, exercises-dataset, Wikipédia, étude VolleyVeilig, synthèses originales des documents FIVB et mobilesport.ch), rédigées par l'IA gratuite puis contrôlées, et embarquées dans l'app : elles se lisent hors ligne.

D'abord, la Bibliothèque montre le **jeu de validation** (48 fiches) : relis-les une par une, puis « Copier mon avis ». Une fois l'échantillon validé, toute la base se fabrique toute seule, un peu chaque jour (quota gratuit), et la Bibliothèque montre toutes les fiches par domaine, avec la recherche par les mots (hors ligne compris) et par le sens (avec ta clé Gemini). Le jeu de validation reste accessible en haut de la liste. Tout est expliqué dans [docs/base-de-connaissances.md](docs/base-de-connaissances.md).

## Le Coach

Pose ta question au micro ou au clavier : le Coach cherche d'abord dans les fiches de l'app, puis l'IA répond en s'appuyant seulement sur elles, avec des cartes exercice cliquables et, si tu demandes une séance, une séance à enregistrer. Il tient compte de ton profil de joueur (Réglages). Hors ligne, il montre les fiches qui parlent de ta question. Détails et essai des 20 questions types : [docs/coach.md](docs/coach.md).

## La Synthèse

Ce que ton journal dit de ton jeu : ta priorité n°1 en une phrase chiffrée, tes forces, ce qui est à travailler et sa tendance, ce que te disent ton coach et tes coéquipiers, tes questions ouvertes, ta santé et ton mental, plus les récaps de la semaine, du mois et de la saison. Les chiffres sont calculés sur ton appareil, chaque point renvoie à ses preuves, et l'IA les met en mots sans rien inventer. Détails : [docs/synthese.md](docs/synthese.md).

## Le mode séance

Une séance du Coach, du Programme ou un seul exercice (« Faire maintenant » sur une fiche) se fait en plein écran en touchant seulement « Suivant » : minuteur géant, écran qui reste allumé, voix qui annonce chaque étape, bips sur les 3 dernières secondes. Détails : [docs/mode-seance.md](docs/mode-seance.md).

## Le Programme

Ce que tu fais entre deux entraînements, composé sur ton appareil (sans IA, donc hors ligne aussi) :

- **Aujourd'hui** : dis où tu es (maison, salle, dehors), combien de temps tu as et pour quoi (séance complète, légère, échauffement avant le match, récup) ; la séance arrive tout de suite, bloc par bloc, et chaque exercice dit pourquoi il est là.
- **Semaine** : coche tes jours de volley, choisis combien de séances perso tu veux ; le Programme les place autour (récup le lendemain, séance légère la veille) et suit ce que tu as fait.
- **Chantiers** : un point faible à la fois, avec un critère de réussite concret, sa progression et ses exercices. Ils naissent de la Synthèse (« En faire mon chantier ») ou de toi ; après 2 semaines sans difficulté notée, l'app te demande si c'est réglé.
- **Favoris** : « Ajouter à mon programme » sur une fiche ou sous une réponse du Coach ; « Pas pour moi » l'écarte.
- **Boucle de progression** : à la fin d'une séance, « Facile », « Bien » ou « Dur » ; la fois suivante, la variante plus facile ou plus dure de chaque exercice.
- **Garde-fous** : pas de renfo ni de sauts la veille du volley, séance raccourcie après une grosse semaine, « va voir un pro » si une douleur revient.
- **Rappels et agenda** : à l'ouverture, la séance du jour, le bilan d'hier ou le point d'étape d'un chantier (deux au plus, « Plus tard » les range) ; « Ajouter à mon agenda » met les séances de ta semaine dans Google Agenda ou Calendrier, avec une alerte 15 minutes avant.

Détails et règles : [docs/programme.md](docs/programme.md).

## Où en est l'app

| Étape | Contenu | État |
| --- | --- | --- |
| 1 | Socle : app installable, hors ligne, clé IA, porte d'entrée unique vers l'IA, mode dégradé, journal technique | ✅ |
| 2 | Dictée en direct (mots et ponctuation qui s'affichent pendant que tu parles) et banc d'essai | ✅ (essais sur téléphone en cours) |
| 3 | Contrat de données, migrations testées, file d'attente IA, sauvegarde chiffrée | ✅ |
| 4 | Journal de bord : note rapide, bilan guidé, note de match, étiquettes automatiques, fil et recherche, file d'attente hors ligne | ✅ (essai après une vraie séance en cours) |
| 5 | Base de connaissances, jeu de validation : chaîne de génération sur GitHub Actions, 48 fiches à relire dans la Bibliothèque | ✅ (relecture de l'échantillon dès que la clé Gemini est ajoutée) |
| 6 | Base complète et Bibliothèque : un pack par domaine (environ 2 000 exercices + les sujets des manuels), lancement quotidien automatique, recherche par les mots et par le sens | ✅ (les fiches se génèrent dès que la clé Gemini est ajoutée) |
| 7 | Schémas interactifs : terrain animé (loisir, 4-2, 5-1 ; 6 rotations ; avant et après le service ; règle de position vérifiée), gestes en images animées, silhouette des muscles. Chaque fiche s'ouvre sur son schéma | ✅ |
| 8 | Coach : question au micro ou au clavier, réponse appuyée sur les fiches de l'app (cartes cliquables), séance proposée à enregistrer, profil de joueur, réponse sans IA hors ligne, essai des 20 questions types | ✅ (essai des 20 questions dès que la clé Gemini et les fiches sont là) |
| 9 | Mode séance : minuteur géant, écran maintenu allumé, voix et bips, séries et repos qui s'enchaînent, reprise où tu t'es arrêté, bilan relié dans le Journal ; « Faire maintenant » sur chaque exercice ; tes séances dans Programme | ✅ |
| 10 | Synthèse : priorité n°1 en une phrase chiffrée, forces, points à travailler avec leur tendance, ce qu'on te dit, questions ouvertes, santé, mental ; chaque point avec ses preuves ; récaps de la semaine, du mois et de la saison ; mise en mots par l'IA ; exemple sur un journal fictif | ✅ (à juger sur 2 semaines de ton journal) |
| 11 | Programme : séance du jour selon le lieu, le temps et le but (chaque exercice dit pourquoi il est là), semaine planifiée autour de tes jours de volley, chantiers avec critère de réussite et progression, favoris et « Pas pour moi », difficulté notée en un geste qui ajuste la suite, garde-fous (douleur, veille de match, grosse semaine) | ✅ (à juger en suivant une semaine complète) |
| 12 | Sauvegarde envoyée par le menu Partager, synchronisation chiffrée entre tes appareils par un Gist secret (option), rappels à l'ouverture, séances de la semaine dans ton agenda, accessibilité WCAG AA vérifiée sur chaque écran, format iPhone dans les tests | ✅ (essais sur Android, iPhone et ordinateur : [docs/essais-appareils.md](docs/essais-appareils.md)) |
| 13 | Ouverture aux amis : cette page en 3 étapes, « Inviter un ami » (lien et QR code), « Partager mon récap » en image, accueil d'un nouvel arrivant | ✅ |

## Pour les développeurs

**Le dépôt est public : rien de personnel n'y entre.** Ni clé IA, ni jeton, ni mot de passe, ni journal : tout cela reste dans le navigateur de chaque appareil (et hors des sauvegardes pour les clés). La seule clé du projet, celle qui fabrique les fiches de la base, est un secret GitHub Actions, masqué dans les journaux publics des lancements. L'analyse des secrets de GitHub et le blocage des envois qui en contiendraient sont activés. Les documents protégés (FIVB, mobilesport) ne sont jamais versionnés.

React 19, TypeScript, Vite, Tailwind CSS et vite-plugin-pwa (Workbox). Données locales dans IndexedDB via Dexie, réponses IA vérifiées par Zod.

```bash
npm install
npm run dev          # app en local sur http://localhost:5173/APP_VolleyTracker/
npm run typecheck    # vérification des types
npm test             # tests unitaires (Vitest)
npm run test:e2e     # tests de bout en bout, téléphone, petit iPhone et ordinateur, hors ligne et accessibilité compris (Playwright)
npm run build        # version de production dans dist/
npm run icons        # régénère les icônes PNG à partir du dessin SVG
npm run base -- --a-blanc   # base de connaissances : rassemble les sources sans IA (voir docs/base-de-connaissances.md)
```

À chaque modification de `main`, GitHub Actions lance les tests puis publie l'app sur GitHub Pages (`.github/workflows/publier.yml`). Les fiches de la base sont fabriquées par `.github/workflows/base.yml`.

```
src/
  app/          navigation, feuille de route, racine de l'app
  components/   interface commune (onglets, bandeaux, clé IA, verrou…) et schémas interactifs (visuels/)
  screens/      écrans : accueil, Coach (conversation, essai), Journal (fil, écriture, détail), Synthèse, Programme (aujourd'hui, semaine, chantiers, favoris, séances), mode séance, Bibliothèque (liste, fiche, relecture, terrain, gestes), Réglages, banc d'essai
  lib/base/     packs de fiches (format, sommaire, chargement hors ligne), recherche par les mots et par le sens, libellés, relecture
  lib/coach/    Coach : choix des fiches à proposer, consignes de l'IA, conversation gardée, essai des 20 questions
  lib/synthese/ Synthèse : calculs (priorité, tendances, santé, mental, récaps, frise), rédaction par l'IA, journal d'exemple
  lib/programme/ Programme : fiches faisables et leur classement, séance du jour, semaine, chantiers, garde-fous, boucle de progression, export agenda (.ics)
  lib/seance/   mode séance : déroulé (séries, repos, durées), voix, bips, écran allumé
  lib/visuels/  schémas : terrain et rotations (règle de position), postures des gestes, silhouette des muscles
  lib/ai/       porte d'entrée unique vers l'IA (Gemini, Groq), essais, bascule, contrôle Zod, transcription d'audio
  lib/dictation/ dictée en direct : micro en PCM 16 kHz, Gemini Live, dictée du navigateur, banc d'essai
  lib/journal/  journal de bord : notes, audio d'origine, analyse (étiquettes), recherche, file d'attente
  lib/data/     contrat de données : schémas Zod, identifiants, vocabulaire, tendances de la Synthèse
  lib/store/    base locale Dexie et ses migrations, accès aux données, file d'attente IA, réglages, clés
  lib/backup/   sauvegarde chiffrée (.vtbak) et restauration par fusion
  lib/sync/     synchronisation par un Gist secret : client GitHub, découpage, fusion, déclencheurs
  lib/rappels/  rappels à l'ouverture (séance du jour, bilan, chantier, semaine, sauvegarde)
  lib/partage/  inviter un ami (lien, QR code) et image du récap à partager
  lib/crypto/   chiffrement WebCrypto (verrou de la clé, sauvegardes)
  lib/log/      journal technique local et rapport de débogage
scripts/base/   fabrication de la base de connaissances : sources, sélection, consignes de l'IA, contrôle, lots reprenables
public/base/    packs de fiches générés et leurs photos
tests/e2e/      scénarios Playwright
docs/           contrat de données (docs/contrat/ : forme figée de chaque schéma), base de connaissances, Coach, mode séance, Synthèse, Programme, sauvegarde et synchronisation, essais sur les appareils, rapports de génération (docs/base/)
```

Les polices Inter et Space Grotesk (licence SIL Open Font) sont embarquées dans l'app.
