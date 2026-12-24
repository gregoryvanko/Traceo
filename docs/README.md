# Traceo : vue d'ensemble des spécifications fonctionnelles

> Statut : **v0.3** (12/12/2026), après vérification de cohérence.
> Les specs décrivent **ce que** fait l'application. Les choix techniques sont dans `CLAUDE.md` à la racine du repo.
> Chaque exigence garde un identifiant dont le préfixe indique sa phase : `A-xx` (planificateur), `B-xx` (communauté), `C-xx` (terrain hors ligne), `T-xx` (transverse). Les hypothèses sont notées `H-xx` et les questions ouvertes `Q-xx`.

## 1. Vision

Traceo est une web app qui permet de **planifier des randonnées d'un ou plusieurs jours** avec des **lieux de bivouac**, de **partager** traces et bivouacs au sein d'une **communauté**, puis de **consulter** sa randonnée sur le terrain, y compris sans réseau.

L'utilisateur peut construire sa propre randonnée ou garder en favori une randonnée publiée par la communauté, puis la « suivre », c'est-à-dire **la consulter et l'exporter** (GPX). La navigation en direct (guidage) relève d'une future application iOS distincte.

## 2. Phases

Le périmètre cible est **C**, construit progressivement :

| Phase | Nom | Contenu résumé |
|---|---|---|
| **A** | Planificateur | Carte, construction de trace, étapes, bivouacs personnels, GPX, gestion de ses randonnées. |
| **B** | Communauté | Publication, recherche, favoris, bivouacs communautaires, avis. |
| **C1** | Terrain hors ligne | Fond vectoriel, mise hors ligne d'une randonnée dans la PWA et affichage de la position GPS, **sans guidage**. |

Le plan de développement de la phase A est dans [plan-phase-a.md](plan-phase-a.md), celui de la phase B dans [plan-phase-b.md](plan-phase-b.md), celui de la phase C1 dans [plan-phase-c1.md](plan-phase-c1.md). Les recettes de fin de phase : [phase A](recette-phase-a.md), [phase B](recette-phase-b.md).

## 3. Specs par fonctionnalité

