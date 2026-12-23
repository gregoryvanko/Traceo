# Traceo

Planifier des randonnées et des bivouacs.

Traceo est une web app (PWA) pour **préparer des randonnées d'un ou plusieurs jours**, découpées en étapes avec des **lieux de bivouac**, puis les **partager** avec une communauté et les **consulter sur le terrain**, même sans réseau.

## Ce que fait Traceo

- **Planifier** sur desktop, iPad ou iPhone : tracer un itinéraire sur une carte OpenStreetMap, en suivant les sentiers (routage automatique) ou par points libres, le découper en jours et placer ses bivouacs.
- **Partager** : publier ses randonnées, proposer des bivouacs et des points d'intérêt, rechercher les randonnées de la communauté, les garder en favori et donner son avis.
- **Consulter sur le terrain** : sur iPhone ou iPad, mettre une randonnée hors ligne et voir sa position GPS sur la carte. Pas de guidage : la navigation en direct est prévue dans une future app iOS séparée.
- **Échanger** avec d'autres outils grâce à l'import et à l'export GPX.

Les bivouacs sont des points proposés par la communauté, **sans validation officielle**.

## Hors ligne : pour quel usage (phase C1)

La consultation hors ligne dans la PWA vise les **randonnées de 4 jours au maximum** :

- mettre la randonnée hors ligne **la veille du départ au plus tôt** ;
- ne pas compter la garder **plus de 7 jours** sur l'appareil : l'iPhone peut effacer les données d'une web app ;
- **vérifier avant de partir**, avec du réseau, qu'elle est toujours « prête hors ligne », et la recharger sinon.

Ce sont des conseils d'usage : l'application ne bloque pas une randonnée plus longue et n'efface rien au bout de 7 jours. Pour aller plus loin, la future app iOS sera mieux adaptée.

## Feuille de route

| Phase | Contenu |
|---|---|
| **A** | Planificateur : carte, trace, étapes, bivouacs personnels, GPX. |
| **B** | Communauté : publication, recherche, favoris, bivouacs communautaires, avis. |
| **C1** | Terrain : fond vectoriel, consultation hors ligne et position GPS, sans guidage. |

## État du projet

Les phases **A** et **B** sont terminées. La phase **C1** est développée ; reste sa recette sur un vrai iPhone (lot C1-8) : [docs/plan-phase-c1.md](docs/plan-phase-c1.md). Les spécifications sont dans [docs/README.md](docs/README.md).

## Développer en local

Prérequis : **Node.js 22** ou plus récent, **Docker** avec Docker Compose.

```bash
npm install
cp .env.example .env            # puis renseigner les variables [obligatoire] (valeurs « dev : » indiquées)
scripts/fetch-brouter-segments.sh   # données de routage, tuiles 5° x 5° (Belgique, Ardennes, Luxembourg par défaut)
npm run dev:services            # MongoDB, BRouter et Mailpit en local
npm run dev                     # serveur sur http://localhost:3000, redémarre à chaque modification
                                # front modifié : toucher « Recharger » dans l'application (ou Maj + recharger)
npm test                        # tests node:test
```

| Service local | Adresse |
|---|---|
| Application | http://localhost:3000 |
| API de santé | http://localhost:3000/api/health |
| MongoDB | mongodb://localhost:27017/traceo |
| BRouter | http://localhost:17777 |
| E-mails capturés (Mailpit) | http://localhost:8025 (SMTP sur le port 1025) |

Les tests qui ont besoin de MongoDB (connexion, comptes et authentification) sont ignorés par défaut ; pour les lancer avec la base du docker-compose : `TEST_MONGODB_URI=mongodb://localhost:27017/traceo-test npm test`. **Cette base de test est vidée** par les tests : ne jamais y mettre la base de dev ou de production.

Le serveur refuse de démarrer si une variable obligatoire manque ou est mal formée : il écrit alors une seule ligne sur la sortie d'erreur, avec les variables en cause (jamais leurs valeurs), et s'arrête.

Recherche de lieux : `GEOCODING_ENDPOINT` (facultative) choisit le point d'accès appelé chez HeiGIT, `search` (défaut) ou `autocomplete`. `autocomplete` trouve des lieux que `search` rate, comme « Ballon d'Alsace » (voir [docs/carte.md](docs/carte.md), A-02). Après un changement, redémarrer le serveur.

## Image Docker

Deux workflows identiques construisent l'image ([`Dockerfile`](Dockerfile)) et la publient sur Docker Hub avec le seul tag `latest` (chaque push remplace l'image précédente) :

- à chaque push sur `dev` : [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml), image nommée par la variable `DOCKERHUB_IMAGE` ;
- à chaque push sur `main` (version stable) : [`.github/workflows/docker-publish-main.yml`](.github/workflows/docker-publish-main.yml), image nommée par la variable `DOCKERHUB_IMAGE_MAIN`.

Les PR visent `dev` ; `dev` est fusionnée dans `main` de temps en temps, par un push direct (`git checkout main && git merge dev && git push`), sans PR : GitHub supprimerait `dev` à la fusion d'une PR. L'image ne contient ni `.env` ni secret : toute la configuration est passée au container.

```bash
docker run -d -p 3000:3000 --env-file .env <image Docker Hub>:latest
```

### Lancer l'image sur le serveur (docker compose)

[`docker-compose.prod.yml`](docker-compose.prod.yml) lance l'image stable `gregoryvanko/traceo:latest`, publiée depuis `main`, reliée à une base MongoDB existante qui tourne dans un autre container : Traceo rejoint son réseau Docker (`MONGODB_NETWORK`) et s'y connecte par `MONGODB_URI`. Aucun port n'est publié sur l'hôte : Traefik, lui aussi en container, rejoint Traceo par son réseau Docker (`PROXY_NETWORK`) ; Traceo s'y déclare par des labels (domaine `TRAEFIK_HOST`, point d'entrée `TRAEFIK_ENTRYPOINT`, résolveur de certificats `TRAEFIK_CERTRESOLVER`).

```bash
cp .env.prod.example .env      # puis le remplir (APP_URL, MONGODB_NETWORK, MONGODB_URI, PROXY_NETWORK, TRAEFIK_*, ADMIN_*, SMTP_*, MAIL_FROM)
docker compose -f docker-compose.prod.yml up -d
# mise à jour après un push sur dev :
docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d
```

Configuration GitHub requise (Settings > Secrets and variables > Actions) : secrets `DOCKERHUB_USERNAME` et `DOCKERHUB_TOKEN` (jeton d'accès Docker Hub, pas le mot de passe), variables `DOCKERHUB_IMAGE` (image publiée depuis `dev`, ex. `gregoryvanko/traceo-test`) et `DOCKERHUB_IMAGE_MAIN` (image publiée depuis `main`) ; noms mis en minuscules par le workflow, Docker Hub les exige.

## Documentation

- [Spécifications fonctionnelles](docs/README.md) : une spec par fonctionnalité, avec ses hypothèses.
- [CLAUDE.md](CLAUDE.md) : spécifications techniques (Node.js, JavaScript vanilla sans build côté front, Leaflet, MongoDB via Mongoose, configuration par `.env`, déploiement Docker).

## Licence

[Apache 2.0](LICENSE). Les données cartographiques proviennent d'[OpenStreetMap](https://www.openstreetmap.org/copyright) (© contributeurs OpenStreetMap, licence ODbL).
