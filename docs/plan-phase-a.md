# Traceo : plan de développement de la phase A (planificateur)

> Version v1.0 du 13/12/2026 (choix de Gregory intégrés), établi à partir des specs fusionnées sur `main` (docs/*.md v0.3, CLAUDE.md, .env.example).
> C'est un **plan**, pas du code. Les choix de Gregory sont en section 2 et ont été reportés dans les specs ; le seul point encore ouvert est en section 3.

## 1. Périmètre de la phase A

**Inclus** (d'après les specs) :

| Domaine | Exigences |
|---|---|
| Landing page, CGU, confidentialité | LP-01 à LP-33 (sauf LP-22, phase B), CGU-01 à 06, PC-01 à 03 |
| Compte | T-10, T-11, T-06, T-15, T-16, T-12, T-07 (export des données + suppression) |
| Administration | ADM-01 à ADM-13 |
| Logs | Section « Journalisation » de CLAUDE.md |
| Carte | A-01 à A-07, T-03 (fonds OSM + OpenTopoMap + satellite Esri) |
| Construction de trace | A-10 à A-26, T-09, T-14 |
| Profil et stats | A-30, A-31, A-32, A-34 |
| Étapes | A-40 à A-45 |
| Bivouacs et POI | A-50 à A-55 (bivouacs privés, « Mes bivouacs ») |
| Photos | A-52 (bivouac et POI ; pas de photos de randonnée, A-74 retirée le 15/12/2026) |
| GPX | T-08, A-60 à A-66 |
| Mes randonnées | A-70 à A-73 |
| Transverse | T-01 (PWA installable), T-02, T-04 (FR/EN), T-05, T-13 |

**Exclu** : publication, recherche, reprise, avis, favoris, profil public, bivouacs communautaires (B) ; fond vectoriel, hors ligne, position sur le profil (C1) ; durée/difficulté, modération, réglementation (plus tard).

**Critères de fin de phase A** (README §8) : randonnée de 3 jours routé + libre avec 2 bivouacs sur desktop ; export GPX ouvert dans une app tierce ; réimport équivalent ; consultation sur iPhone en ligne.

## 2. Décisions de Gregory (13/12/2026)

| # | Sujet | Décision |
|---|---|---|
| 1 | Découpage | **Hybride** : socle transverse (config, logs, auth, i18n), puis tranches verticales. |
| 2 | Ordre | **Authentification d'abord**, puis carte et trace. |
| 3 | Tests | **`node:test`** pour le backend + **tests manuels** du front. |
| 4 | Serveur | **Express**. |
| 5 | Profil altimétrique | **Chart.js**. |
| 6 | Édition de trace | **Un plugin Leaflet** : **Leaflet.Editable** (choisi le 14/12/2026, voir section 3). |
| 7 | Métadonnées des photos | Traitement **côté serveur** (ex. `sharp` pour retirer les métadonnées, `exifr` pour lire la position GPS). |
| 8 | Environnement de dev | **docker-compose local** (MongoDB, BRouter avec une petite région, capture d'e-mails). |
| 9 | Source d'altitude | ~~API Open-Meteo Elevation~~ Remplacée le 15/12/2026 (décision de Gregory) : **BRouter seul**, points sans altitude interpolés (A-35), D+ avec seuil de 5 m (A-36). |
| 10 | Stockage des photos | **Dans MongoDB**. |
| 11 | Bouton « carte sans compte » (LP-20) | **Repoussé en phase B** (avec le bouton recherche LP-22). |
| 12 | Même randonnée sur deux appareils | **Le dernier enregistrement gagne.** |
| 13 | Annuler / rétablir | **Pendant la session d'édition** seulement. |
| 14 | Export des données personnelles | **Un ZIP** (données + GPX + photos). |
| 15 | Accès admin au contenu privé | **Depuis une liste globale** des randonnées et bivouacs. |
| 16 | Coupure d'étape | Une étape finit **soit par un bivouac**, créé sur la trace au point de coupure puis déplaçable, **soit par un simple point de fin, sans attribut** (refuge, gîte, retour au véhicule…). |
| 17 | Pseudo de l'admin | **Oui** : `ADMIN_LOGIN` est réservé, aucun utilisateur ne peut le prendre. |
| 18 | Applications tierces pour le test GPX | **Komoot** et **Wikiloc**. |

**Conséquences sur les specs** (reportées dans `docs/` et `CLAUDE.md` le 13/12/2026) : LP-20 passe en phase B ; fournisseur d'altitude ajouté aux services externes, aux CGU et à la politique de confidentialité ; photos stockées dans MongoDB ; règles 12 à 17 ajoutées aux specs concernées.

## 3. Point encore ouvert

- Aucun. Le plugin d'édition (décision 6) est **Leaflet.Editable**, choisi par Gregory le 14/12/2026 au début du lot 5 (plutôt que Leaflet-Geoman). Il ne fournit que les poignées des points de passage ; les segments routés/libres, l'insertion sur la trace et les menus sont du code Traceo.

## 4. Lots, dans l'ordre proposé (option C, auth d'abord)

Pour chaque lot : contenu, dépendances, ce qui est testable à la fin.

### Lot 0 : socle technique
- Structure du repo (serveur, front statique, tests), chargement et **validation de la configuration** au démarrage (`.env` ou environnement), connexion Mongoose, gestion centralisée des erreurs, endpoint de santé.
- Front : page vide servie telle quelle, feuille de style de la charte (T-13), mécanisme **i18n FR/EN** (fichiers de textes, langue par défaut FR, choix mémorisé).
- Environnement de dev : **docker-compose local** (MongoDB, BRouter avec une petite région, capture d'e-mails type Mailpit). Serveur **Express**, tests **`node:test`**.
- *Dépend de* : rien.
- *Testable* : le serveur démarre, refuse de démarrer si une variable obligatoire manque, `/api/health` répond ; la page change de langue.

### Lot 1 : journalisation
- Middleware qui enregistre chaque appel (URL, méthode, statut, durée, utilisateur, date) **dans MongoDB uniquement**, avec masquage des mots de passe, jetons et secrets.
- Fonction utilitaire pour les **activités** (connexion, création…) et capture des **erreurs serveur**.
- Index TTL de MongoDB réglé par `LOG_RETENTION_DAYS` ; lien log ↔ utilisateur pour pouvoir supprimer ses logs (ADM-11).
- *Dépend de* : lot 0.
- *Testable* : un appel produit un log ; le corps des requêtes n'est jamais enregistré (seulement méthode, URL, statut, durée, utilisateur, date : décision de Gregory, 13/12/2026) ; l'index TTL existe avec la bonne durée.

### Lot 2 : comptes et authentification
- API : inscription (pseudo 3-30, mot de passe ≥ 8, e-mail, acceptation CGU avec version et date), **vérification de l'e-mail** (SMTP), connexion avec **blocage 15 min après 5 échecs**, **jeton opaque haché** à expiration glissante (`TOKEN_TTL_DAYS`), déconnexion, **mot de passe oublié** (lien 1 h, usage unique, haché).
- Administrateur créé/mis à jour au démarrage depuis `ADMIN_LOGIN` / `ADMIN_PASSWORD`.
- Middleware d'accès : tout est refusé sauf la liste blanche des API publiques ; contrôle « admin » côté serveur.
- Front : landing page (structure et formulaires ; textes et visuels définitifs au lot 13), redirection directe vers « Mes randonnées » si déjà connecté (LP-15), message d'erreur neutre (LP-13).
- *Dépend de* : lots 0, 1.
- *Testable* : parcours inscription → e-mail → connexion → déconnexion ; 6e tentative bloquée ; jeton expiré refusé ; jeton prolongé à chaque appel ; route admin refusée à un utilisateur ; aucun mot de passe ni jeton dans les logs.
- Le pseudo `ADMIN_LOGIN` est réservé : l'inscription le refuse (décision 17).

### Lot 3 : coquille de l'application et carte
- Mise en page responsive (carte plein écran, tiroirs sur téléphone, T-02), navigation entre écrans sans framework.
- Leaflet : fonds OSM standard / OpenTopoMap / satellite Esri (ajouté le 14/12/2026), mémorisation du dernier fond (H-25), attributions (T-03), plein écran, centrer sur ma position (A-03).
- **Géocodage** via le backend (proxy ORS, clé côté serveur, journalisé), recherche à la validation, message si service indisponible ou quota atteint (A-05), réservé aux connectés.
- Pas d'accès visiteur à la carte en phase A (LP-20 repoussé en B, décision 11) : sans jeton, l'application renvoie vers la landing page.
- *Dépend de* : lot 2 (pour l'accès connecté au géocodage).
- *Testable* : changer de fond, chercher « Chamonix », couper l'accès ORS → message propre ; appel au géocodage sans jeton → refusé par l'API.

### Lot 4 : modèle « randonnée » et « Mes randonnées »
- **Modèle de données** : randonnée (titre, description, auteur, visibilité préparée pour B), points de passage, segments (mode routé/libre, géométrie, état « calculé / non trouvé / en attente de recalcul »), étapes, bivouacs, POI. Bivouacs dans une **collection séparée** (utile en B, où un bivouac se publie indépendamment, B-04), la randonnée y faisant référence (décision de Gregory, 14/12/2026).
- API CRUD + liste (A-70), ouvrir, renommer, dupliquer, supprimer avec confirmation (A-71) ; contrôle « seul l'auteur ou l'admin ».
- Front : écran « Mes randonnées », création (A-10). Pas d'écran « randonnée ouverte » au lot 4 : l'ouverture arrive au lot 5 avec la carte d'édition (décision de Gregory, 14/12/2026).
- *Dépend de* : lots 2, 3.
- *Testable* : un utilisateur ne voit jamais la randonnée d'un autre (test API) ; l'admin la voit ; dupliquer crée une nouvelle randonnée qui **partage** les bivouacs de l'original ; supprimer une randonnée garde ses bivouacs (décisions de Gregory, 14/12/2026).

### Lot 5 : construction de la trace (le plus gros et le plus risqué)
- 5a. **Routage** : proxy BRouter côté backend (profil `hiking-mountain`, paramètres lus en base avec les valeurs par défaut d'ADM-13), gestion « aucun chemin » (A-21) et « BRouter ne répond pas » → ligne droite signalée (T-09), recalcul ultérieur.
- 5b. **Édition desktop** avec un **plugin Leaflet** (section 3) : mode « édition » (A-26), ajouter / déplacer / insérer / supprimer un point (A-11, A-15 à A-17), mode par segment (A-13, A-14), inverser (A-19), boucler (A-20), annuler/rétablir pendant la session (A-18, décision 13), **sauvegarde automatique** (A-72), le dernier enregistrement gagne (décision 12).
- 5c. **Édition tactile** : équivalents au doigt (A-23), poignées agrandies, loupe/réticule (A-24), sans survol ni clic droit (T-14).
- *Dépend de* : lot 4 ; serveur BRouter disponible.
- *Testable* : tests API du proxy (BRouter simulé : réponse normale, aucun chemin, panne) ; à la main : tracer une randonnée routé + libre, couper BRouter en cours de route ; sur iPad/iPhone réels pour 5c.

### Lot 6 : profil altimétrique et statistiques
- Distance, D+/D-, altitudes min/max, totales (A-30, A-31, A-34) ; profil interactif lié à la carte, au survol et au doigt (A-32, A-25).
- Profil avec **Chart.js**. Altitudes : celles de BRouter seulement ; les points sans altitude sont interpolés (A-35, décision de Gregory, 15/12/2026, qui remplace Open-Meteo). D+ / D- avec un seuil de 5 m (A-36). La position de l'utilisateur sur le profil (C-13) reste en phase C1 (décision de Gregory, 15/12/2026).
- *Dépend de* : lot 5.
- *Testable* : calculs unitaires sur des traces connues (distance et D+ comparés à une référence) ; synchronisation profil ↔ carte à la main.

### Lot 7 : étapes et bivouacs de base (lot élargi, décision de Gregory, 15/12/2026)
- Coupures, nom et note, liste avec statistiques par étape, mise en évidence carte + profil (A-40 à A-46). Une coupure est un **point de passage** qui porte un arrêt : bivouac, fin d'étape sans bivouac, ou point simple (menu de tout point). En export GPX, le point de fin n'est pas un bivouac (à refléter au lot 10).
- Bivouacs de base : création à la conversion d'un point, position qui suit le point, nom ; couche « mes bivouacs » de la zone visible en édition, toucher un bivouac l'ajoute à la fin de la trace (A-56) ; déplacer un bivouac (propriétaire ou admin) le déplace pour toutes ses randonnées ; bivouac retiré supprimé dès qu'aucune autre randonnée ne l'utilise, même nommé.
- *Dépend de* : lots 5, 6.
- *Testable* : déplacer une coupure met à jour les stats des deux étapes ; randonnée d'un jour = une étape sans bivouac.

### Lot 8 : bivouacs et POI
- Bivouac isolé (A-57), attributs fermés + remarques, altitude automatique par **BRouter** (A-51), POI eau / point de vue / danger **indépendants des randonnées et privés** (A-54). Couleurs propres sur la carte (T-13). Bivouacs et POI **toujours** affichés sur la zone visible, entrée du menu hamburger pour les cacher (A-56). Écran **« Mes bivouacs »** : liste dans le panneau, bivouacs et POI filtrables par type, fiche pour voir, modifier, déplacer et supprimer, y compris ceux qu'aucune randonnée n'utilise plus (A-55) ; création par « + », type, toucher la carte (décisions de Gregory, 14/12 et 15/12/2026). Règle des 100 m **retirée** (A-50, décision de Gregory, 15/12/2026).
- *Dépend de* : lot 5 (et 7 pour le lien coupure ↔ bivouac).
- *Testable* : altitude demandée à BRouter (simulé) et bivouac enregistré quand BRouter est coupé ; bivouac supprimé → fin d'étape dans ses randonnées ; bivouac déplacé → suivi par toutes ses randonnées.

### Lot 9 : photos
- Envoi pour **bivouac et POI** seulement, pas pour une randonnée (décision de Gregory, 15/12/2026) : JPEG/PNG, 10 Mo (5 Mo avant le 17/12/2026), `MAX_PHOTOS`, retrait de **toutes** les métadonnées, GPS compris (décision de Gregory, 16/12/2026), stockage **dans MongoDB** (collection `photos` à part, champ binaire, décision de Gregory, 16/12/2026), ré-encodage `sharp` en JPEG 2048 px + vignette 400 px, original non gardé, traitement côté serveur (décision 7), suppression avec leur contenu.
- *Dépend de* : lots 4, 8.
- *Testable* : jeu de photos de test (avec GPS et autres métadonnées : tout retiré ; HEIC refusé ; 6 Mo refusé) → résultats attendus vérifiés par test automatique.

### Lot 10 : GPX
- Export : 3 formats multi-jours (défaut une `trk` par jour), ZIP un fichier par jour, une étape seule, bivouacs en `wpt` (pas de POI, décision de Gregory, 16/12/2026), mention ODbL (A-64, A-66).
- Import : `trk` → trace en segments libres sans recalcul, `rte` → points de passage routés, `wpt` « bivouac » → bivouacs des étapes (les autres ignorés, décision de Gregory, 16/12/2026), choix fusion/une seule trace, fichier invalide signalé (A-60 à A-63).
- *Dépend de* : lots 5, 7, 8.
- *Testable* : aller-retour export → import automatisé (critère 3) ; validation contre le schéma GPX 1.1 ; ouverture dans **Komoot** et **Wikiloc** (critère 2, décision 18).

### Lot 11 : administration
- Liste des utilisateurs (ADM-03), suppression avec confirmation et cascade (ADM-04, ADM-11 : logs supprimés, suppression journalisée sans pseudo), lecture des logs avec filtres type / utilisateur / période (ADM-05, ADM-06), écran des paramètres BRouter (ADM-13), accès au contenu privé depuis une **liste globale** des randonnées et bivouacs (ADM-09, décision 15).
- *Dépend de* : lots 1, 2, 4 (et 5a pour ADM-13).
- *Testable* : un non-admin reçoit un refus sur chaque route admin ; changer `SAC_scale_limit` modifie le calcul suivant sans redémarrage.

### Lot 12 : données personnelles
- Export de ses données (T-07) en **ZIP** : données JSON + GPX + photos (décision 14), suppression de son compte avec les mêmes règles que l'admin (en A, tout est privé, donc tout est supprimé ; le modèle doit déjà prévoir le cas « publié conservé » de B).
- *Dépend de* : lots 9, 11 (même logique de cascade).
- *Testable* : après suppression, plus aucune donnée ni log de l'utilisateur en base.

### Lot 13 : PWA, mobile, contenus
- Manifeste et service worker minimal pour l'**installation** (T-01), sans contenu hors ligne (C1). Vérification sur iPhone et iPad réels (A-73, critère 4).
- Pages CGU et confidentialité FR/EN, textes et visuels de la landing (textes juridiques à rédiger par Gregory ; mentionner le fournisseur d'altitude).
- *Dépend de* : tous les écrans.
- *Testable* : installation sur l'écran d'accueil d'un iPhone ; réouverture → « Mes randonnées » directement.

### Lot 14 : recette de fin de phase A
- Dérouler les 4 critères du README §8, corriger, puis figer.
- Déroulé et résultats : [recette-phase-a.md](recette-phase-a.md) (vérification automatisée du 17/12/2026 et liste des tests sur appareils).

## 5. Dépendances (résumé)

```
0 ─ 1 ─ 2 ─ 3 ─ 4 ─ 5 ─┬─ 6 ─ 7 ─┬─ 10 ─┐
                       │         │       │
                       └─ 8 ─────┴─ 9 ───┤
             1,2,4,5a ── 11 ── 12 ────────┼─ 13 ─ 14
```

Parallélisables : lot 11 (admin) dès que 2 et 4 existent ; lot 13 (contenus) à tout moment, côté rédaction.

## 6. Hypothèses faites pour ce plan

- H-P1 : un seul développeur (ou Claude) à la fois ; pas d'estimation de durée, faute de connaître le rythme.
- H-P2 : le serveur BRouter et MongoDB de Gregory sont joignables pendant le développement, ou remplaçables par des containers locaux.
- H-P3 : le déploiement Docker de production n'est pas dans la phase A (« plus tard ») ; seul un environnement de dev est prévu.
- H-P4 : chaque lot donne une ou plusieurs PR, fusionnées par Gregory.
- H-P5 : le modèle de données est conçu en A en prévoyant la visibilité et la publication de B, pour éviter une migration.

## 7. Biais de ce plan

- **Biais vers le risque technique** : j'ai mis la construction de trace au centre parce que c'est ce qui me semble le plus difficile.
- **Biais de développeur** : le découpage suit la structure du code plus que l'expérience utilisateur ; une démo « randonnée complète » n'arrive qu'au lot 7-8.
- **Biais d'exhaustivité** : toutes les exigences A sont incluses ; certaines (export des données, admin complète, loupe tactile) pourraient être repoussées en fin de phase si Gregory veut un premier usage personnel plus tôt.
