# Traceo

Web app PWA pour planifier des randonnées multi-jours avec bivouacs. Les specs fonctionnelles sont dans `docs/` : une par fonctionnalité, index dans `docs/README.md`.

## Spécifications techniques

> Préférences exprimées par Gregory le 12/12/2026, complétées le 13/12/2026. Plan de développement de la phase A : `docs/plan-phase-a.md`.

| Domaine | Règle |
|---|---|
| **Serveur** | Node.js avec **Express** (décision de Gregory, 13/12/2026). |
| **Front (navigateur)** | **Vanilla JavaScript, sans framework** (pas de React, Vue, Angular, Svelte…). La règle « pas de framework » ne vaut **que pour le front**. |
| **Carte (front)** | **Leaflet** ; les **plugins Leaflet** sont autorisés (décisions de Gregory, 12/12/2026). |
| **Profil altimétrique (front)** | **Chart.js** (décision de Gregory, 13/12/2026). |
| **Édition de trace (front)** | Plugin **Leaflet.Editable** (décision de Gregory, 13/12/2026 pour un plugin, 14/12/2026 pour celui-ci, plutôt que Leaflet-Geoman). |
| **Langage** | **JavaScript uniquement**, front et serveur (pas de TypeScript, nulle part). |
| **Outillage front** | **Aucune étape de build** côté front : le JS est servi tel quel au navigateur. |
| **Base de données** | **MongoDB**, auto-hébergée sur le serveur de Gregory. Accès via **Mongoose**. Les **photos** sont aussi stockées dans MongoDB (décision de Gregory, 13/12/2026). |
| **Photos** | Validation et retrait des métadonnées faits **côté serveur** (ex. `sharp`, `exifr`) (décision de Gregory, 13/12/2026). |
| **Tests** | **`node:test`** (intégré à Node) pour le backend ; front testé manuellement (décision de Gregory, 13/12/2026). |
| **Développement** | Un **`docker-compose` local** fournit MongoDB, BRouter (petite région) et une capture d'e-mails (décision de Gregory, 13/12/2026). |
| **Configuration** | Le chemin (URI) de la base est paramétré dans un fichier **`.env`**, jamais en dur dans le code. |
| **Déploiement** | Le projet sera placé dans un **container Docker** : toute la configuration doit passer par l'environnement. |

### Conventions de configuration (validées par Gregory)

