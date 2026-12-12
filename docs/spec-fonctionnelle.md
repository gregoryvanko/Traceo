# Traceo : spécification fonctionnelle

> Statut : **brouillon v0.1** (12/12/2026), à relire par Gregory.
> Ce document décrit **ce que** fait l'application, pas **comment** elle est construite. Aucun choix de stack technique n'y est fait.
> Les points non tranchés sont regroupés dans la section [Hypothèses, ambiguïtés et questions ouvertes](#9-hypothèses-ambiguïtés-et-questions-ouvertes). Chaque exigence qui repose sur une hypothèse y renvoie par un identifiant `H-xx` ou `Q-xx`.

---

## 1. Vision

Traceo est une web app qui permet de **planifier des randonnées d'un ou plusieurs jours** avec des **lieux de bivouac**, de **partager** traces et bivouacs au sein d'une **communauté**, puis de **consulter** sa randonnée sur le terrain, y compris sans réseau.

L'utilisateur peut :

- construire sa propre randonnée sur une carte ;
- ou reprendre une randonnée existante publiée par la communauté ;
- puis la « suivre », c'est-à-dire **la consulter et l'exporter** (GPX). La navigation en direct (guidage) relève d'une future application iOS distincte, hors périmètre de ce document.

## 2. Périmètre et découpage

Le périmètre cible est **C**, construit progressivement :

| Phase | Nom | Contenu résumé |
|---|---|---|
| **A** | Planificateur | Carte OSM, construction de trace (routage sentiers + points libres), découpage en étapes, bivouacs personnels, import/export GPX, gestion de ses randonnées. |
| **B** | Communauté | Publication de randonnées et de bivouacs, recherche, fiche publique, reprise d'une randonnée existante, avis, signalement. |
| **C1** | Terrain hors ligne | Mise hors ligne d'une randonnée dans la PWA (carte de la zone, trace, étapes, bivouacs) et affichage de la position GPS actuelle, **sans guidage**. |

Chaque phase est livrable et utilisable seule : A est utile sans B, B s'appuie sur A, C1 s'appuie sur A (et profite de B).

### Hors périmètre (pour toutes les phases de ce document)

- Navigation en direct, guidage vocal, alertes de hors-trace, enregistrement de trace en temps réel : **future app iOS**.
- **Réglementation** du bivouac (parcs nationaux, réserves, arrêtés locaux) : **reportée**, à traiter plus tard.
- Validation officielle des bivouacs : les bivouacs sont des points communautaires, sans garantie.
- Réservation de refuges, météo, messagerie entre utilisateurs, monétisation (sauf décision contraire, voir `Q-12`).

## 3. Glossaire

| Terme | Définition |
|---|---|
| **Randonnée** | Objet principal : un itinéraire complet, sur un ou plusieurs jours, avec un titre, une description, une trace, des étapes et des bivouacs. |
| **Trace** | La ligne continue du parcours (suite de coordonnées, avec altitude quand elle est connue). |
| **Point de passage** | Point placé par l'utilisateur pour façonner la trace. La trace est calculée entre deux points de passage successifs. |
| **Segment** | Portion de trace entre deux points de passage. Chaque segment a un **mode** : *routé* (sur sentiers) ou *libre* (ligne droite). |
| **Étape** | Portion de randonnée correspondant à une journée. Une étape commence au départ ou à un bivouac et se termine à un bivouac ou à l'arrivée. |
| **Bivouac** | Point (coordonnées) où l'on peut passer la nuit. Il peut être **personnel** (dans une randonnée, visible par son auteur) ou **communautaire** (publié, visible par tous). Jamais validé officiellement. |
| **POI** | Point d'intérêt optionnel dans une randonnée (source d'eau, point de vue, passage délicat…). Voir `Q-07`. |
| **Communauté** | Ensemble des utilisateurs qui publient et consultent randonnées et bivouacs. |
| **Mise hors ligne** | Action qui rend une randonnée consultable sans réseau sur l'appareil. |

## 4. Utilisateurs et contextes d'usage

| Profil | Description |
|---|---|
| **Visiteur** (non connecté) | Découvre l'app. En phase B, peut consulter les contenus publics (voir `Q-03`). |
| **Randonneur** (connecté) | Planifie, publie, reprend, met hors ligne. |
| **Modérateur / admin** | Traite les signalements (phase B). Peut être Gregory seul au départ (`H-08`). |

