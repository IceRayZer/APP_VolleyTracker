# Le Programme (étape 11)

Le Programme transforme ce que dit ta Synthèse en exercices concrets, au bon moment de ta semaine. Tout est composé **sur ton appareil, sans IA** : ça marche hors ligne et sans clé, et les mêmes règles donnent toujours le même résultat, donc tout s'explique.

Onglet Programme : `#/programme` (Aujourd'hui), `#/programme/semaine`, `#/programme/chantiers`, `#/programme/favoris`.

## Aujourd'hui : la séance du jour

Tu choisis :

- **Où** : maison, salle, dehors (et plage si tu fais du beach) ; « Avec un partenaire » ouvre les exercices à deux ;
- **Combien de temps** : 10 à 60 minutes ;
- **Pour quoi** : séance complète, séance légère, échauffement avant le match, récup. Le Programme choisit pour toi selon tes jours de volley (avant le match un jour de volley, légère la veille, récup le lendemain), tu changes d'un toucher.

La séance arrive tout de suite, bloc par bloc, et **chaque exercice dit pourquoi il est là** (« Ton chantier « Contre » », « Échauffement : prépare tes articulations »…). « Autre proposition » tire d'autres exercices, « Lancer la séance » ouvre le mode séance, « Garder pour plus tard » la range dans Mes séances.

| Forme | Blocs (part du temps) |
| --- | --- |
| Séance complète | Échauffement 15 %, tes chantiers 50 %, physique 25 %, retour au calme 10 % |
| Séance légère | Échauffement 20 %, tes chantiers 60 %, retour au calme 20 % (ni renfo ni sauts) |
| Avant le match | Mobilité 40 %, activation 30 %, avec ballon 30 % |
| Récup | Mobilité et étirements 70 %, tête (respiration, concentration) 30 % |

Sans chantier, le bloc principal travaille les bases (technique et placement). Le temps qu'un bloc ne peut pas remplir revient au bloc principal.

### Quelles fiches

Une fiche n'est proposée que si elle est **faisable** :

- le lieu : une fiche « maison » se fait aussi en salle ou dehors, une fiche « dehors » à la plage ;
- le matériel : le tien (Réglages → Mon profil de joueur → Ton matériel chez toi ; sans réponse, on suppose un ballon) plus celui du lieu (en salle : ballon, filet, mur, plots, tapis, banc) ;
- le nombre de joueurs (2 avec un partenaire) ;
- le niveau : au plus un cran au-dessus du tien.

Puis on classe : sert ton chantier (+6 si le geste est visé, +3 pour le domaine), favori (+4), à ton niveau (+2), mot-clé du bloc (échauffement, étirements… +2), faite il y a moins de 3 jours (−3, pour varier), et un petit tirage lié au jour (la séance change d'un jour à l'autre, pas dans la journée). « Pas pour moi » : jamais proposée.

### Garde-fous

Appliqués avant de choisir, et affichés en haut de la séance :

- douleur forte (7/10 et plus) ou notée 3 fois en 4 semaines : « montre-la à un professionnel de santé », ni sauts ni renfo ;
- douleur notée 2 fois : pas de sauts ;
- volley demain : pas de renfo lourd ni de sauts ;
- volley hier : pas de sauts ;
- grosse semaine (au moins 3 séances et 1,5 fois ta moyenne des 3 semaines d'avant) : séance raccourcie d'un tiers, sans sauts.

Les douleurs et la charge viennent des calculs de la Synthèse (docs/synthese.md).

## Semaine

Coche tes **jours de volley** (club, entraînement, match) et le nombre de **séances perso** voulues en plus (2 par défaut). « Préparer ma semaine » place les séances sur les jours restants :

- un jour libre reçoit une séance complète de 25 min, le lendemain d'un volley une récup de 10 min, la veille une séance légère de 15 min ;
- on préfère les séances complètes et on évite deux séances perso collées (note de chaque choix : complète 3, récup 2, légère 1, −2 par paire collée ; à égalité, le plus grand écart l'emporte) ;
- rien sur les jours déjà passés.

La semaine montre chaque jour (volley, séance, repos), l'avancement (« 1 / 2 séances faites ») et ce qui a changé par rapport à la semaine d'avant. « Refaire cette semaine » recompose les séances pas encore commencées ; celles faites ou commencées restent. À partir du vendredi, tu peux préparer la semaine suivante.

## Chantiers

Un chantier = un point faible, avec :

- un **critère de réussite** concret (« 8 services sur 10 dans le terrain, deux entraînements de suite ») ;
- sa **progression** : difficultés notées dans ton journal ces 2 dernières semaines face aux 2 d'avant, exercices faits pour ce chantier ;
- 3 exercices de la Bibliothèque pour lui (à la maison, sinon en salle), et un lien vers le Coach.

Ils naissent de la Synthèse (« En faire mon chantier » sur la priorité n°1, ou les propositions en haut de l'onglet Chantiers), ou de toi (« Ajouter un chantier moi-même »). Les séances travaillent les 3 premiers ; « Passer en n°1 » change l'ordre.

**Point d'étape** : au bout de 14 jours, si ton journal ne note plus de difficulté sur ce sujet depuis 14 jours, l'app demande « Tu notes encore des soucis en … ? ». « Oui, encore » repose la question 7 jours plus tard ; « Non, c'est réglé » ferme le chantier (il reste visible dans « Réglés » et se rouvre d'un toucher).

## Favoris et « Pas pour moi »

« Ajouter à mon programme » sur une fiche de la Bibliothèque ou sous un exercice proposé par le Coach : la fiche passe devant dans tes séances. « Pas pour moi » l'écarte (et la retire des favoris) ; elle se remet depuis l'onglet Favoris. Une copie de chaque favori est gardée : il reste lisible même si la fiche sort un jour de la base.

## Boucle de progression

À la fin d'une séance : « C'était comment ? » Facile, Bien ou Dur (difficulté ressentie 2, 3 ou 4 sur 5, posée sur chaque exercice fait). La fois suivante :

- Dur : la variante plus facile de la fiche, sinon une série de moins ;
- Facile : la variante plus dure, sinon une série de plus ;
- Bien : rien ne change.

L'exercice ajusté le dit dans sa raison (« C'était dur la dernière fois : commence par … »).

## Données

- Profil (kv `profil`) : `joursVolley` (0 = lundi … 6 = dimanche), `seancesPerso`, `materiel`.
- Chantiers (table `chantiers`) : `verifieLe` = dernière réponse « Oui, encore ».
- Favoris (table `ficheUser`) : `favoriLe`, `ecarteeLe`, `copie`.
- Séances (table `seances`) : origine `programme`, `programmeId` pour celles de la semaine, `raison` et `chantierId` sur chaque exercice, `ressenti` de 1 (très facile) à 5 (très dur).
- Semaines (table `programmes`) : `semaine` (lundi), `resume`, `ajustements`, `chantiers`, `seances`.
- Dernier cadre choisi pour la séance du jour : réglages, `seanceDuJour`.

Tout est dans la sauvegarde (.vtbak). Code : `src/lib/programme/` (selection, composer, semaine, chantiers, store), écrans `src/screens/programme/`.

## Critère de fin de l'étape

Tu suis une semaine complète proposée par l'app.
