# Base de connaissances

Les fiches de la Bibliothèque (et, plus tard, du Coach) sont fabriquées par GitHub Actions à partir de sources ouvertes, rédigées en français par l'IA gratuite (Gemini), contrôlées automatiquement, puis relues. Elles sont livrées dans l'app sous forme de « packs » JSON et se lisent hors ligne.

## Étape 5 : le jeu de validation

Avant de générer toute la base (étape 6), la chaîne tourne sur **48 fiches représentatives** (`scripts/base/selection.ts`) :

| Domaine | Fiches | Sources |
| --- | --- | --- |
| Technique avec ballon | 10 (manchette, passe haute, services, attaque, contre, défense, exercices seul, à deux, en groupe) | Manuel des entraîneurs FIVB, cahier mobilesport.ch, Wikipédia |
| Placement et tactique | 7 (postes, rotation, faute de position, 4-2, 5-1, réception en W, couverture) | Règles FIVB 2025-2028, manuel FIVB, Wikipédia |
| Renforcement | 10 | free-exercise-db (+ exercises-dataset quand c'est le même exercice) |
| Détente, appuis | 7 | free-exercise-db, exercises-dataset |
| Prévention | 8 (dont l'échauffement VolleyVeilig, genou du sauteur, cheville) | free-exercise-db, exercises-dataset, étude VolleyVeilig, manuel FIVB |
| Mental et règles | 6 | Règles FIVB, manuel FIVB, mobilesport.ch, Wikipédia |

Tu relis chaque fiche dans l'app (Bibliothèque : « C'est juste » ou « À revoir », avec ce qui ne va pas), puis « Copier mon avis » et tu me l'envoies. J'ajuste les consignes (`scripts/base/consignes.ts`), on relance, et l'étape 5 est terminée quand l'échantillon te va.

## Étape 6 : la base complète

Une fois l'échantillon validé, la même chaîne fabrique **un pack par domaine** (`scripts/base/lots.ts`) :

| Lot | Ce qu'il contient |
| --- | --- |
| `technique`, `placement`, `mental` | Les fiches du jeu de validation, puis les **sujets inventoriés** dans les documents (voir plus bas) |
| `renfo`, `detente`, `prevention` | Tous les exercices de free-exercise-db et d'exercises-dataset, rangés par domaine (`scripts/base/domaines.ts`), plus les sujets de prévention inventoriés. Environ 1 650 en renfo, 130 en détente, 170 en prévention |

- **Ordre** : le jeu de validation d'abord, puis free-exercise-db (avec photos), puis l'autre base ; dans chaque base, le matériel simple (poids du corps, élastique, haltères…) avant les machines. Le quota de chaque jour sert d'abord aux fiches les plus utiles.
- **Paquets** : les exercices des bases ouvertes partent par 5 dans un seul appel à l'IA (3 fois moins d'appels). Une fiche absente du paquet ou refusée par le contrôle repart seule, avec une seconde chance.
- **Reprise** : une fiche déjà faite dans un autre pack (le jeu de validation) avec la même empreinte est reprise telle quelle, sans appel.
- **Photos** : celles des gros lots restent sur free-exercise-db (domaine public) au lieu d'être copiées dans le dépôt ; l'app les garde après le premier affichage pour les revoir hors ligne.

### Inventaire des documents

`scripts/base/inventaire.ts` lit chaque document (manuels des entraîneurs FIVB niveaux I et II, cahier mobilesport.ch, documents Educ Volley et Smashy de la FFVolley, base d'exercices de Let's Talk Volleyball, règles FIVB, étude VolleyVeilig, revue sur la tendinopathie rotulienne) par groupes d'environ 12 000 caractères et demande à l'IA la liste des sujets qui méritent une fiche : gestes, exercices avec ballon, systèmes de jeu, règles utiles, prévention, mental. Il ignore l'organisation de club, l'arbitrage officiel, l'enseignement aux enfants.

