# Qui est sur la photo ?

Page web pour faire identifier les personnes sur les 45 photos de famille.
Chaque visage est repéré par un cercle jaune numéroté ; on touche le numéro et on écrit
le nom et ce qu'on sait de la personne. On peut aussi noter le lieu et la date de chaque photo.

Les textes sont rangés dans une **feuille Google Sheets** (gratuite) : vous pouvez les lire
directement depuis votre ordinateur, une ligne par personne et par photo.

Il y a deux choses à faire **une seule fois** : brancher la feuille Google (étape 2), puis
mettre la page en ligne sur GitHub Pages (étape 3).

---

## Étape 1 — Essayer sur l'ordinateur (facultatif)

Double-cliquez sur `index.html`. La page s'ouvre en « mode essai » (bandeau jaune) :
tout marche, mais les textes restent sur l'ordinateur.

## Étape 2 — Créer la feuille Google qui reçoit les textes (10 minutes)

1. Allez sur <https://sheets.google.com> avec votre compte Google, créez une **feuille vierge**
   et appelez-la par exemple « Photos — qui est-ce ».
2. Dans le menu : **Extensions › Apps Script**. Un éditeur de code s'ouvre.
3. Effacez tout ce qu'il contient, puis collez **tout** le contenu du fichier
   `google-sheet/Code.gs` (ouvrez-le avec le Bloc-notes, Ctrl+A, Ctrl+C). Cliquez sur l'icône
   disquette (Enregistrer).
4. En haut à droite : **Déployer › Nouveau déploiement**.
   - Cliquez sur la roue dentée à côté de « Sélectionner le type » › **Application Web**.
   - « Exécuter en tant que » : **Moi**.
   - « Qui peut accéder » : **Tout le monde**.
   - Cliquez **Déployer**.
5. Google demande d'**autoriser l'accès** : choisissez votre compte. S'il affiche
   « Google n'a pas validé cette application », cliquez **Paramètres avancés** puis
   **Accéder à … (non sécurisé)** puis **Autoriser**. (C'est normal : c'est votre propre script,
   il n'a accès qu'à cette feuille.)
6. Copiez l'**URL de l'application Web** (elle commence par `https://script.google.com/macros/s/…/exec`).
7. Ouvrez `config.js` avec le Bloc-notes et collez l'adresse entre les guillemets :

   ```js
   URL_GOOGLE_SHEET: "https://script.google.com/macros/s/XXXXXXXX/exec"
   ```

   Enregistrez.

Pour vérifier : collez l'URL dans votre navigateur ; vous devez voir `{"ok":true,"rows":[]}`.
Un onglet « Annotations » apparaît dans la feuille dès le premier texte enregistré.

> Si un jour vous modifiez `Code.gs`, refaites **Déployer › Gérer les déploiements ›
> (crayon) › Version : Nouvelle version** pour garder la même URL.

## Étape 3 — Mettre la page en ligne avec GitHub Pages

Avec **GitHub Desktop** (déjà installé sur cet ordinateur) :

1. Ouvrez GitHub Desktop, connectez-vous à votre compte GitHub si besoin
   (File › Options › Accounts). Si vous n'avez pas de compte, créez-en un sur <https://github.com>.
2. **File › Add local repository…** et choisissez ce dossier (`Photos Colette\site`).
3. En bas à gauche, écrivez un résumé (ex. « Première version ») puis **Commit to main**.
4. Cliquez **Publish repository** :
   - Nom : `photos-famille` (par exemple)
   - **Décochez** « Keep this code private » (GitHub Pages gratuit exige un dépôt public).
5. Sur le site GitHub, ouvrez le dépôt › **Settings › Pages** :
   - Source : **Deploy from a branch**
   - Branch : **main** / **(root)** › **Save**.
6. Après 1 à 2 minutes, l'adresse s'affiche en haut de cette page, du type
   `https://VOTRE-NOM.github.io/photos-famille/`. C'est le lien à envoyer.

Pour toute modification ultérieure : GitHub Desktop › Commit › **Push origin**.
La page en ligne se met à jour en 1 à 2 minutes.

## Étape 4 — Installer sur l'iPad de la personne

1. Ouvrez le lien dans **Safari**.
2. Touchez le bouton **Partager** (carré avec une flèche) › **Sur l'écran d'accueil**.
3. Une icône « Qui est-ce ? » apparaît, comme une application.

Astuce pour la personne : en touchant une zone de texte, le clavier de l'iPad a une touche
**micro** ; elle peut **dicter** au lieu de taper.

---

## Comment ça marche (pour vous)

- `donnees/photos.js` : la liste des photos et la position des visages, repérés automatiquement
  (177 visages). Si un visage manque, la personne peut l'ajouter avec « Il manque quelqu'un » ;
  si un cercle est en trop, « Retirer ce cercle ». Ces changements sont aussi enregistrés
  dans la feuille.
- Les textes sont d'abord gardés sur la tablette, puis envoyés à la feuille. Sans internet,
  rien n'est perdu : l'envoi se fait automatiquement au retour de la connexion.
- Dans la feuille, colonne `personne` : `v1`, `v2`… = visages repérés (même numéro que sur la
  page si aucun cercle n'a été retiré), `m…` = personnes ajoutées à la main, `photo` = notes
  sur la photo entière.
- Ne regénérez pas `donnees/photos.js` après le début des saisies : les identifiants `v1`, `v2`…
  doivent rester les mêmes.
- Confidentialité : le dépôt GitHub et la feuille (via l'URL du script) sont accessibles
  à quiconque a le lien.
