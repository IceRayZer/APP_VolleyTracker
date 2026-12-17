# La Synthèse

Ce que ton journal dit de ton jeu, comme le dirait un entraîneur qui aurait tout écouté. Elle se met à jour toute seule à chaque nouvelle note analysée.

## Deux parties

- **Les chiffres et les preuves** sont calculés sur ton appareil, hors ligne compris, à partir des étiquettes de tes notes (`src/lib/synthese/calcul.ts`, règles des tendances dans `src/lib/data/trends.ts`). Ils sont calculés de la même façon à chaque fois.
- **La mise en mots** est faite par l'IA (`src/lib/synthese/redaction.ts`). Elle reçoit seulement ces chiffres et les phrases de ton journal, et n'a pas le droit d'en ajouter. Le texte est gardé sur l'appareil et refait seulement quand le journal a changé (empreinte du dossier). Sans IA, tout le reste s'affiche quand même.

Il faut au moins 3 notes analysées. Avant, « Voir un exemple » montre la Synthèse d'un joueur fictif sur 4 semaines (rien n'est ajouté à ton journal).

## Ce que tu vois (Maintenant)

- **Ta priorité n°1**, en une phrase chiffrée : « Ton contre revient 7 fois en 2 semaines, dont 7 comme une difficulté. C'est ta priorité n°1. » C'est le sujet le plus difficile des 14 derniers jours (au moins 3 mentions). « Des exercices pour ça » prépare la question au Coach.
- **Tes forces** (score d'au moins 0,5) et **ce qui est aussi à travailler**, avec la tendance face aux 14 jours d'avant : en progrès, stable, recule, nouveau.
- **Ce qu'on te dit** : conseils et reproches du coach et des coéquipiers sur 4 semaines, regroupés par sujet. « Dit par plusieurs » quand au moins deux personnes le disent ; « Tu le notes aussi » quand tu l'as noté toi-même comme une difficulté.
- **Tes questions ouvertes**, chacune avec une fiche de la Bibliothèque qui y répond peut-être, et « Demander au Coach ».
- **Physique et santé** : les douleurs qui reviennent (zone, nombre de fois, intensité max ; conseil de voir un professionnel si elle est forte ou revient souvent), la fatigue moyenne, et les jours de volley de la semaine face aux 3 semaines d'avant.
- **Mental** : confiance et humeur (2 semaines face aux 2 d'avant, courbe sur 8 semaines, vue en tableau) et ce que tu notes de difficile sur le mental.
- **Chaque point a ses preuves** : la phrase exacte, la date, et un lien vers la note.
- **Pas d'accord ?** Dis-le (« La réception va mieux depuis mardi ») : c'est ajouté à ton journal comme une note, donc compté à la prochaine analyse.

## Récaps

- **Semaine** : 5 lignes (notes, jours de volley, matchs ; ce qui a marché, ce qui a coincé, ce qui a bougé ; la priorité de la semaine qui vient). Pour la semaine en cours, l'IA les rédige ; les semaines d'avant se parcourent avec les flèches.
- **Mois** : les mêmes lignes, la progression par sujet (mois d'avant, puis ce mois-ci) et les chantiers résolus.
- **Saison** : la frise des 6 derniers mois, un sujet par ligne, bleu quand c'est plutôt réussi et rouge quand c'est plutôt difficile, avec le signe dans la case et la vue en tableau.
