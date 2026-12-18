# Recette de fin de phase A (lot 14)

Vérification des 4 critères de fin de phase A ([README §8](README.md)) avant de figer la phase et de fusionner `dev` dans `main`.

- **Partie 1** : ce que Claude a vérifié dans son environnement le 17/12/2026 (navigateur Chromium automatisé, MongoDB locale, **BRouter simulé**).
- **Partie 2** : ce qui reste à faire par Gregory, sur ses appareils et son serveur. Chaque ligne se coche.

## 1. Résultats de la vérification automatisée (17/12/2026)

| Critère | Résultat | Comment |
|---|---|---|
| Tests `node:test` | ✅ 185 / 185 | `TEST_MONGODB_URI=… npm test`, base MongoDB réelle |
| 1. Randonnée de 3 jours, segments routés et libres, 2 bivouacs, sur ordinateur | ✅ fonctionnel | Navigateur 1440×900 : inscription, création, 5 points, un segment passé en ligne droite, 2 points changés en bivouac, étapes et bivouacs nommés depuis le panneau des étapes. « Sans aide » n'est **pas** vérifiable par Claude (voir 2.1). |
| 2. Export GPX lisible par une application tierce | ✅ en partie | Les 3 formats (une trace par jour, une trace à segments, ZIP d'un fichier par jour) sont **valides au schéma GPX 1.1** (`xmllint --schema gpx.xsd`, 5 fichiers). Étapes = `trk` nommées, bivouacs = `wpt` avec altitude, `sym` Campground et `type` bivouac. L'ouverture dans Komoot et Wikiloc reste à faire (2.3). |
| 3. Réimport dans Traceo, randonnée équivalente | ✅ | Format conseillé réimporté : 3 étapes, noms d'étapes gardés, **les 2 mêmes bivouacs réutilisés**, distance 62,50 km contre 62,52 km. D+ 10 731 m contre 11 577 m (−7 %), voir « Écarts connus ». |
| 4. Consultation sur iPhone (en ligne) | ✅ en émulation | Chromium en taille iPhone 13 et iPad 7 paysage : connexion, liste, randonnée, profil, étapes. Pas un vrai Safari iOS (2.2). |

### Corrigé pendant la recette

- **iPad, panneau des étapes ouvert** : le profil altimétrique débordait de la barre de la randonnée et passait sous les boutons de la carte (le canevas de Chart.js gardait sa largeur d'avant). Corrigé dans `public/css/traceo.css` (`min-width: 0` sur le profil). Captures : `captures/lot-14/`.

### Écarts connus, conformes aux décisions du lot 10

- Au réimport, tous les segments deviennent **libres** (GPX standard, sans extension Traceo) et la trace est **simplifiée à ~5 m** puis coupée en points tous les ~1 km.
- La simplification enlève des points et donc un peu de D+ : −7 % ici. **Biais** : le relief du BRouter simulé est très irrégulier (400 m d'amplitude au kilomètre) ; l'écart sur un vrai relief est probablement plus faible, à mesurer en 2.4.
- Le format « une seule trace, un segment par jour » réimporté perd ses étapes et ses bivouacs (choix 9 du lot 10).

### Observations tranchées par Gregory (17/12/2026)

- **O1** Sur ordinateur et iPad, ouvrir le panneau des étapes cachait le début de la trace. **Option A** : la trace est maintenant recadrée dans la partie visible de la carte quand on ouvre le panneau (téléphone compris, au-dessus du tiroir). Corrigé (`main.js`, `track-editor.js`).
- **O2** Le bandeau « adresse e-mail non vérifiée » apparaissait coupé au-dessus des étapes sur téléphone. **Option A** : il n'est plus montré que dans « Mes randonnées ». Le panneau repart aussi du haut à chaque changement de vue, car c'était la vraie cause de l'effet « coupé ». Corrigé.
- **O3** Pour créer un bivouac, il faut savoir qu'on touche un point en mode édition. Seule l'aide (?) du panneau des étapes l'explique. **Tranchée le 18/12/2026** : sans attendre le test « sans aide », Gregory a demandé une aide « ? » sur le modèle de celle des étapes. Elle est dans la barre de la randonnée ouverte, juste avant le crayon, visible en consultation comme en édition ; sa bulle s'ouvre au-dessus de la barre et explique : passer en édition, toucher le point (ou insérer un point sur la trace), choisir « bivouac ».

### Hypothèses de cette vérification

- BRouter simulé (chemin sinueux et altitudes synthétiques) : `brouter.de` n'est pas joignable depuis l'environnement de Claude. Le format de réponse est celui de BRouter, pas ses données.
- Fond de carte remplacé par une tuile grise (serveurs de tuiles bloqués) : l'affichage des fonds n'est pas vérifié.
- Envoi d'e-mails non branché : l'échec est bien journalisé (`logs`, type `error`) et l'inscription réussit quand même.

## 2. À faire par Gregory

Sur le serveur, avec l'image de `dev` (vrai BRouter, vraie MongoDB, HTTPS par Traefik).

### 2.1 Critère 1 : une randonnée de 3 jours, sans aide (ordinateur)

- [ ] Faire créer par **une autre personne**, sans explication, une randonnée de 3 jours avec segments sur sentiers et en ligne droite et 2 bivouacs. Noter où elle bloque, en particulier pour trouver comment créer un bivouac (O3).
- [ ] Vérifier que les segments routés suivent bien les sentiers (vrai BRouter, profil `hiking-mountain`).
- [ ] Vérifier le profil : D+ / D- crédibles sur un relief connu.

### 2.2 Critère 4 : vrais iPhone et iPad (Safari)

- [ ] iPhone, Safari : connexion, « Mes randonnées », ouvrir la randonnée, profil, étapes, fiche d'un bivouac.
- [ ] iPhone : ajouter à l'écran d'accueil (PWA), rouvrir → « Mes randonnées » directement.
- [ ] iPad : même parcours, en paysage et en portrait, panneau des étapes ouvert (correction ci-dessus).
- [ ] iPhone ou iPad : position GPS (bouton ◎), autorisation demandée.

### 2.3 Critère 2 : GPX dans des applications tierces

- [ ] Export « Une trace par jour » ouvert dans **Komoot** : trace et étapes présentes ? bivouacs ?
- [ ] Même fichier dans **Wikiloc**.
- [ ] Facultatif : une étape seule et le ZIP « un fichier par jour ».

### 2.4 Critère 3 : réimport avec de vraies données

- [ ] Réimporter l'export : 3 étapes, 2 bivouacs (les mêmes, pas de doublon dans « Mes bivouacs »), distance et D+ proches de l'original (noter l'écart de D+).

### 2.5 Figer la phase A

- [x] Décider d'O3 : aide « ? » dans la barre de la randonnée (18/12/2026).
- [ ] Fusionner `dev` dans `main` (push direct, image `DOCKERHUB_IMAGE_MAIN`).
- [ ] Facultatif : poser une étiquette Git (par exemple `phase-a`) sur ce commit de `main`.