- Nom de la variable : `MONGODB_URI` dans `.env`.
- Le fichier `.env` n'est pas versionné ; un `.env.example` sans secret documente les variables attendues.
- `PORT` : port d'écoute du serveur Node. `APP_URL` : adresse publique de l'application, utilisée pour construire les liens des e-mails.
- `TOKEN_TTL_DAYS` : durée de vie d'un jeton de connexion, en jours depuis sa dernière utilisation (défaut 30, décision de Gregory, 12/12/2026).
- `MAX_PHOTOS` : nombre maximal de photos, même limite pour un bivouac et un POI ; une randonnée n'a pas de photos (défaut 3, validé ; décision de Gregory, 15/12/2026).
- Envoi des e-mails (vérification, réinitialisation du mot de passe) : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` (validé). Le lien de réinitialisation est un jeton à usage unique, stocké haché, valable 1 heure.
- Variables **obligatoires** (le serveur refuse de démarrer sans elles) : `APP_URL`, `MONGODB_URI`, `ADMIN_LOGIN`, `ADMIN_PASSWORD`, depuis le lot 2 `SMTP_HOST` et `MAIL_FROM`, depuis le lot 3 `ORS_API_KEY`, depuis le lot 5 `BROUTER_URL` (`SMTP_USER` et `SMTP_PASSWORD` restent facultatives : un relais local n'en demande pas). Les autres deviennent obligatoires dans le lot qui s'en sert (décision de Gregory, 13/12/2026). `ADMIN_LOGIN` suit les règles d'un pseudo (3 à 30 lettres, chiffres, `_` ou `-`).
- `TRUST_PROXY` : réglage « trust proxy » d'Express, pour journaliser l'adresse IP réelle du client derrière un proxy inverse. Défaut `loopback, linklocal, uniquelocal` (proxys sur la machine ou un réseau privé, dont Docker) (demande et valeur par défaut validées par Gregory, 13/12/2026).
- La liste complète des variables est dans **`.env.example`** à la racine ; le garder à jour à chaque nouvelle variable.
- Dans Docker, les mêmes variables peuvent être fournies par le fichier `.env` ou directement par l'environnement du container.

## Structure du code

- `server/` : backend Express. `index.js` (démarrage), `config.js` (lecture et validation de **toutes** les variables d'environnement : toute nouvelle variable y est déclarée **et** dans `.env.example`), `app.js` (assemblage, sans connexion, pour les tests), `db.js` (Mongoose), `models/` (schémas Mongoose), `logging/` (journal et masquage des secrets), `routes/`, `middleware/`.
- `public/` : front servi tel quel. `css/traceo.css` (charte T-13, couleurs en variables CSS), `js/i18n.js` + `i18n/fr.json`, `i18n/en.json` (toute clé ajoutée l'est dans les deux fichiers, vérifié par les tests). Icône de l'application (C10, choisie par Gregory le 15/12/2026) : source `favicon.svg`, rendue en `favicon.ico` (16, 32, 48) et `apple-touch-icon.png` (180) à la racine, autres tailles dans `icons/` (favicon 16/32/48, apple-touch-icon 120/152/167, 192 et 512 pour un futur manifeste PWA) ; toute retouche du SVG demande de régénérer les PNG.
- Bibliothèques du front (Leaflet, ses plugins, Chart.js) : **paquets npm** (`dependencies`), servis par Express depuis `node_modules` sous **`/vendor/<nom>/`** (liste `VENDOR` dans `server/app.js`), chargés par une balise `<script>` classique ; ni copie dans le dépôt, ni CDN (décision de Gregory, 14/12/2026). Leaflet **1.9.x** plutôt que la 2.0, encore en bêta et pas encore prise en charge par tous les plugins (décision de Gregory, 14/12/2026).
- Front de l'application (lot 3) : `js/main.js` (vues, session), `js/map.js` (carte Leaflet, fonds, position, plein écran), `js/place-search.js` (recherche de lieux). Mise en page : **carte toujours plein écran**, « Mes randonnées » en **panneau flottant par-dessus**, en verre dépoli (transparent et flouté), la carte gardant toute la largeur (à gauche sur ordinateur et iPad, tiroir en bas sur téléphone, refermable ; ce que la carte centre tombe dans sa partie visible, option `covered` de `createMap`) (décision de Gregory, 14/12/2026) ; une fois connecté, l'en-tête ne garde que l'**icône de l'application** à gauche (à la place du nom « Traceo », demande de Gregory, 15/12/2026) et une **icône hamburger à droite**, sur toutes les tailles d'écran, dont le menu regroupe pseudo, « Mes randonnées », choix de langue et déconnexion ; sur la landing page (non connecté), le choix FR/EN reste visible dans l'en-tête (décisions de Gregory, 14/12/2026).
- Randonnées (lot 4) : modèles `server/models/hike.js` et `bivouac.js` (bivouacs en **collection séparée**, la randonnée les référence ; partagés par une copie, gardés quand la randonnée est supprimée, décisions de Gregory, 14/12/2026), API `server/routes/hikes.js` (`/api/hikes`, tri `?sort=updated|title|distance`, l'auteur et l'admin font tout sur toute randonnée, une copie faite par l'admin lui appartient ; inaccessible = `404 HIKE_NOT_FOUND`), front `public/js/hikes.js` (panneau « Mes randonnées » : liste, création, ouvrir (lot 5), renommer, dupliquer, supprimer).
- Trace (lot 5) : le client construit la trace et l'enregistre d'un bloc. `POST /api/route` (`server/routes/route.js`, service `server/services/routing.js`) calcule UN segment routé avec BRouter (profil `hiking-mountain`, paramètres `profile:<nom>=<valeur>` lus à chaque appel dans la collection `routingsettings`, `server/models/routing-settings.js`, valeurs par défaut d'ADM-13 tant que l'admin n'a rien changé) ; erreurs `422 ROUTE_NOT_FOUND` (A-21, pas une erreur serveur) et `503 ROUTING_UNAVAILABLE` (T-09, journalisée). `PUT /api/hikes/:id/track` enregistre `{ waypoints, segments }` (validation `server/models/track.js`, corps jusqu'à 5 Mo, 500 points de passage et 100 000 points de trace au plus (décision de Gregory, 14/12/2026), lu après le contrôle d'accès ; distance recalculée ; le dernier enregistrement gagne). Front : `public/js/track-model.js` (modèle d'édition pur, sans DOM, testé par `node:test`) et `public/js/track-editor.js` (randonnée ouverte, barre d'outils, Leaflet.Editable pour les poignées, menus, calcul, sauvegarde automatique).
- Profil (lot 6) : `public/js/track-stats.js` (profil, altitudes interpolées, D+ / D- au seuil de 5 m, min / max ; pur, utilisé aussi par le serveur pour `stats` de la randonnée, testé par `node:test`) et `public/js/profile.js` (Chart.js, chiffres et profil dans la barre de la randonnée ouverte, bouton pour les montrer ou cacher, liaison profil ↔ carte). `PUT /api/hikes/:id/track` recalcule `distance`, `ascent`, `descent`, `minElevation`, `maxElevation`.
- Étapes et bivouacs (lot 7) : une coupure d'étape est un **point de passage** qui porte un arrêt (`stop` : `bivouac` ou `end`, avec `bivouac`, `stageName`, `stageNote` ; nom et note de la dernière étape dans `finalStage` si le dernier point est simple) ; `public/js/stages.js` (étapes et statistiques par étape, pur, partagé navigateur / serveur, testé). `PUT /api/hikes/:id/track` crée les bivouacs désignés par une clé temporaire (réponse `created`), fait suivre leur position à leur point (propriétaire ou admin), tient `hike.bivouacs` à jour et supprime un bivouac retiré dès qu'aucune autre randonnée ne l'utilise (même nommé). API `server/routes/bivouacs.js` : `GET /api/bivouacs?bbox=` (mes bivouacs de la zone visible, admin compris), `PATCH /api/bivouacs/:id` (nom). Front : `public/js/stages-panel.js` (liste des étapes dans le panneau), couche « mes bivouacs » et menu des points dans `track-editor.js`.
- Bivouacs et POI (lot 8) : POI dans leur **propre collection** (`server/models/poi.js`, types `water`, `viewpoint`, `danger`), **indépendants des randonnées** et **privés** comme les bivouacs (décisions de Gregory, 15/12/2026). API `server/routes/bivouacs.js` et `server/routes/pois.js` (champs communs : `place-fields.js`) : `GET ?bbox=` (zone visible), `GET` (liste complète, bivouacs avec les randonnées qui les utilisent), `GET /:id`, `POST` (bivouac isolé `origin: 'list'`, ou POI), `PATCH` (attributs, remarques, position), `DELETE` (bivouac : son point devient une fin d'étape sans bivouac dans chaque randonnée, réponse `detached`). Répercussions sur les randonnées : `server/services/bivouac-hikes.js` (un bivouac déplacé l'est pour toutes ses randonnées, segments voisins remis « à calculer »). Un bivouac isolé (`origin: 'list'`) n'est jamais supprimé automatiquement quand une randonnée le retire. Front : `public/js/places.js` (couche toujours affichée, montrée ou cachée par une entrée du menu hamburger, liste « Mes bivouacs » filtrable dans le panneau, fiche, création par « + » puis toucher la carte) ; `track-editor.js` lui confie la couche et prend le toucher d'un bivouac en édition.
- `server/services/` : appels aux services externes (`geocoding.js` : ORS ; `routing.js` : BRouter, routage et altitude ; `elevation.js` : altitude d'un bivouac ou d'un POI). `fetch` injectable pour les tests.
- `test/` : tests `node:test` (`npm test`) ; les tests qui demandent MongoDB sont ignorés sans `TEST_MONGODB_URI`.
- `docker-compose.yml` : services de dev locaux (MongoDB, BRouter, Mailpit), pas la production.
- `docker-compose.prod.yml` + `.env.prod.example` : lancement de l'image Docker Hub sur le serveur (application seule, reliée à la MongoDB existante de Gregory, qui tourne dans un autre container : réseau Docker externe `MONGODB_NETWORK` ; BRouter **lancé par ce compose** (service `brouter`, image `master` figée par empreinte car la v1.7.8 ne lit pas les tuiles au format 11), sur un réseau privé `internal`, `BROUTER_URL` fixé à `http://brouter:17777`, tuiles dans `BROUTER_SEGMENTS_DIR` (décision de Gregory, 14/12/2026, qui remplace le réseau externe `BROUTER_NETWORK`) ; proxy HTTPS **Traefik** aussi en container, réseau externe `PROXY_NETWORK` et labels (`TRAEFIK_HOST`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_CERTRESOLVER`), aucun port publié ; ces variables, comme `BROUTER_SEGMENTS_DIR`, `BROUTER_MAXTHREADS` et `BROUTER_JAVA_OPTS`, sont lues par docker compose seulement, pas par le serveur, donc absentes de `config.js`), distinct du compose de dev.
- `Dockerfile` + deux workflows identiques, chacun avec sa variable GitHub pour le nom de l'image : `.github/workflows/docker-publish.yml` publie sur Docker Hub à chaque push sur **`dev`** (variable `DOCKERHUB_IMAGE`), `.github/workflows/docker-publish-main.yml` à chaque push sur **`main`** (variable `DOCKERHUB_IMAGE_MAIN`) (demandes de Gregory, 13/12/2026 puis 14/12/2026). L'image ne contient ni `.env` ni secret (`.dockerignore`).
- Journal : collection `logs` (types `request`, `activity`, `error`), écrite via `logger.request/activity/error` (`server/logging/logger.js`) ; une activité `server.start` est enregistrée à chaque démarrage (validé par Gregory, 13/12/2026). Le middleware d'authentification doit renseigner **`req.user.id`** pour que les logs soient rattachés à l'utilisateur. Le corps des requêtes n'est pas journalisé. Les paramètres de query string et les détails d'activité nommés `password`, `token`, `secret`, `authorization`, `apiKey`… sont masqués automatiquement, ainsi que les valeurs secrètes du `.env` ; les jetons sont autorisés dans l'URL (liens de vérification d'e-mail et de réinitialisation, décision de Gregory, 13/12/2026) : le segment qui suit ces **chemins masqués** est remplacé par `***` dans les logs : `/api/auth/verify-email/<jeton>` et `/api/auth/reset-password/<jeton>` (liste `TOKEN_PATHS` dans `server/logging/mask.js`, à tenir à jour avec ce paragraphe).
- Erreurs d'API : toujours `{ "error": { "code", "message" } }`, avec un `code` stable pour les clients (web, future app iOS).

