# Contrat de données

Étape 3 du plan. Ce document décrit la forme de toutes les données perso de VolleyTracker, comment elles évoluent d'une version à l'autre sans rien perdre, et comment elles sont sauvegardées. Il est figé : changer une forme demande une nouvelle migration et la mise à jour des fichiers de `docs/contrat/`, que les tests comparent au code.

## Où sont les données

Tout est dans la base du navigateur (IndexedDB, nommée `volleytracker`), sur ton appareil. Rien ne part ailleurs, sauf le morceau envoyé au service IA au moment où tu l'appelles.

| Table | Contenu | Clé |
| --- | --- | --- |
| `kv` | Réglages, profil de joueur (`profil`), conversation avec le Coach (`coach`, 40 derniers échanges), essais de dictée, relecture du jeu de validation (`relecture-base`), verrou des clés, date de la dernière sauvegarde ; propres à l'appareil et jamais sauvegardés : état de la synchronisation (`synchro`), rappels écartés (`rappels-vus`) | `key` |
| `secrets` | Clés IA, jeton GitHub (`github`) et phrase de synchronisation (`sync`), en clair ou chiffrés par le verrou | `id` |
| `logs` | Journal technique (500 lignes au plus) | auto |
| `notes` | Notes du journal : texte, dictée, analyse, étiquettes | `id` (`n_…`) |
| `media` | Audios des notes et photos épinglées | `id` (`m_…`) |
| `fichesPerso` | Fiches créées à partir de ce que ton coach t'a montré | `id` (`fp_…`) |
| `ficheUser` | Ce que tu ajoutes à une fiche : favori, « Pas pour moi », photos, liens, remarque, copie | `ficheId` |
| `chantiers` | Points à travailler, avec critère de réussite, preuves et dernier point d'étape | `id` (`c_…`) |
| `seances` | Séances prévues ou faites, exercice par exercice | `id` (`s_…`) |
| `programmes` | Programme de la semaine | `id` (`p_…`) |
| `jobs` | File d'attente des tâches IA | `id` (`j_…`) |

Les schémas exacts (Zod) sont dans `src/lib/data/schemas.ts`, et leur version JSON Schema dans `docs/contrat/*.schema.json`.

## Règles communes

- **Identifiants perso** : préfixe + date en base 36 + hasard (`n_mj8x2k0a…`). Ils se trient dans l'ordre de création et ne se croisent jamais entre deux appareils.
- **Identifiants des fiches de la base** : `f_` + 16 caractères tirés du SHA-256 de « source + identifiant d'origine ». Ils restent les mêmes à chaque reconstruction mensuelle, donc favoris, photos et liens ne cassent jamais. Si deux fiches sont fusionnées, l'ancien identifiant reste dans `alias`.
- **Dates** : `createdAt`, `updatedAt` en millisecondes ; `updatedAt` avance toujours, même pour deux modifications dans la même milliseconde. Les jours (`day`, `date`, `semaine`) sont au format AAAA-MM-JJ, à l'heure locale.
- **Suppression douce** : supprimer pose `deletedAt` au lieu d'effacer, pour que la suppression se propage quand on fusionne deux appareils.
- **Lecture tolérante** : un élément qui ne respecte plus le contrat n'est jamais effacé. Il est laissé de côté à l'affichage et signalé dans le journal technique (vérification au démarrage).
- **Listes fermées** (sujets, étiquettes, postes, matériel…) : on ajoute des valeurs, on n'en retire jamais. Une valeur inconnue retombe sur une valeur sûre (`autre`, `affirmation`…) au lieu de faire planter l'écran.
- **Clés IA, jeton GitHub et phrase de synchronisation** : jamais dans une sauvegarde, jamais dans le journal technique.
- **Copie de synchronisation** (Gist) : la même sauvegarde chiffrée, sans les médias, sans les réglages propres à l'appareil (`settings`, `banc-dictee`) ni la table `jobs`. Voir [sauvegarde-et-synchro.md](sauvegarde-et-synchro.md).

