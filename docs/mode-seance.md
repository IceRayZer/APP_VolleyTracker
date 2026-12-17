# Le mode séance

Une séance (proposée par le Coach, par le Programme, ou d'un seul exercice avec « Faire maintenant » sur une fiche) se lance en plein écran, à l'adresse `#/seance/<id>`. Elle se fait en touchant seulement « Suivant ».

## Le déroulé

Pour chaque exercice :

1. **Présentation** : le titre, le dosage en gros (« 3 séries de 8 par côté »), 2 ou 3 points clés de la fiche. La voix les annonce. « Suivant » quand tu es en place.
2. **Séries** : une étape par série. En répétitions (« 8 par côté »), elle attend « Suivant ». En durée (« 30 s »), le minuteur géant décompte et passe tout seul à la suite.
3. **Repos** entre les séries : la durée de la fiche, sinon 30 secondes. Minuté, il passe tout seul ; « Suivant » l'écourte.
4. Un exercice donné en minutes (« 10 min ») est une seule étape minutée.

À la fin : « Séance terminée », la séance passe en « faite » et « Faire le bilan dans le Journal » ouvre un bilan relié à la séance (la note et la séance gardent chacune le lien vers l'autre).

## Pendant la séance

- **Minuteur géant**, lisible de loin, compté avec l'horloge (juste même si le téléphone ralentit l'app).
- **Écran maintenu allumé** (Screen Wake Lock), redemandé quand tu reviens dans l'app. Si le téléphone ne le permet pas, l'app te le dit.
- **Voix** : la synthèse vocale du téléphone, en français, hors ligne sur la plupart des appareils. **Bips** sur les 3 dernières secondes, et une vibration à la fin d'une étape minutée. Les deux se coupent en haut de l'écran (réglage gardé).
- **Pause** et **étape précédente** pour les étapes minutées.
- **Quitter** garde l'avancée : les exercices finis sont cochés, et « Reprendre » repart au premier exercice pas fait.

## Fichiers

- `src/lib/seance/deroule.ts` : étapes de la séance, lecture des durées écrites (« 1 min 30 », « 30-45 s »), temps et pauses, reprise.
- `src/lib/seance/guidage.ts` : voix, bips, vibration, écran allumé.
- `src/screens/Seance.tsx` (l'écran), `src/screens/programme/MesSeances.tsx` (la liste dans Programme).