## API

- Le front communique avec le backend **uniquement via des API** (HTTP, échanges JSON). Le but est de réutiliser ces mêmes API pour une **future application iOS native**.
- Conséquence : aucune logique métier ne doit dépendre du rendu des pages côté serveur ; tout ce que fait le front doit être faisable par un autre client via l'API.

## Sécurité et authentification

- Authentification par **identifiant (login) et mot de passe**. Inscription ouverte à tous.
- **Mécanisme : jeton opaque stocké en base** (MongoDB), transmis dans l'en-tête `Authorization` par tous les clients (web et future app iOS). Les jetons sont **stockés hachés** en base. Déconnexion et suppression de compte révoquent le jeton en le supprimant de la base. Un jeton **expire après 30 jours sans utilisation** (expiration glissante : chaque appel authentifié repousse l'échéance), durée configurable par `TOKEN_TTL_DAYS` dans `.env` (décisions de Gregory, 12/12/2026).
- **Toutes les API exigent un utilisateur authentifié, sauf ces API publiques** (décision de Gregory, 12/12/2026) :
  1. l'authentification (connexion) ;
  2. l'inscription, la **vérification de l'e-mail** et la **réinitialisation du mot de passe** (demande et validation du lien) (décision de Gregory, 12/12/2026) ;
  3. la **lecture et la recherche sur tout le contenu public** : randonnées, bivouacs, avis, profils publics. Un visiteur sans compte peut tout voir et tout rechercher, mais ne peut **ni créer, ni copier, ni exporter**. Le contenu privé et l'administration restent hors de sa portée. Il ne peut pas non plus utiliser la **recherche de lieux** (géocodage) ni le **fond vectoriel** (décision de Gregory, 12/12/2026).
  4. l'**état de santé** du serveur (`GET /api/health`), qui sert de sonde au container Docker : il ne renvoie que l'état du serveur et de la base, sans aucun détail interne (décision de Gregory, 13/12/2026).