## Vocabulaire commun

Le même vocabulaire sert au Journal, à la Synthèse, au Programme et à la Bibliothèque (`src/lib/data/vocab.ts`) :

- **Sujets** : service, réception, passe, attaque, contre, défense, placement et rotations, déplacements et appuis, physique, prévention et récup, mental, communication, règles et théorie, autre.
- **Étiquettes** posées par l'analyse sur chaque morceau de note : positif, négatif, lacune, à travailler, reproche, conseil, question, affirmation.
- **Qui parle** : moi, coach, coéquipier, autre.

## Une note

Une note garde trois choses : le texte affiché (avec tes corrections), ce que la dictée a produit (version mot à mot et version propre, moteur, modèle) et l'audio d'origine avec son format exact (`audio/webm` sur Android et ordinateur, `audio/mp4` sur iPhone, `audio/wav` quand plusieurs enregistrements ont été mis bout à bout). Son avancement est suivi en deux temps, transcription puis analyse, chacun `sans-objet`, `en-attente`, `faite` ou `echec`. L'app en tire l'état affiché : enregistrée, en attente, transcrite, analysée.

Ajouts de l'étape 4 (champs facultatifs, donc sans migration) :

- `contexte` : type de séance (entraînement, match, séance perso, muscu), énergie, fatigue, humeur et confiance de 1 à 5, douleur (zone et intensité de 0 à 10) ;
- `match.poste` : le poste joué pendant le match ;
- `analysis.segments[].resolueLe` : date à laquelle une question a été marquée résolue (elle quitte « Mes questions ») ;
- `analysis.editedAt` : date de ta dernière retouche des étiquettes. Tant qu'elle existe, corriger le texte ne relance plus l'analyse toute seule : l'app propose « Relancer ».

L'analyse (`src/lib/journal/analyse.ts`) découpe la note en morceaux. Chaque morceau garde la phrase exacte de la note : une citation que l'IA aurait reformulée est recalée sur le texte (accents, ponctuation, un mot changé sur une phrase longue), et une citation introuvable est écartée. Le numéro de version des consignes (`promptVersion`) permettra de refaire les anciennes notes si elles changent.

## Tendances de la Synthèse

Les chiffres de la Synthèse sont calculés par l'app, toujours de la même façon (`src/lib/data/trends.ts`) ; l'IA ne fait que les rédiger.