| Contexte | Appareil | Usage principal |
|---|---|---|
| **Préparation** | Desktop (souris, grand écran) | Construire et éditer la randonnée, découper en étapes, placer les bivouacs, importer/exporter. |
| **Préparation légère** | iPad | Consulter, retoucher légèrement, rechercher dans la communauté. |
| **Terrain** | iPhone | Consulter la randonnée hors ligne, voir sa position, exporter le GPX vers une autre app. |

## 5. Exigences transverses (toutes phases)

- **T-01 PWA** : l'application est installable sur l'écran d'accueil (iPhone, iPad, desktop) et se lance comme une app.
- **T-02 Responsive** : trois mises en page cibles, téléphone (portrait prioritaire), tablette, desktop. Sur téléphone, la carte occupe l'écran et les panneaux s'ouvrent en tiroir.
- **T-03 Carte** : fond de carte **OpenStreetMap**, avec l'attribution « © OpenStreetMap contributors » toujours visible sur la carte (exigence de la licence ODbL et de la politique d'usage des tuiles OSM).
- **T-04 Langue** : interface en français. Multilingue : voir `Q-11`.
- **T-05 Unités** : kilomètres, mètres, heures/minutes.
- **T-06 Compte** : création de compte et connexion requises pour sauvegarder une randonnée (`H-02`).
- **T-07 Données personnelles** : un utilisateur peut exporter ses données et supprimer son compte. Le sort de ses contenus publiés à la suppression est une question ouverte (`Q-05`).
- **T-08 GPX** : format d'échange de référence, GPX 1.1.
- **T-09 Dépendance au routage** : le routage automatique utilise un service hébergé spécialisé randonnée, **OpenRouteService, profil `foot-hiking`**. L'application doit rester utilisable (tracé par points libres) si ce service est indisponible ou si son quota est atteint.

---

## 6. Phase A : Planificateur

Objectif : un randonneur seul peut préparer entièrement une randonnée multi-jours sur desktop et en récupérer le GPX.

### A.1 Carte

- **A-01** Afficher une carte OSM navigable (zoom, déplacement, plein écran).
- **A-02** Rechercher un lieu par nom (ville, sommet, refuge) pour centrer la carte (`Q-08` sur le service de recherche).
- **A-03** Centrer la carte sur la position de l'utilisateur, sur demande et après autorisation.
- **A-04** Changer de fond de carte si plusieurs sont proposés (ex. carte topographique). Le fond par défaut est OSM (`Q-09`).

### A.2 Construction de la trace