- Tout autre appel non authentifié est refusé.
- Les routes d'administration sont réservées à l'administrateur, contrôlé côté serveur (pas seulement masqué dans l'interface).
- L'identifiant et le mot de passe de l'**administrateur** sont dans le fichier `.env` et pris en compte au démarrage de l'application.

- Variables `.env` de l'administrateur : **`ADMIN_LOGIN`** et **`ADMIN_PASSWORD`** (validé).
- Mots de passe utilisateurs stockés **hachés** (jamais en clair, jamais renvoyés par l'API) (validé par Gregory, 12/12/2026).

### Mise en œuvre (lot 2)

- Mots de passe : **scrypt** intégré à Node (`server/auth/passwords.js`, validé par Gregory, 13/12/2026). Jetons (connexion, liens d'e-mail) : 32 octets aléatoires, stockés en **SHA-256** (`server/auth/tokens.js`) ; collections `users`, `authtokens`, `emailtokens` (index TTL sur `expiresAt`).
- `server/middleware/auth.js` : `authenticate` (lit `Authorization: Bearer`, repousse l'échéance, renseigne `req.user` = `{ id, login, role }`), `accessControl` (refuse tout sans jeton sauf la liste **`PUBLIC_ROUTES`**, à compléter pour toute nouvelle API publique), `requireAdmin` (routes d'administration).
- API : `POST /api/auth/signup`, `login`, `logout`, `GET /api/auth/me`, `POST /api/auth/resend-verification`, `verify-email/<jeton>`, `forgot-password`, `reset-password/<jeton>`. Les liens des e-mails pointent vers le front (`APP_URL/#verify-email=<jeton>`, `#reset-password=<jeton>` : le fragment n'est jamais envoyé au serveur), qui appelle ensuite l'API en `POST`.
- L'administrateur est un document `users` de rôle `admin`, synchronisé au démarrage (`server/auth/admin.js`) : créé, renommé si `ADMIN_LOGIN` change, mot de passe remplacé (et ses connexions révoquées) si `ADMIN_PASSWORD` change. Si `ADMIN_LOGIN` est déjà le pseudo d'un utilisateur, le serveur refuse de démarrer.
- Front : le jeton est gardé dans le `localStorage` du navigateur (validé par Gregory, 13/12/2026).

## Services externes

- **Routage** : **BRouter**, en remplacement d'OpenRouteService (décision de Gregory, 12/12/2026). Hébergé sur le serveur de Gregory dans un container Docker (validé), avec les données de routage des régions couvertes (au minimum France, Belgique, Espagne, Luxembourg). Adresse dans `.env` : `BROUTER_URL`. Les appels passent par le backend. Profil officiel `hiking-mountain` ; ses paramètres (`hiking_routes_preference`, `SAC_scale_limit`, `SAC_scale_preferred`, `consider_*`, `iswet`, `allow_steps`, `allow_ferries`) sont réglés globalement par l'admin depuis l'interface et stockés en base (voir `docs/administration.md`, ADM-13).
- **Géocodage** (recherche de lieux) : **OpenRouteService Geocoding** (décision de Gregory, 12/12/2026), avec la clé **`ORS_API_KEY`** dans `.env` (validé). Adresse appelée : `https://api.heigit.org/pelias/v1/search`, ou `/autocomplete` si **`GEOCODING_ENDPOINT=autocomplete`** (réglage de test, défaut `search` : `search` découpe le texte et rate par exemple « Ballon d'Alsace », demande de Gregory, 15/12/2026 ; une seule requête à l'envoi du formulaire dans les deux cas) (l'ancienne `api.openrouteservice.org` est fermée depuis novembre 2026) ; clés créées sur `https://account.heigit.org/manage/key`. ORS ne sert plus qu'au géocodage. API Traceo : `GET /api/geocode?q=<texte>&lang=<fr|en>&lat=&lon=` (connectés seulement), au plus 5 lieux, les plus proches du centre de la carte (`lat`/`lon`, transmis à ORS en `focus.point`) classés d'abord, sans exclure les autres ; un seul résultat → la carte y va directement, sinon liste à choisir (décision de Gregory, 14/12/2026). Erreurs `503` : `GEOCODING_QUOTA` (quota ORS atteint) et `GEOCODING_UNAVAILABLE` (le reste), journalisées comme erreurs serveur.

- **Fond vectoriel** : **tuiles vectorielles auto-hébergées** sur le serveur de Gregory (ex. fichier PMTiles généré avec Protomaps), avec **courbes de niveau tous les 10 m** générées à partir de modèles de terrain (nationaux pour France, Belgique, Espagne, Luxembourg ; mondial ailleurs ; ajout d'autres pays prévu pays par pays), affichées dans Leaflet par un plugin (ex. `protomaps-leaflet`). Il arrive en **phase C1** : il sert au **hors ligne** et peut aussi être **choisi en ligne** comme quatrième fond (après OSM, OpenTopoMap et le satellite Esri), par les utilisateurs connectés uniquement (décisions de Gregory, 12/12/2026). Détails : `docs/hors-ligne.md`.
- **Altitudes** : **BRouter seul**, aucune autre API (décision de Gregory, 15/12/2026, qui abandonne Open-Meteo) : les points sans altitude (lignes droites, GPX sans altitude) sont interpolés entre les altitudes connues ; D+ / D- avec un seuil de 5 m. Calcul dans `public/js/track-stats.js`, module partagé par le navigateur et le serveur (statistiques enregistrées avec la randonnée). Voir `docs/profil-et-statistiques.md`, A-35 et A-36. Altitude d'un bivouac ou d'un POI (A-51) : **BRouter** aussi, pour tout bivouac, isolé compris (décision de Gregory, 15/12/2026) : altitude du premier point d'un court trajet demandé à BRouter, donc du sentier le plus proche (`server/services/elevation.js`, jamais bloquante : `null` si BRouter ne répond pas) ; corrigeable à la main (`PATCH` avec `elevation`, mètres entiers de -500 à 9 000 ou `null`), recalculée par BRouter à chaque déplacement (décisions de Gregory, 15/12/2026).
- Les appels à ORS et à BRouter passent **par le backend** (validé) : le front appelle l'API Traceo, qui appelle ces services. La clé n'est jamais exposée au navigateur et les appels sont journalisés.

## Journalisation (logs)

Les logs sont consultables par l'administrateur (voir `docs/administration.md`). Ils sont **effacés automatiquement après 90 jours**, durée **configurable dans `.env`** par la variable **`LOG_RETENTION_DAYS`** (décisions de Gregory, 12/12/2026). Il faut enregistrer :

- **Les appels aux API** (`/api/…`) : URL, méthode, statut de réponse, durée, utilisateur (s'il est connu), date. Ne sont **pas** journalisés : la sonde `GET /api/health` ni les fichiers du front (décision de Gregory, 13/12/2026). L'**adresse IP** et le **User-Agent** sont aussi enregistrés (à mentionner dans la politique de confidentialité, `docs/confidentialite.md`). Le **corps** des requêtes n'est **jamais** enregistré (décisions de Gregory, 13/12/2026).
- **Les activités des utilisateurs** : connexion, déconnexion, inscription, création, modification, suppression, publication, import, export…
- **Toutes les erreurs côté serveur.** Les erreurs survenues dans le navigateur ne sont **pas** journalisées (décision de Gregory, 12/12/2026).

On ne journalise **jamais** les mots de passe, les jetons ni le contenu du `.env`, y compris dans les requêtes enregistrées (validé par Gregory, 12/12/2026).

Les logs sont stockés **uniquement dans MongoDB**, pas sur la sortie standard (décision de Gregory, 12/12/2026). Une erreur qui survient quand MongoDB est injoignable (au démarrage notamment) n'est **pas enregistrée** : sa perte est acceptée (décision de Gregory, 12/12/2026).

**Deux exceptions** (décisions de Gregory, 13/12/2026) :

1. quand le serveur ne peut pas démarrer (configuration invalide, MongoDB injoignable, port occupé), il écrit **une seule ligne** sur la sortie d'erreur puis s'arrête. Cette ligne cite le nom des variables en cause, jamais leur valeur ;
2. quand le serveur s'arrête en cours de route sur une **erreur inattendue** (exception non rattrapée), il tente d'abord de l'enregistrer dans MongoDB, puis écrit **une seule ligne** sur la sortie d'erreur (nom de l'erreur seulement, sans message ni valeur) et s'arrête.

## Interface

- **Minimaliste et simple**, dans des tons **bleu, noir et blanc**. Détails et questions : `T-13` dans `docs/README.md`.
- **Icônes plutôt que texte dans les boutons**, pour gagner de la place (iPad, iPhone) ; le libellé reste en `aria-label` et `title` (accessibilité, info-bulle) (règle de Gregory, 14/12/2026). Icônes en SVG dans le HTML, classe `button--icon`.
- **Exception : boutons des dialogues** (`<dialog>`, classe `dialog--action`) : × de fermeture en haut à droite, titre ou question en gras, et un seul bouton pleine largeur avec icône **et texte** (rouge « Supprimer définitivement » pour une suppression, bleu « Enregistrer » sinon) ; à l'ouverture, le focus va à la question ou au premier champ, jamais au × (option B, décisions de Gregory, 15/12/2026 : suppressions, puis tous les dialogues).

## Façon de travailler

- Documentation et échanges en français.
- Expliciter hypothèses, biais et ambiguïtés ; proposer 2 ou 3 options avec leurs compromis plutôt que trancher à la place de Gregory.
- Branches (décision de Gregory, 14/12/2026) : les PR visent **`dev`** ; chaque push sur `dev` publie l'image Docker. `dev` est fusionnée dans **`main`** de temps en temps, par un **push direct sans PR** (une PR depuis `dev` la ferait supprimer par GitHub à la fusion, décision de Gregory, 14/12/2026) : `main` est la version stable, et chaque push sur `main` publie sa propre image (variable `DOCKERHUB_IMAGE_MAIN`).