| Fichier | Fonctionnalité | Phases |
|---|---|---|
| [landing-page.md](landing-page.md) | Page d'accueil, connexion, inscription, accès visiteur | A, B |
| [cgu.md](cgu.md) | Contenu attendu des CGU (licences, bivouacs, compte supprimé) | A |
| [confidentialite.md](confidentialite.md) | Contenu attendu de la politique de confidentialité (RGPD) | A |
| [compte-utilisateur.md](compte-utilisateur.md) | Inscription, connexion, données personnelles, profil public | A, B |
| [administration.md](administration.md) | Gestion des utilisateurs, lecture des logs | A |
| [carte.md](carte.md) | Fond de carte, recherche de lieu, attribution | A (fond vectoriel : C1) |
| [construction-trace.md](construction-trace.md) | Points de passage, routage sur sentiers, points libres | A, B |
| [profil-et-statistiques.md](profil-et-statistiques.md) | Distance, dénivelé, profil altimétrique (durée et difficulté : plus tard) | A |
| [etapes.md](etapes.md) | Découpage en jours | A |
| [bivouacs.md](bivouacs.md) | Bivouacs personnels et communautaires, POI | A, B |
| [gpx.md](gpx.md) | Import et export GPX | A, B, C1 |
| [mes-randonnees.md](mes-randonnees.md) | Liste, sauvegarde, consultation de ses randonnées | A |
| [publication.md](publication.md) | Visibilité et publication d'une randonnée | B |
| [recherche.md](recherche.md) | Découverte, recherche, fiches publiques | B |
| [reprise-randonnee.md](reprise-randonnee.md) | Favoris (la reprise d'une randonnée est abandonnée) | B |
| [avis.md](avis.md) | Avis (signalements et modération : plus tard) | B |
| [hors-ligne.md](hors-ligne.md) | Fond vectoriel, mise hors ligne d'une randonnée | C1 |
| [position-gps.md](position-gps.md) | Position GPS et consultation sur le terrain | A, C1 |

## 4. Hors périmètre (toutes phases)

- Navigation en direct, guidage vocal, alertes de hors-trace, enregistrement de trace en temps réel : **future app iOS**.
- **Réglementation** du bivouac (parcs nationaux, réserves, arrêtés locaux) : **reportée**.
- Validation officielle des bivouacs : ce sont des points communautaires, sans garantie.
- Durée estimée de marche et difficulté : **plus tard**.
- Signalements et modération des contenus : **plus tard** (décision de Gregory, 12/12/2026). Seule exception : l'administrateur peut supprimer un avis (`B-35`, phase B).
- Copie d'une randonnée, la sienne ou celle d'un autre : **retirée** (trop de doublons, décision de Gregory, 22/12/2026) ; les favoris la remplacent (`B-41`).
- Réservation de refuges, météo, messagerie entre utilisateurs, monétisation : l'application est **gratuite pour le moment** (décision de Gregory, 12/12/2026).

## 5. Glossaire

| Terme | Définition |
|---|---|
| **Randonnée** | Objet principal : un itinéraire complet, sur un ou plusieurs jours, avec titre, description, trace, étapes et bivouacs. |
| **Trace** | Ligne continue du parcours (suite de coordonnées, avec altitude quand elle est connue). |
| **Point de passage** | Point placé par l'utilisateur pour façonner la trace. |
| **Segment** | Portion de trace entre deux points de passage, en mode *routé* (sur sentiers) ou *libre* (ligne droite). |
| **Étape** | Portion de randonnée correspondant à une journée. |
| **Bivouac** | Point où l'on peut passer la nuit, **communautaire** après un délai (24 h par défaut, `COM-01`), visible de son seul créateur avant. Jamais validé officiellement. |
| **POI** | Point d'intérêt facultatif (eau, point de vue, passage délicat…). |
| **Suivre une randonnée** | Mode où la carte ne montre que cette randonnée, les points autour et la position GPS, avec ou sans réseau (`C-20`). Pas de guidage. |
| **Mise hors ligne** | Action qui rend une randonnée consultable sans réseau sur l'appareil. |

## 6. Utilisateurs et contextes d'usage

| Profil | Description |
|---|---|
| **Visiteur** (non connecté) | Peut créer un compte, se connecter, et voir et rechercher tout le contenu public. Ne peut ni créer, ni copier, ni exporter. |
| **Randonneur** (connecté) | Planifie, publie, garde des favoris, met hors ligne. |
| **Administrateur** | Défini dans `.env`. Gère les utilisateurs, règle le routage, lit les logs. |

| Contexte | Appareil | Usage principal |
|---|---|---|
| Préparation | Desktop | Construire, éditer, découper en étapes, placer les bivouacs, importer/exporter. Usage principal pour planifier. |
| Préparation | iPad, iPhone | **Mêmes possibilités d'édition qu'au desktop**, au doigt (décision de Gregory, 12/12/2026). |
| Terrain | iPhone | Consulter hors ligne, voir sa position, exporter le GPX. |

## 7. Exigences transverses

- **T-01 PWA** : l'application est installable sur l'écran d'accueil (iPhone, iPad, desktop). Lot 13 : manifeste ; depuis le lot C1-1, un service worker garde l'application sur l'appareil, qui s'ouvre donc sans réseau, et une nouvelle version est proposée par un message « Recharger » ; pas de bouton « Installer » dans l'interface (menu du navigateur, « Sur l'écran d'accueil » dans Safari). Sur iPhone et iPad, l'application installée a en principe son propre stockage, séparé de Safari : il faut sans doute s'y connecter une fois. Sur iPhone et iPad, la **barre d'état** (heure, batterie) de l'application installée prend une couleur unie, assortie au fond de carte affiché (vert sombre pour le satellite, beige pour les autres), blanche sur les pages par-dessus la carte (choix de Gregory, 23/12/2026) ; iOS ne permet pas d'y montrer la carte sans la flouter.
- **T-02 Responsive** : mises en page téléphone (portrait prioritaire), tablette, desktop. Sur téléphone, la carte occupe l'écran et les panneaux s'ouvrent en tiroir.
- **T-14 Édition tactile** : toutes les fonctions d'édition (trace, étapes, bivouacs, POI) sont utilisables sur iPad et iPhone, au doigt. Aucune action ne dépend du survol ou du clic droit. Détails dans [construction-trace.md](construction-trace.md).
- **T-04 Langues** : interface en **français et en anglais**. Le **français est la langue par défaut** ; l'utilisateur peut passer en anglais. Les textes saisis par les utilisateurs (titres, descriptions, avis) ne sont pas traduits (décisions de Gregory, 12/12/2026). Le choix de langue est **mémorisé dans le navigateur** seulement, pas dans le compte (décision de Gregory, 13/12/2026). Le choix se fait par **un seul bouton** : icône globe + code de la langue active (« FR »), un toucher passe à l'autre langue (décision de Gregory, 14/12/2026) ; dans le menu hamburger, il a la forme d'un lien souligné, comme les liens juridiques voisins (demande de Gregory, 23/12/2026).
- **T-17 Aides** (demande de Gregory, 24/12/2026) : trois panneaux, « Découvrir la carte », « Créer une randonnée » et « Créer un bivouac ou un POI », en français et en anglais. Chacun **s'ouvre de lui-même une seule fois**, puis se relit par **« Aide »** du menu hamburger, qui en donne la liste. Choix de Claude, sans objection de Gregory (24/12/2026) :
  - « une seule fois » vaut **par compte**, sur tous ses appareils ; les comptes déjà existants les voient donc aussi une fois. Une aide ouverte depuis le menu compte comme vue ;
  - la carte : à l'arrivée dans l'application, sauf si une fiche (lien de partage) ou une randonnée suivie s'ouvre ; elle attend alors l'ouverture suivante ;
  - randonnée, bivouac ou POI : après le choix dans « Créer », **avant** le formulaire ou le placement, qui suit dès que l'aide est fermée. Un import GPX ou la conversion d'un point de la trace n'ouvrent rien. En suivant une randonnée depuis l'appareil sans session, rien ne s'ouvre non plus ;
  - un visiteur sans compte n'a que l'entrée « Aide » du menu ;
  - pas de « ? » en plus dans les fiches de création ; les bulles « ? » existantes restent.
- **T-05 Unités** : kilomètres, mètres, heures/minutes.
- **T-13 Charte visuelle** : interface **minimaliste et simple**, dans des tons **bleu, noir et blanc** (décision de Gregory, 12/12/2026). Le bleu sert aux actions, le noir au texte, le blanc au fond. Hors carte, seuls les **messages d'erreur** peuvent utiliser une couleur d'alerte (rouge) (validé par Gregory, 12/12/2026). Le rouge sert aussi au **bouton qui confirme une suppression** définitive (décision de Gregory, 14/12/2026). **Cette palette ne s'applique pas aux éléments sur la carte** (trace, étapes, bivouacs, POI, position) : ils ont leurs propres couleurs, choisies pour être lisibles et distinctes (décision de Gregory, 12/12/2026).

Les exigences T-03 (carte), T-06, T-07, T-10 à T-12, T-15, T-16 (compte), T-08 (GPX) et T-09 (routage) sont dans leur spec respective.

## 8. Critères de fin de phase

**Phase A**
1. Sur desktop, un utilisateur crée une randonnée de 3 jours mêlant segments routés et libres, avec 2 bivouacs, sans aide.
2. Il exporte le GPX et l'ouvre dans une application tierce ; trace, étapes et bivouacs sont présents.
3. Il réimporte ce GPX dans Traceo et retrouve une randonnée équivalente.
4. Il consulte la randonnée sur son iPhone (en ligne).

**Phase B**
1. Un utilisateur publie une randonnée et crée deux bivouacs ; une fois ceux-ci communautaires (24 h, `COM-01`), un second utilisateur les trouve par la carte et par recherche texte (critère réécrit le 18/12/2026 : on ne publie plus un bivouac).
2. Le second ajoute la randonnée à ses favoris et la retrouve dans « Mes enregistrements », sans pouvoir la modifier (critère réécrit, décision de Gregory, 22/12/2026).
3. Un utilisateur connecté laisse un avis ; un visiteur le voit mais ne peut pas en laisser.

**Phase C1**
1. En mode avion, sur iPhone, la PWA installée s'ouvre sur la liste des randonnées enregistrées ; en choisir une ouvre le mode « suivre » : carte de la zone, trace, bivouacs, POI et position GPS (critère réécrit, cas d'usage de Gregory, 23/12/2026).
2. L'export GPX fonctionne en mode avion.
3. La taille estimée et la taille réelle d'une randonnée de 3 jours sont affichées et cohérentes.
4. En ligne, l'utilisateur connecté peut choisir le fond vectoriel (sans courbes de niveau, décision de Gregory, 23/12/2026).
5. En ligne, sur iPhone, toutes les fonctions des phases A et B sont présentes, et une randonnée peut être suivie (`C-20`).