- Fenêtres : les 14 derniers jours (jour de la séance) face aux 14 d'avant.
- Chaque morceau étiqueté compte +1 (positif) ou −1 (négatif, lacune, à travailler, reproche). Conseils, questions et affirmations ne comptent pas. Une remarque du coach compte double.
- Score d'un sujet = (positifs − négatifs) / (positifs + négatifs), de −1 à +1.
- Au moins 3 mentions dans la fenêtre pour parler de tendance.
- « Progresse » si le score monte d'au moins 0,25, « recule » s'il baisse d'au moins 0,25, « stable » entre les deux, « nouveau » si le sujet n'avait pas assez de mentions avant.
- Forces : score d'au moins 0,5. Points à travailler : score négatif, le plus bas d'abord. La priorité n°1 est le premier point à travailler. Le sujet « autre » n'est jamais une priorité.
- Chaque sujet garde ses 5 preuves les plus récentes (la phrase d'origine et la note).

## File d'attente des tâches IA

Ce qui attend le réseau, une clé ou la fin d'un quota part en file d'attente (`src/lib/store/queue.ts`) et repart tout seul.

| Problème | Nouvel essai | Compte comme un essai |
| --- | --- | --- |
| Hors ligne | 1 min, ou tout de suite au retour du réseau | non |
| Pas de clé, clés verrouillées | 30 min, ou tout de suite quand la clé arrive | non |
| Quota atteint | au délai indiqué par le service (1 min au moins) | non |
| Délai dépassé, réseau, panne du service | 30 s, puis 1, 2, 4 min… jusqu'à 1 h | oui, 6 au plus |
| Clé refusée, modèle introuvable | 30 min | oui, 6 au plus |
| Demande refusée, réponse bloquée ou mal formée | 5 min | oui, 3 au plus |

Après le dernier essai, la tâche passe en échec et attend un « Réessayer ». Le moteur qui vide la file (`src/lib/journal/runtime.ts`) tourne tant que l'app est ouverte : au démarrage, après chaque note, au retour du réseau, quand une clé est ajoutée ou déverrouillée, quand l'app revient au premier plan, et à l'heure prévue du prochain essai. Ajouter une tâche qui attend déjà l'avance à maintenant ; si la même tâche est en cours (texte corrigé pendant l'analyse), une nouvelle passe après elle et le résultat périmé est jeté. Un verrou de 2 minutes, prolongé pendant les longues tâches, garantit qu'un seul onglet traite une tâche ; si l'onglet se ferme, le verrou expire et un autre reprend.

## Évolutions de la base (migrations)

Chaque version de la base est numérotée dans `src/lib/store/migrations.ts` (forme figée dans `docs/contrat/migrations.json`).

| Version | Contenu |
| --- | --- |
| 1 | Socle : réglages, clés IA, journal technique |
| 2 | Contrat de données : notes, médias, fiches perso, favoris, chantiers, séances, programmes, file d'attente |

Pour ajouter une version :

1. Ajouter une entrée à la fin de `MIGRATIONS`, sans toucher aux précédentes.
2. Ne jamais effacer de donnée perso : ajouter, transformer, copier.
3. Écrire le test qui remplit la version d'avant (`src/test/fixtures.ts`), ouvre la nouvelle et vérifie que tout est là.
4. Mettre à jour les schémas et les fichiers de `docs/contrat/` (`npx vitest run -u` en local, puis relire le changement).

Les tests font aussi passer la base par une **fausse version 3** (index en plus, notes et chantiers transformés) pour vérifier que rien ne se perd : réglages, clés, journal technique, notes, audio à l'octet près, fiches, chantiers, séances, programmes et tâches. Un vrai Chromium refait le passage de la v1 du socle à la v2.

Si une version plus récente de l'app s'ouvre dans un autre onglet, l'ancien onglet ferme sa connexion et propose de recharger.

## Sauvegarde (fichier .vtbak)

Dans **Réglages → Mes données**. Le fichier contient les notes, audios, photos, fiches perso, favoris, chantiers, séances, programmes, tâches en attente, réglages, profil, conversation avec le Coach, essais de dictée et ta relecture des fiches. Jamais les clés IA, le verrou ni le journal technique.

```
« VTBK » | format (1 octet) | taille de l'en-tête (4 octets) | en-tête JSON | contenu chiffré
contenu, une fois ouvert : taille du sommaire (4 octets) | sommaire JSON | audios et photos bout à bout
```

- **Chiffrement** : clé dérivée de ta phrase secrète (8 caractères au moins) par PBKDF2-SHA256, 600 000 itérations, sel neuf ; puis AES-GCM 256 bits avec un vecteur neuf à chaque sauvegarde. Tout est natif au navigateur (WebCrypto).
- **En-tête lisible** : date, version de l'app et de la base, paramètres de chiffrement. Il est authentifié : le modifier rend le fichier illisible.
- **Restauration par fusion** : pour chaque élément, la version la plus récente gagne (suppressions comprises) ; rien de ce qui est sur l'appareil n'est effacé. Restaurer deux fois ne change plus rien.
- **Ancienne sauvegarde** : chargée dans une base temporaire à sa version d'origine, passée par les mêmes migrations, puis fusionnée. Une sauvegarde venant d'une version plus récente de l'app est refusée avec un message clair.
- **Éléments abîmés** : comptés, ignorés et signalés ; le reste passe.

Le partage direct par le menu Partager du téléphone, le rappel de sauvegarde et la synchronisation par Gist arrivent à l'étape 12.
