# Recette de fin de phase B (lot B9)

Vérification des 3 critères de fin de phase B ([README §8](README.md)) avant de figer la phase et de fusionner `dev` dans `main`.

- **Partie 1** : ce que Claude a vérifié dans son environnement le 22/12/2026 (Chromium automatisé, MongoDB locale, vrais tracés du serveur public `brouter.de`).
- **Partie 2** : ce qui reste à faire par Gregory, sur ses appareils et son serveur. Chaque ligne se coche.

## 1. Résultats de la vérification automatisée (22/12/2026)

Parcours joués dans l'interface, avec un auteur (ordinateur), un second utilisateur et un visiteur sans compte (ces deux derniers sur ordinateur 1440×900, iPad paysage et iPhone 13 émulés).

| Critère | Résultat | Comment |
|---|---|---|
| Tests `node:test` | ✅ 262 / 262 | `TEST_MONGODB_URI=… npm test`, base MongoDB réelle |
| 1. Publier une randonnée, créer deux bivouacs, les retrouver par la carte et par texte | ✅ | Randonnée de 3 étapes et 2 bivouacs. Avant 24 h, les bivouacs sont absents de la carte et de la recherche des autres, mais lisibles dans la randonnée publique. Après 24 h (dates avancées en base), ils sont trouvés sur la carte et par « lac ble ». |
| 2. Favori, retrouvé dans « Mes enregistrements », sans pouvoir modifier | ✅ | Pas de bouton d'édition ; l'API refuse modification, trace et suppression (`403`). |
| 3. Un connecté laisse un avis ; un visiteur le voit sans pouvoir en laisser | ✅ | Le « + » ouvre l'invitation à créer un compte ; l'API répond `401`. |

Vérifié aussi :

- **Dépublier** : le lien partagé affiche « Cette randonnée n'est plus publique », la randonnée quitte la recherche et les favoris, et y revient une fois republiée.
- **Export GPX** de la randonnée d'un autre : fichiers valides au schéma GPX 1.1 ; refusé à un visiteur.
- **Compte supprimé** : randonnée publique gardée au nom d'« Utilisateur supprimé », randonnée privée effacée, profil introuvable.
- **Administration** : onglets utilisateurs, randonnées, bivouacs et POI, demandes, avis ; une modification proposée est acceptée, un avis est supprimé et la note suit.
- **Textes juridiques** : l'avis de changement s'affiche une fois, puis plus.
- **Anglais** : fiche publique sans texte d'interface resté en français.
- Aucune erreur serveur dans le journal pendant les parcours.

### Corrigé pendant la recette

- **Téléphone, application décalée après la connexion** : quand la landing page avait défilé jusqu'au formulaire, la carte s'affichait décalée vers le haut, menu et recherche hors de l'écran, avec une bande vide en bas. Le tiroir fermé rendait la page défilable (`.app-view` dans `traceo.css`).
- **iPad, × du panneau couvert** : un message en haut de l'écran recouvrait le × du panneau « Sur la carte ». Les messages se placent maintenant à droite du panneau ouvert.
- **Lien de partage ouvert pendant le chargement** : dans un onglet où Traceo démarrait encore, la fiche s'ouvrait puis la landing page revenait par-dessus. Le lien attend maintenant la fin du démarrage (`main.js`).
- **Altitude à virgule** : le champ de la fiche affichait « 2688.8 » ; il affiche des mètres entiers, comme la lecture.

### Observation tranchée par Gregory (23/12/2026)

- **O1** Sur iPad paysage et ordinateur, la carte des étapes et des avis recouvre la fin du profil altimétrique d'une randonnée publique. Le × de la carte ou le bouton des étapes le dégage. **Option A** : laisser tel quel, la carte se ferme d'un toucher (plutôt que l'arrêter au-dessus de la barre, avec des avis dans une zone plus courte).

### Hypothèses et limites de cette vérification

- iPhone et iPad **émulés par Chromium** : ni Safari, ni clavier réel, ni application installée. Le décalage corrigé ci-dessus n'a été vu que dans cette émulation.
- Les 24 h sont simulées en changeant les dates en base ; l'attente réelle n'est pas testée.
- `brouter.de` n'est pas le BRouter de Gregory : mêmes données OSM en principe, version et date des tuiles différentes.
- Fonds de carte remplacés par une tuile grise, e-mails reçus par un faux serveur, recherche de lieux (ORS) non testée.
- Peu de contenu : la vitesse de la recherche avec beaucoup de randonnées n'est pas mesurée.
- **Biais** : les parcours suivent le plan, écrit par Claude ; ils disent si les fonctions marchent, pas si elles se trouvent facilement.

## 2. À faire par Gregory

Sur le serveur, avec l'image de `dev`, deux comptes et une fenêtre privée pour le visiteur.

### 2.1 Vrais iPhone et iPad (Safari)

- [ ] iPhone : se connecter depuis la landing page. La carte occupe tout l'écran, menu et recherche visibles en haut.
- [ ] iPhone : modifier la fiche d'un bivouac clavier ouvert ; le titre reste visible et rien n'est décalé une fois le clavier fermé (essai en attente depuis la PR 82).
- [ ] iPhone : « Partager » une randonnée, envoyer le lien et l'ouvrir depuis un autre téléphone sans compte.
- [ ] iPad, paysage et portrait : ouvrir une randonnée publique, lire les étapes et les avis (voir O1).

### 2.2 Critères avec de vraies données

- [ ] Compte 1 : publier une randonnée et créer deux bivouacs. **24 h plus tard**, compte 2 : les trouver par la carte et par recherche.
- [ ] Compte 2 : mettre la randonnée en favori, la retrouver, laisser un avis.
- [ ] Fenêtre privée : lire l'avis, vérifier que le « + » demande un compte.

### 2.3 Figer la phase B

- [ ] Relire les CGU et la politique de confidentialité (idéalement avec un juriste).
- [x] Trancher O1 : option A (Gregory, 23/12/2026).
- [ ] Fusionner `dev` dans `main` (push direct).