## 9. Hypothèses transverses

Les hypothèses et questions propres à une fonctionnalité sont dans sa spec.

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-01 | Le public est d'abord francophone et européen (Alpes, Pyrénées…). | Langue, unités, couverture des données de sentiers. |
| H-12 | « Suivre » signifie consulter sur la carte avec sa position, et exporter, jamais guider. | Confirmé par Gregory ; rappelé car le mot est ambigu. |

**Décidé** : l'édition d'une randonnée est possible sur desktop, iPad et iPhone (Gregory, 12/12/2026).

## 10. Contraintes externes connues

| Source | Contrainte | Specs concernées |
|---|---|---|
| Politique d'usage des tuiles OSM ([lien](https://operations.osmfoundation.org/policies/tiles/)) | Hors ligne et pré-téléchargement interdits sur `tile.openstreetmap.org` ; attribution visible obligatoire ; application identifiable. | carte, hors-ligne |
| OpenRouteService, API hébergée, géocodage uniquement ([restrictions](https://giscience.github.io/openrouteservice/hosted-api-restrictions)) | Quotas d'usage selon le plan. | carte |
| BRouter, auto-hébergé | Données de routage à télécharger par région et à mettre à jour ; disponibilité dépend du serveur de Gregory. | construction-trace |
| Licence ODbL des données OSM | Les traces routées sont dérivées de données ODbL. | gpx, publication |
| PWA sur iOS | Stockage hors ligne et position soumis aux règles du navigateur d'Apple (espace, éviction possible). | hors-ligne, position-gps |
