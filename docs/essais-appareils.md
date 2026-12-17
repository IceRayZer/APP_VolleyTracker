# Essais sur les appareils

Ce que les tests automatiques vérifient déjà, et ce qu'il reste à essayer à la main sur un vrai téléphone. Compte environ 20 minutes par appareil.

## Déjà vérifié à chaque modification (GitHub Actions)

Les scénarios Playwright tournent dans Chromium sous trois formats :

| Format | Écran | Ce qui tourne |
| --- | --- | --- |
| `telephone` | Pixel 7 (412 px), Android | tous les scénarios |
| `ordinateur` | 1280 px | tous les scénarios |
| `iphone` | iPhone SE (375 px), agent utilisateur de Safari | socle (installation, hors ligne, mises à jour), données, synchronisation, Programme, accessibilité |

- **Accessibilité** (`tests/e2e/accessibilite.spec.ts`) : axe-core contrôle les règles WCAG 2.1 niveau AA sur 13 écrans, en thème sombre et clair (contrastes, noms des boutons et des champs, liens reconnaissables sans la couleur, ordre des titres, langue).
- **Hors ligne** : l'app se recharge sans réseau, le journal se met en file d'attente.
- **Synchronisation** : deux appareils et un faux GitHub.

Le vrai Safari (WebKit) n'est pas installé dans l'environnement de test : le format `iphone` vérifie la mise en page et les consignes propres à l'iPhone, pas le moteur. D'où les essais ci-dessous.

## À essayer sur chaque appareil

Coche au fur et à mesure. En cas de souci : Réglages → Journal technique → « Copier le rapport », et colle-le dans la conversation.

### Installation et hors ligne

- [ ] Ouvrir https://icerayzer.github.io/APP_VolleyTracker/ et installer l'app (Android : menu ⋮ → « Installer l'application » ; iPhone : Partager → « Sur l'écran d'accueil » ; ordinateur : icône dans la barre d'adresse).
- [ ] L'icône apparaît, l'app s'ouvre en plein écran.
- [ ] Mode avion, puis rouvrir l'app : tous les onglets s'affichent, la Bibliothèque aussi.
- [ ] Toujours en mode avion : écrire une note au clavier. Elle est gardée ; au retour du réseau, ses étiquettes arrivent.

### Dictée

- [ ] Coach ou Journal : dicter trois phrases, dans une pièce calme puis dehors. La ponctuation suit l'intonation.
- [ ] Sans réseau : la dictée du navigateur prend le relais, ou l'app dit clairement qu'elle n'est pas disponible.

### Mode séance

- [ ] Lancer une séance du Programme : l'écran ne s'éteint pas pendant l'effort.
- [ ] La voix annonce l'exercice et les bips marquent la fin des séries (son du téléphone activé).
- [ ] Quitter puis revenir : la séance reprend où elle s'était arrêtée.

### Sauvegarde, synchronisation, agenda

- [ ] Réglages → Mes données → Créer une sauvegarde : sur téléphone, « Envoyer le fichier » ouvre le menu Partager ; l'envoyer dans Drive ou Fichiers.
- [ ] Sur un autre appareil : « Restaurer une sauvegarde » avec ce fichier, et la même phrase. Les notes arrivent.
- [ ] (Si compte GitHub) Activer la synchronisation sur le téléphone et l'ordinateur ; créer un chantier sur l'un, rouvrir l'autre : il y est.
- [ ] Programme → Semaine → « Préparer ma semaine », puis « Ajouter à mon agenda » : le fichier s'ouvre dans l'agenda du téléphone, avec une alerte 15 minutes avant.

### Lecture et confort

- [ ] Réglages → Taille du texte « Grande » : rien ne déborde (onglets du Programme, cartes, boutons).
- [ ] Thème clair au soleil : textes lisibles.
- [ ] Lecteur d'écran (TalkBack sur Android, VoiceOver sur iPhone) : parcourir le Coach et une fiche ; chaque bouton a un nom compréhensible.

## Particularités de l'iPhone

- **Installer avant d'écrire** : Safari peut effacer les données d'un site qui n'est pas sur l'écran d'accueil après quelques semaines sans visite. Installée, l'app est protégée.
- **Audio** : l'iPhone enregistre en AAC (m4a), accepté par les services de transcription.
- **Écran allumé** : demande un iOS récent. Si l'écran s'éteint quand même pendant une séance, note-le : c'est une limite de Safari, contournable.
- **Pas de notifications** sans serveur : les rappels s'affichent à l'ouverture, et l'agenda prévient à l'heure.

## Résultats

| Appareil | Navigateur | Date | Résultat |
| --- | --- | --- | --- |
| Ordinateur | Chrome | 2026-12-16 | Dictée 5/5, premiers mots en 1,7 s |
| Android | Chrome | | à faire |
| iPhone | Safari | | à faire |
