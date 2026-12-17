# Sauvegarde, synchronisation et rappels

Tout le suivi vit dans le navigateur de l'appareil (IndexedDB). Trois façons de ne pas le perdre et de le retrouver ailleurs, de la plus simple à la plus automatique.

## 1. Le fichier de sauvegarde (pour tout le monde)

**Réglages → Mes données → Créer une sauvegarde.**

- Un fichier `.vtbak` chiffré par une phrase secrète (PBKDF2-SHA256, 600 000 itérations, puis AES-GCM). Sans la phrase, il est illisible.
- Tout y est : notes, audios d'origine, séances, chantiers, programme, favoris, profil, réglages. Jamais les clés IA, le jeton GitHub ni la phrase de synchronisation.
- Sur un téléphone qui sait partager un fichier (Android, iPhone), le bouton **Envoyer le fichier** ouvre le menu Partager : Drive, Fichiers, mail, message à soi-même. Un lien « Ou le télécharger » reste juste dessous. Sur ordinateur, le fichier se télécharge.
- **Restaurer une sauvegarde** fusionne au lieu d'écraser : pour chaque élément, la version la plus récente gagne ; rien n'est effacé.

Le format est décrit dans [contrat-de-donnees.md](contrat-de-donnees.md).

## 2. La synchronisation par Gist (option avancée, compte GitHub)

**Réglages → Mes données → Synchroniser mes appareils.** Pour qui a un téléphone et un ordinateur et ne veut plus penser aux fichiers. Elle reste 100 % gratuite et sans serveur : un Gist secret de ton propre compte GitHub sert de boîte aux lettres. « Secret » veut dire non listé, pas privé : il n'apparaît dans aucune recherche, mais quelqu'un qui aurait son adresse pourrait l'ouvrir. Il n'y verrait qu'un texte chiffré, illisible sans ta phrase.

### La mettre en route (une fois par appareil)

1. Sur GitHub, crée un jeton limité aux Gists : le lien de l'app ouvre la page avec la case « gist » déjà cochée. Choisis une durée, puis « Generate token ».
2. Colle le jeton dans l'app, avec une phrase secrète (au moins 8 caractères) : la même sur tous tes appareils.
3. Sur l'autre appareil, même jeton (ou un deuxième jeton) et même phrase : il retrouve le Gist tout seul.

### Ce qui se passe

- **Quand** : à l'ouverture de l'app, quand elle revient au premier plan, au retour du réseau, quand tu la quittes, et sur « Synchroniser maintenant ». Pas deux synchronisations automatiques à moins de 30 secondes d'écart.
- **Comment** : l'app lit la copie du Gist, la fusionne (même règle que la restauration : la version la plus récente de chaque élément gagne), puis envoie le résultat, seulement s'il diffère de ce que le Gist contient déjà. Deux appareils à jour ne réécrivent rien.
- **Ce qui part** : la même sauvegarde chiffrée que le fichier, mais sans les audios ni les photos (trop lourds pour un Gist : ils passent par le fichier), sans les réglages propres à l'appareil (thème, taille du texte, essais de dictée) et sans les tâches IA en attente. GitHub ne voit qu'un texte illisible, découpé en morceaux de 900 Ko.
- **Jamais** : si la phrase n'ouvre pas la copie du Gist, rien n'est envoyé et rien n'est écrasé ; l'app le dit en clair. Même chose si l'autre appareil a une version plus récente de l'app.
- **Le jeton et la phrase** restent sur l'appareil, avec les clés IA : jamais dans une sauvegarde, masqués dans le journal technique, et chiffrés si le verrou des clés est activé (la synchronisation attend alors le déverrouillage).
- **Arrêter** : « Arrêter sur cet appareil » (deux touchers) oublie le jeton et la phrase ; le Gist reste sur GitHub, à supprimer sur github.com si tu veux.

### Messages d'erreur

| Message (début) | Cause | Que faire |
| --- | --- | --- |
| Jeton GitHub refusé ou expiré | jeton expiré, révoqué ou mal collé | en créer un nouveau et le recoller |
| Ce jeton n'a pas le droit d'écrire des Gists | case « gist » décochée | recréer le jeton avec la case |
| GitHub limite les appels pour l'instant | quota de l'API (5 000 appels par heure) | rien : nouvel essai plus tard, tout seul |
| Pas de réseau | hors ligne | rien : reprise au retour de la connexion |
| Cette phrase n'ouvre pas la copie rangée dans ton Gist | phrase différente de l'autre appareil | taper la même phrase |

Code : `src/lib/sync/` (client Gist, découpage, fusion), écran `src/components/SyncCard.tsx`. Tests : `src/lib/sync/synchro.test.ts` et `tests/e2e/synchro.spec.ts` (deux appareils et un faux GitHub : le chantier créé sur l'un arrive sur l'autre, rien de lisible n'est envoyé, une mauvaise phrase n'écrase rien).

**Pas proposée par défaut aux amis** : elle demande un compte GitHub. Le fichier de sauvegarde reste la méthode de tout le monde.

## 3. Les rappels et l'agenda

Une app web ne peut pas envoyer de notification sans serveur. Les rappels s'affichent donc **à l'ouverture**, en haut du Coach, deux au plus, du plus utile au moins utile :

1. la séance prévue aujourd'hui par ta semaine (« Lancer ») ;
2. le bilan d'hier, si c'était un jour de volley et que rien n'est noté depuis ;
3. le point d'étape d'un chantier ouvert depuis 14 jours sans difficulté notée ;
4. ta semaine à préparer, le dimanche (pour la suivante) et le lundi, si tu suis le Programme ;
5. ta sauvegarde, si la dernière (fichier ou synchronisation) date de 7 jours ou plus. Sans aucune sauvegarde, on compte depuis le premier élément de ton suivi : rien le premier jour.

« Plus tard » cache un rappel jusqu'au lendemain.

Pour être prévenu à l'heure, **Programme → Semaine → Ajouter à mon agenda** : un fichier calendrier (`.ics`) avec les séances prévues de la semaine, à l'heure choisie, et une alerte 15 minutes avant. Il s'ouvre dans Google Agenda, Calendrier (iPhone) ou Outlook. Code : `src/lib/rappels/`, `src/lib/programme/agenda.ts`.