- **A-10** Créer une nouvelle randonnée (titre obligatoire, description facultative).
- **A-11** Ajouter un point de passage par clic/tap sur la carte. Le premier point est le départ.
- **A-12** **Mode routé** : entre deux points de passage, la trace suit les sentiers et chemins calculés par OpenRouteService (profil `foot-hiking`).
- **A-13** **Mode libre** : entre deux points de passage, la trace est une ligne droite (hors sentier, passage non cartographié).
- **A-14** Le mode est choisi **par segment** : un mode par défaut s'applique aux nouveaux points, et l'utilisateur peut changer le mode d'un segment existant (`H-04`).
- **A-15** Déplacer un point de passage par glisser-déposer. Les segments adjacents sont recalculés.
- **A-16** Insérer un point de passage au milieu d'un segment (en tirant sur la trace).
- **A-17** Supprimer un point de passage. Les segments adjacents sont fusionnés et recalculés.
- **A-18** Annuler / rétablir les dernières modifications.
- **A-19** Inverser le sens de la randonnée.
- **A-20** Boucler la randonnée (relier l'arrivée au départ).
- **A-21** Si le routage échoue pour un segment (aucun chemin trouvé, service indisponible, quota atteint), l'utilisateur en est informé et le segment bascule en mode libre, avec une indication visuelle distincte.
- **A-22** Limites connues : le service hébergé accepte au plus **50 points de passage par requête**. Le comportement attendu au-delà (découpage transparent par segments) est une hypothèse (`H-05`).

### A.3 Informations calculées

- **A-30** Distance totale et par étape.
- **A-31** Dénivelé positif et négatif, total et par étape.
- **A-32** Profil altimétrique interactif : survoler le profil montre le point correspondant sur la carte, et inversement.
- **A-33** Durée estimée de marche, totale et par étape, selon une règle à définir (`Q-06`).
- **A-34** Altitudes minimale et maximale.

### A.4 Étapes (jours)

- **A-40** Découper la randonnée en étapes. Une étape correspond à une journée.
- **A-41** Créer une coupure d'étape en un point de la trace. Par défaut, une coupure d'étape est un bivouac (`H-06`).
- **A-42** Déplacer une coupure le long de la trace ; distances, dénivelés et durées des étapes se mettent à jour.
- **A-43** Nommer une étape et lui ajouter une note.
- **A-44** Afficher la liste des étapes avec leurs statistiques et les mettre en évidence sur la carte et le profil.
- **A-45** Une randonnée d'une journée n'a qu'une étape, sans bivouac.

### A.5 Bivouacs personnels

- **A-50** Placer un bivouac sur la carte, sur la trace ou à côté (`Q-04` : un bivouac doit-il être sur la trace ?).
- **A-51** Renseigner un bivouac : nom, description, et attributs facultatifs (source d'eau à proximité, abri, terrain plat, capacité en tentes, altitude). La liste d'attributs est à valider (`Q-07`).
- **A-52** Ajouter une ou plusieurs photos à un bivouac (`Q-10` sur le stockage et les droits).
- **A-53** En phase A, les bivouacs sont **privés** : seul leur auteur les voit.
- **A-54** Ajouter des POI facultatifs le long de la trace (eau, point de vue, danger…) (`Q-07`).

### A.6 Import et export GPX

- **A-60** **Importer** un fichier GPX pour créer une randonnée :
  - une trace (`trk`) devient la trace de la randonnée ;
  - une route (`rte`) devient une suite de points de passage ;
  - les waypoints (`wpt`) deviennent des POI, ou des bivouacs si l'utilisateur le choisit (`H-07`).
- **A-61** Une trace importée est modifiable. Les segments importés sont en mode libre et conservent leur géométrie d'origine (pas de recalcul automatique).
- **A-62** Si le fichier contient plusieurs traces, l'utilisateur choisit de les fusionner (une trace = une étape) ou d'en garder une seule.
- **A-63** Signaler clairement un fichier invalide ou vide.
- **A-64** **Exporter** une randonnée en GPX :
  - toute la randonnée en un fichier, chaque étape en segment de trace (`trkseg`) ou en trace distincte (`Q-02`) ;
  - ou une étape seule ;
  - les bivouacs et POI en waypoints (`wpt`), avec nom et description.
- **A-65** Le GPX exporté est lisible par les applications de randonnée et GPS courants (critère d'acceptation : test d'ouverture dans au moins deux applications tierces à choisir).

### A.7 Gestion de mes randonnées

- **A-70** Lister mes randonnées (titre, distance, D+, nombre d'étapes, date de modification).
- **A-71** Ouvrir, renommer, dupliquer, supprimer une randonnée (avec confirmation).
- **A-72** Sauvegarde automatique pendant l'édition.
- **A-73** Consulter une randonnée en lecture seule sur mobile (carte, étapes, profil, bivouacs), en ligne. La consultation hors ligne arrive en C1.

### Critères de fin de phase A

1. Sur desktop, un utilisateur crée une randonnée de 3 jours mêlant segments routés et libres, avec 2 bivouacs, sans aide.
2. Il exporte le GPX et l'ouvre dans une application tierce ; trace, étapes et bivouacs sont présents.
3. Il réimporte ce GPX dans Traceo et retrouve une randonnée équivalente.
4. Il consulte la randonnée sur son iPhone (en ligne).

---

## 7. Phase B : Communauté

Objectif : partager traces et bivouacs, et permettre de partir d'une randonnée existante.

### B.1 Publication

- **B-01** Une randonnée a une **visibilité** : *privée* (défaut), *publique*. Option *non listée, accessible par lien* : voir `Q-01`.
- **B-02** Publier une randonnée demande un minimum d'informations : titre, description, région (déduite de la trace si possible), au moins une photo facultative.
- **B-03** Dépublier une randonnée la retire des recherches. Les copies déjà faites par d'autres utilisateurs restent chez eux (`H-09`).
- **B-04** Publier un **bivouac** de manière indépendante d'une randonnée, pour qu'il apparaisse sur la carte communautaire.
- **B-05** Lors de la publication d'une randonnée, l'auteur choisit quels bivouacs personnels publier en même temps.
- **B-06** Chaque contenu publié affiche son auteur (pseudo) et sa date.
- **B-07** Un avertissement est affiché sur tout bivouac communautaire : « point proposé par la communauté, non vérifié ; renseignez-vous sur les règles locales ». (La réglementation détaillée reste hors périmètre.)

### B.2 Découverte et recherche

- **B-10** Rechercher des randonnées publiques par zone sur la carte et par texte.
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Difficulté : voir `Q-06`.
- **B-12** Afficher sur la carte les **bivouacs communautaires** de la zone visible, en couche activable.
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs, photos, avis, auteur, bouton d'export GPX.
- **B-14** Fiche publique d'un bivouac : position, attributs, photos, avis, randonnées qui l'utilisent.

### B.3 Reprendre une randonnée existante

- **B-20** Depuis une fiche publique, **reprendre** la randonnée : une copie privée est créée dans « Mes randonnées », modifiable librement.
- **B-21** La copie garde un lien vers l'original (« inspirée de… »). Les modifications ultérieures de l'original ne sont pas propagées (`H-10`).
- **B-22** Exporter le GPX d'une randonnée publique sans la reprendre.
- **B-23** En construisant sa trace (phase A), ajouter un bivouac communautaire à sa randonnée en le sélectionnant sur la carte.

### B.4 Avis et qualité

- **B-30** Laisser un avis sur une randonnée ou un bivouac : note (1 à 5) et commentaire, avec date de passage facultative.
- **B-31** Un bivouac affiche la date du dernier avis, pour juger de la fraîcheur de l'information.
- **B-32** Signaler un contenu (inapproprié, faux, dangereux, lieu interdit). Les signalements arrivent dans une file de modération.
- **B-33** Le modérateur peut masquer ou supprimer un contenu et en informer l'auteur.
- **B-34** Détection de doublons : à la publication d'un bivouac proche d'un bivouac existant (distance à définir), proposer de rejoindre l'existant plutôt que d'en créer un nouveau.

### B.5 Profil

- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés.
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

### Critères de fin de phase B

1. Un utilisateur publie une randonnée et deux bivouacs ; un second utilisateur les trouve par la carte et par recherche texte.
2. Le second reprend la randonnée, la modifie, et l'original reste inchangé.
3. Un avis et un signalement sont possibles ; un modérateur traite le signalement.

---

## 8. Phase C1 : Consultation sur le terrain, hors ligne

Objectif : sur iPhone, sans réseau, consulter sa randonnée et voir où l'on se trouve. **Pas de guidage.**

### C.1 Mise hors ligne

- **C-01** Depuis une randonnée (personnelle ou copiée), action « Rendre disponible hors ligne ».
- **C-02** Sont stockés sur l'appareil : la trace, les étapes, les bivouacs et POI de la randonnée, leurs descriptions, le profil altimétrique, et **la carte de la zone**.
- **C-03** La zone de carte téléchargée est un **couloir autour de la trace** (largeur à définir, ex. 1 à 2 km) sur une plage de niveaux de zoom définie (`Q-13`).
- **C-04** Avant le téléchargement, l'utilisateur voit la taille estimée. Pendant le téléchargement, une progression ; à la fin, une confirmation explicite « prête hors ligne ».
- **C-05** Liste des randonnées hors ligne, avec espace occupé et possibilité de supprimer.
- **C-06** Si la randonnée a été modifiée depuis sa mise hors ligne, l'utilisateur en est averti et peut mettre à jour.
- **C-07** Photos des bivouacs : incluses ou non selon un choix de l'utilisateur (impact sur la taille).

> **Contrainte importante (vérifiée le 12/12/2026)** : la politique d'usage des tuiles du serveur `tile.openstreetmap.org` **interdit l'usage hors ligne et le pré-téléchargement** de tuiles (« Offline use is not permitted on tile.openstreetmap.org »). Le fond **OpenStreetMap** reste possible, mais la phase C1 suppose une source de tuiles OSM qui autorise le pré-téléchargement (fournisseur tiers ou tuiles auto-hébergées). Voir `Q-13`. C'est un point à trancher avant de démarrer C1.

### C.2 Consultation et position

- **C-10** À l'ouverture de la PWA, après autorisation, la **position GPS actuelle** s'affiche sur la carte, avec un indicateur de précision.
- **C-11** Un bouton recentre la carte sur la position.
- **C-12** La consultation hors ligne offre : carte, trace avec étapes colorées, bivouacs, POI, fiche des étapes et des bivouacs, profil altimétrique.
- **C-13** Si la position est proche de la trace, le profil altimétrique peut indiquer le point correspondant (`Q-14`, car cela frôle le guidage).
- **C-14** Exporter le GPX depuis le téléphone, y compris hors ligne, pour l'ouvrir dans une autre application.
- **C-15** Un indicateur montre l'état : en ligne / hors ligne / randonnée non disponible hors ligne.

### C.3 Explicitement exclu de C1

- Pas de suivi de position en arrière-plan, pas d'enregistrement de la trace parcourue.
- Pas d'alerte de sortie de trace, pas d'instructions de direction, pas d'estimation d'arrivée.
- Pas de modification de la trace hors ligne (`H-11`).

### Critères de fin de phase C1

1. En mode avion, sur iPhone, la PWA installée s'ouvre sur une randonnée mise hors ligne, affiche la carte de la zone, la trace, les bivouacs et la position GPS.
2. L'export GPX fonctionne en mode avion.
3. La taille estimée et la taille réelle d'une randonnée de 3 jours sont affichées et cohérentes.

---

## 9. Hypothèses, ambiguïtés et questions ouvertes

### 9.1 Hypothèses faites dans ce document (à confirmer ou corriger)

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-01 | Le public est d'abord francophone et européen (Alpes, Pyrénées…). | Influence langue, unités, couverture des données de sentiers. |
| H-02 | Un compte est obligatoire pour sauvegarder, même en phase A. Alternative : planification anonyme stockée dans le navigateur. | Impacte l'onboarding et la complexité de A. |
| H-03 | Une randonnée a un seul auteur ; pas d'édition collaborative à plusieurs. | La co-planification entre amis est un usage plausible. |
| H-04 | Le mode routé/libre se choisit segment par segment. | Simple pour l'utilisateur, mais à valider. |
| H-05 | Au-delà de 50 points de passage, l'app découpe les requêtes de routage de façon transparente. | Limite du service hébergé. |
| H-06 | Une fin d'étape est par défaut un bivouac, mais peut être autre chose (refuge, gîte, retour au véhicule). | Le besoin parle de bivouacs ; la réalité des randonneurs est souvent mixte. |
| H-07 | Les waypoints GPX importés deviennent des POI, et l'utilisateur peut les convertir en bivouacs. | GPX n'a pas de notion standard de « bivouac ». |
| H-08 | La modération est assurée manuellement par une ou deux personnes au début. | Dimensionne les outils de modération de B. |
| H-09 | Dépublier n'efface pas les copies faites par d'autres. | Équilibre entre contrôle de l'auteur et usage des copies. |
| H-10 | Une copie (reprise) est indépendante de l'original. | Pas de synchronisation, plus simple. |
| H-11 | Hors ligne, la consultation est en lecture seule. | Évite la gestion de conflits de synchronisation. |
| H-12 | Le terme « suivre » signifie consulter et exporter, jamais guider. | Confirmé par Gregory ; rappelé ici car le mot est ambigu. |

### 9.2 Questions ouvertes

| Id | Question | Options possibles |
|---|---|---|
| Q-01 | Visibilités d'une randonnée ? | (a) privée / publique ; (b) + non listée par lien ; (c) + partage à des personnes précises. |
| Q-02 | Format d'export multi-jours ? | (a) une trace avec un `trkseg` par étape ; (b) une `trk` par étape dans un fichier ; (c) un fichier par étape. Les apps tierces ne gèrent pas toutes (a) de la même façon. |
| Q-03 | Les visiteurs non connectés voient-ils les contenus publics ? | (a) oui, tout ; (b) oui, sans export GPX ; (c) non. Compromis : visibilité/référencement contre contrôle. |
| Q-04 | Un bivouac doit-il être sur la trace ? | (a) oui, toujours ; (b) non, avec un petit détour affiché ; (c) libre. |
| Q-05 | Que deviennent les contenus publiés quand un compte est supprimé ? | (a) supprimés ; (b) anonymisés et conservés ; (c) au choix de l'utilisateur. |
| Q-06 | Durée estimée et difficulté : quelle règle ? | (a) règle simple distance + dénivelé (type règle de Munter / DIN 33466) ; (b) vitesse personnalisable ; (c) difficulté déclarée par l'auteur. |
| Q-07 | Quels attributs pour un bivouac et quels types de POI ? | Liste fermée (filtrable) ou champs libres (plus souple, moins filtrable). |
| Q-08 | Quel service de recherche de lieux (géocodage) ? | Choix technique, mais il a les mêmes contraintes d'usage que les tuiles. |
| Q-09 | Un seul fond de carte (OSM standard) ou aussi un fond topographique (courbes de niveau) ? | Le fond OSM standard est peu lisible en montagne ; un fond topo basé sur OSM existe chez des fournisseurs tiers. |
| Q-10 | Photos : limite de taille et de nombre, droits d'usage, présence de personnes, géolocalisation EXIF à retirer ? | Impacte stockage, coût et RGPD. |
| Q-11 | Langues de l'interface ? | Français seul au départ ou français + anglais. |
| Q-12 | Modèle économique ? | Gratuit, freemium, dons. Les quotas des services hébergés (routage, tuiles) ont un coût au-delà de l'usage gratuit. |
| Q-13 | Source des tuiles pour le hors ligne (C1), largeur du couloir et niveaux de zoom ? | (a) fournisseur OSM tiers qui autorise le pré-téléchargement (payant au-delà d'un seuil) ; (b) tuiles auto-hébergées (coût d'infrastructure) ; (c) tuiles vectorielles stockées par zone. **Bloquant pour C1.** |
| Q-14 | Montrer la position sur le profil altimétrique en C1, ou est-ce déjà du guidage ? | La limite entre « consulter » et « naviguer » est à fixer. |
| Q-15 | Quotas OpenRouteService : le plan gratuit a des limites journalières et par minute (non vérifiées dans ce document). Que faire quand elles sont atteintes ? | (a) bascule en mode libre ; (b) message et attente ; (c) plan supérieur ou instance auto-hébergée plus tard. |
| Q-16 | Licence des contenus publiés par les utilisateurs (traces, descriptions, photos) ? | Les traces calculées sur données OSM sont dérivées de données ODbL ; la licence des textes et photos est à définir dans les CGU. |

### 9.3 Points qui m'ont semblé ambigus dans le besoin initial

- **« Zones de bivouac »** : le besoin parle de *zones*, la décision retenue parle de *points*. Ce document modélise des **points**. Une zone (polygone : « bivouac toléré dans ce vallon ») serait un ajout futur.
- **« Suivre »** : clarifié comme consulter et exporter. Mais la position GPS en C1 rapproche l'app d'un outil de navigation ; la frontière exacte est la question `Q-14`.
- **Desktop pour planifier, mobile pour consulter** : la spec permet tout de même une consultation sur desktop et une retouche légère sur iPad. À confirmer que l'édition sur iPhone n'est pas attendue.

## 10. Contraintes externes connues

| Source | Contrainte | Conséquence |
|---|---|---|
| Politique d'usage des tuiles OSM ([lien](https://operations.osmfoundation.org/policies/tiles/)) | Usage hors ligne et pré-téléchargement interdits sur `tile.openstreetmap.org` ; attribution visible obligatoire ; identification de l'application requise. | Phase C1 : autre source de tuiles OSM nécessaire (`Q-13`). Toutes phases : attribution visible. |
| OpenRouteService, API hébergée ([restrictions](https://giscience.github.io/openrouteservice/hosted-api-restrictions)) | Au plus 50 points de passage par requête de routage ; quotas d'usage selon le plan. | `A-22`, `H-05`, `Q-15`. |
| Licence ODbL des données OSM | Les données dérivées (traces routées) sont soumises à l'ODbL. | `Q-16`, attribution dans les exports et fiches. |
| PWA sur iOS | Le stockage hors ligne et l'accès à la position sont soumis aux règles du navigateur d'Apple (espace disponible, éviction possible si l'app n'est pas utilisée). | À vérifier lors de C1 ; justifie l'indicateur « prête hors ligne » (`C-04`) et `C-15`. |
