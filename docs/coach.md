# Le Coach

Le Coach répond à tes questions de volley, à voix haute ou par écrit, en s'appuyant sur les fiches de l'app.

## Comment il répond

1. **Il cherche d'abord dans les fiches.** Par les mots (hors ligne compris, avec les synonymes du volley et du corps) et, si tu as ta clé Gemini, par le sens. Il garde au plus 14 fiches, en alternant les deux recherches.
2. **L'IA choisit parmi ces fiches seulement.** Elle reçoit ta question, une ligne par fiche (identifiant, titre, domaine, niveau, lieu, matériel, dosage, résumé), ton profil de joueur et les 3 derniers échanges. Elle répond en 3 à 8 phrases et propose 1 à 4 fiches, avec la raison de chacune.
3. **Tout identifiant inventé est écarté** avant l'affichage : une carte exercice mène toujours à une vraie fiche de l'app.
4. **Si tu demandes une séance ou une durée** (« 20 minutes de renfo »), il propose une séance faite de ces fiches, avec un dosage. Un bouton l'enregistre ; elle apparaît dans Programme et se lance en mode séance.
5. **Sans IA** (hors ligne, pas de clé, quota atteint), il le dit et montre les fiches qui parlent de ta question.

La réponse est vérifiée par un schéma (Zod) ; une réponse mal formée est redemandée une fois, puis l'app bascule sur l'autre fournisseur (Groq) si tu as sa clé.

## Ton profil de joueur

Dans **Réglages → Mon profil de joueur** (ou « Modifier mon profil » sur l'écran du Coach) : une présentation libre, ton niveau, ta pratique (salle, beach), tes postes (aucun : pas de poste fixe, il t'explique tous les postes), depuis quand tu joues et combien de séances par semaine. Le Coach le lit avant chaque réponse ; la Synthèse et le Programme s'en serviront aussi.

## Ce qui est gardé

Les 40 derniers échanges, sur ton appareil (clé `coach`) et dans ta sauvegarde chiffrée. « Effacer la conversation » (deux touches) repart de zéro.

## Essai des 20 questions types

Critère de fin de l'étape 8 : les 20 questions types reçoivent une réponse utile avec de vrais exercices. Pour le vérifier : **Réglages → Essai du Coach : 20 questions types → Lancer**. Les questions sont posées une à une (environ 3 minutes, 20 appels à ton IA gratuite), sans toucher à ta conversation. « Copier le rapport » donne le détail à relire ou à coller dans la conversation du projet.

Les questions :

1. Je rate mes manchettes quand le service est flottant, qu'est-ce que je peux travailler seul ?
2. Donne-moi 20 minutes de renfo pour sauter plus haut, j'ai juste un élastique.
3. Explique-moi la rotation en 5-1 quand on est au service.
4. Comment mieux placer mes mains en passe haute ?
5. J'ai mal à l'épaule après les matchs, quels exercices de prévention ?
6. Un échauffement de 10 minutes avant le match ?
7. Comment ne pas paniquer quand je rate trois services de suite ?
8. Quels exercices pour réussir mon service par le haut ?
9. Je suis toujours en retard au contre, que faire ?
10. Une séance de 30 minutes à la maison sans matériel.
11. Comment me placer en défense quand l'adversaire attaque en 4 ?
12. Exercices à deux avec un ballon pour la réception.
13. Comment éviter les entorses de la cheville ?
14. Je saute mal pour attaquer, comment travailler mon élan ?
15. C'est quoi la faute de position ?
16. Que fait le libéro, et qu'est-ce qu'il n'a pas le droit de faire ?
17. Des exercices pour renforcer mes genoux ?
18. Comment mieux communiquer avec mon équipe pendant le match ?
19. Je débute au poste de passeur : par où commencer ?
20. Récupération après un tournoi : qu'est-ce que je fais le lendemain ?

Une question « sans fiche » veut dire qu'aucune fiche de la base ne correspondait : c'est un trou à combler dans la base (ou une question de pure théorie, comme la 15).

## Fichiers

- `src/lib/coach/coach.ts` : choix des fiches, consignes et schéma de la réponse, contrôle des identifiants, séance à enregistrer, conversation gardée.
- `src/lib/coach/demander.ts` : la question à l'IA, avec le repli sans IA.
- `src/lib/coach/essai.ts` : essai des 20 questions et rapport.
- `src/screens/Coach.tsx`, `src/screens/coach/Essai.tsx`, `src/components/ChampDicte.tsx` (champ dicté), `src/components/ProfilCard.tsx`.