- Un document téléchargé presque vide (moins de 400 caractères de texte : page d'attente, connexion demandée) compte comme injoignable : l'adresse suivante est essayée.
- Chaque sujet garde 2 à 6 mots-clés **vérifiés** dans les pages (sinon il est écarté), qui servent ensuite à retrouver ses passages.
- Un sujet présent dans plusieurs documents ne donne qu'une fiche, qui puise dans chacun ; un sujet déjà couvert par le jeu de validation n'est pas refait.
- L'inventaire est rangé dans `scripts/base/inventaire/<document>.json` : seulement des titres et des consignes rédigés par l'IA, plus les mots-clés, jamais de texte des documents. Un groupe de pages déjà lu n'est jamais relu.

### Recherche par le sens

Après les lots, le script calcule les **vecteurs de sens** de chaque fiche (modèle d'embedding de Gemini, 256 dimensions rangées sur 8 bits) dans `public/base/<lot>.vec.json`. Dans l'app, ta question est changée en vecteur avec ta clé (un petit appel gratuit) et comparée aux fiches : « j'ai mal aux genoux après les sauts » trouve des fiches qui ne contiennent aucun de ces mots. Hors ligne ou sans clé, la recherche par les mots (avec synonymes du volley et du corps) marche seule.

### Lancement quotidien

Le workflow tourne **tous les jours à 3 h 17 (UTC)** sur les lots listés dans `scripts/base/lots-actifs.json` (au départ : `validation` seulement). Il avance jusqu'au quota gratuit du jour ou jusqu'à 5 heures de travail, enregistre les fichiers de données directement sur `main` (jamais de code), puis relance la publication de l'app. Le lendemain, il reprend là où il s'est arrêté.

Quand l'échantillon te va, il suffit d'y mettre tous les domaines :

```json
["validation", "technique", "placement", "renfo", "detente", "prevention", "mental"]
```

## Droits des sources

| Source | Licence | Ce qu'on en fait |
| --- | --- | --- |
| [free-exercise-db](https://github.com/yuhonas/free-exercise-db) | Unlicense (domaine public) | Texte traduit et reformulé, **photos reprises** (départ et arrivée) |
| [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) | Texte MIT ; animations © Gym visual sous conditions | **Texte seulement**. Les animations ne sont pas reprises : leurs conditions demandent une licence à part (correction par rapport au plan, qui prévoyait de les afficher avec attribution) |
| Wikipédia en français | CC BY-SA 4.0 | Reformulé, attribution sur la fiche |
| [Étude VolleyVeilig](https://pmc.ncbi.nlm.nih.gov/articles/PMC5541696/) (BMC Musculoskeletal Disorders, 2017) | CC BY 4.0 | Reformulée, attribution sur la fiche |
| [Revue sur la tendinopathie rotulienne](https://pmc.ncbi.nlm.nih.gov/articles/PMC10893258/) (Sports, 2024) | CC BY 4.0 | Reformulée, attribution sur la fiche |
| [Base d'exercices de Let's Talk Volleyball](https://www.letstalkvolleyball.com/drill-database) (Google Sheets public, exercices envoyés par des entraîneurs) | Aucune licence : droits de leurs auteurs | **Synthèse originale seulement** : l'idée de l'exercice, réécrite, avec un lien. Lu en page web (tous les onglets), sinon le premier onglet en CSV |
| Manuel des entraîneurs FIVB, règles officielles FIVB, cahier mobilesport.ch, documents Educ Volley, Smashy et cycle Smashy de la FFVolley | Droits de leurs auteurs | **Synthèse originale seulement**, avec lien. Les documents sont lus pendant la construction et ne sont jamais enregistrés dans le dépôt |

Le contrôle automatique refuse une fiche qui reprend 12 mots à la suite d'un document protégé, et signale dès 8 mots.

### Sources étudiées et écartées (décembre 2026)

Un inventaire de 45 sources proposé par l'utilisateur (recherche faite avec Gemini) a été trié. Retenues : la base d'exercices de Let's Talk Volleyball, les trois documents de la FFVolley (en français, gestes et situations de jeu pour débuter) et la revue sur la tendinopathie rotulienne (CC BY 4.0). Écartées :

- Volleyball1on1 : exercices réservés aux abonnés, tous droits réservés, diffusion large interdite par ses conditions.
- Manuel IMPACT de USA Volleyball et manuel FIVB niveau 1 de 2013 : tous droits réservés, et déjà couverts par les manuels FIVB actuels.
- Études sur la pliométrie (MDPI 2026, PMC7952872, IIARI) : 8 joueuses adolescentes, travail en piscine, ou revue peu reconnue ; trop peu utiles pour un joueur loisir.
- Règles du volley assis, règlements polonais, annuaires de liens : hors sujet.
- Dépôts de code (statistiques, scoutisme, tableaux de score, rotations), jeux de données d'images, de vidéos ou de sifflets : ce ne sont pas des connaissances pour des fiches. VBRotations (Apache 2.0) reste une idée pour un futur tutoriel des rotations.
- Schémas de terrain de Wikimedia Commons : l'app dessine déjà ses propres terrains.

## Comment une fiche est fabriquée

1. **Sources** : l'exercice dans sa base, ou les passages d'un document qui parlent du sujet (choisis par mots-clés, 8 000 caractères au plus par document).
2. **Dédoublonnage** : le même exercice dans l'autre base (même nom une fois nettoyé, un seul candidat) rejoint la fiche ; son identifiant devient un alias pour que les liens tiennent.
3. **Rédaction** : Gemini reçoit les consignes et les documents, marqués « REPRISE AUTORISÉE » ou « SYNTHÈSE SEULEMENT ». Il répond en JSON (schéma sans champ facultatif), liste ce qu'il a ajouté hors des sources et ce qui lui semble faux dans la source.
4. **Contrôle** : schéma des fiches, au moins 3 étapes et un point clé, copie de document protégé, anglicismes (« bump », « spike », « block »…), anglais oublié, chiffres absents des sources, licences et attributions. Une erreur fait refaire la fiche une fois avec la liste des erreurs ; un avertissement est affiché à la relecture.
5. **Enregistrement** : après chaque fiche, dans `public/base/<lot>.json` ; photos dans `public/base/medias/` ; rapport dans `docs/base/rapport-<lot>.md`.

**Reprenable** : une fiche dont les sources et les consignes n'ont pas changé n'est jamais refaite (empreinte). Au quota du jour de l'IA gratuite, le lot s'arrête proprement et le lancement suivant reprend la suite. Les appels sont espacés de 7 secondes (moins de 10 par minute).

**Vérifiée** : une fiche relue et validée est ajoutée à `scripts/base/verifiees.json` avec son empreinte ; elle porte alors le badge « Vérifiée » tant que son contenu ne change pas.

## Lancer la génération

Il faut une fois le secret **`GEMINI_API_KEY`** (ta clé gratuite Google AI Studio) : *Settings → Secrets and variables → Actions → New repository secret*. La variable facultative `GEMINI_MODEL` impose un modèle précis.

- **Sur une demande de fusion** : poser l'étiquette `base-generer`. Les fiches sont ajoutées à la demande de fusion et l'étiquette est retirée à la fin (la reposer relance).
- **Tous les jours, tout seul** : les lots actifs (voir plus haut). Les fiches arrivent sur `main` et l'app est republiée.
- **À la main** : onglet *Actions → Base de connaissances → Run workflow* (lots : `actifs`, `tous` ou une liste ; nombre maximal par lot ; éléments à refaire ; forcer). Même enregistrement sur `main`.

En local :

```bash
node --import ./scripts/ts-resolve.mjs scripts/base/generer.ts --a-blanc           # rassemble les sources, sans IA
GEMINI_API_KEY=… node --import ./scripts/ts-resolve.mjs scripts/base/generer.ts --lot validation --max 5
GEMINI_API_KEY=… node --import ./scripts/ts-resolve.mjs scripts/base/generer.ts --lot renfo,detente --minutes 30
```

Options : `--lot actifs|tous|liste`, `--max N` (par lot), `--seulement technique/manchette,Plank`, `--forcer`, `--minutes N` (arrêt propre après N minutes). Variables facultatives : `GEMINI_MODEL`, `GEMINI_EMBED_MODEL`. Les téléchargements sont gardés dans `.cache/base/` (non versionné).

## Format d'un pack

`src/lib/base/pack.ts` : `{ format, lot, consignes, modele, genereLe, fiches, revue }`. Chaque fiche suit `ficheSchema` (`src/lib/data/schemas.ts`) ; l'app valide les fiches une par une et écarte celles qui sont abîmées. `revue` garde, par fiche, les avertissements du contrôle, les ajouts hors source, les doutes de l'IA et les fusions, pour la relecture.

À côté des packs (`src/lib/base/catalogue.ts`) :

- `public/base/index.json` : le sommaire `{ format, genereLe, packs: [{ lot, fiches, consignes, genereLe, vecteurs }] }`. L'app le lit en premier ; sans sommaire, elle montre le jeu de validation seul.
- `public/base/<lot>.vec.json` : `{ format, lot, modele, dimension, vecteurs: { <id>: { e: empreinte, v: base64 } } }`. Pas copié pour le hors ligne (la recherche par le sens a besoin du réseau).
