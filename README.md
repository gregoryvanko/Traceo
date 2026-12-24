# Traceo

Planifier des randonnées et des bivouacs.

Traceo est une web app (PWA) gratuite pour **préparer des randonnées d'un ou plusieurs jours**, découpées en étapes avec des **lieux de bivouac**, les **partager** avec une communauté et les **consulter sur le terrain**, même sans réseau. Elle fonctionne sur ordinateur, iPad et iPhone, en français et en anglais.

## Ce que fait Traceo

- **Planifier** : tracer un itinéraire sur la carte, en suivant les sentiers (routage automatique) ou en ligne droite, lire son profil altimétrique et ses dénivelés, le découper en étapes et placer ses bivouacs.
- **Repérer** : ajouter des bivouacs et des points d'intérêt (eau, point de vue, danger), avec des photos. Ils deviennent visibles de toute la communauté après un délai (24 heures par défaut).
- **Partager** : publier ses randonnées, rechercher celles des autres, les garder en favori, donner son avis et envoyer un lien. Le contenu public se lit sans compte.
- **Consulter sur le terrain** : mettre une randonnée hors ligne, puis la suivre avec sa position GPS sur la carte. Traceo montre où l'on est, sans donner d'instructions de direction.
- **Échanger** avec d'autres outils grâce à l'import et à l'export GPX.

Les bivouacs sont des points proposés par la communauté, **sans validation officielle**.

## Bien utiliser le hors ligne

La consultation hors ligne est pensée pour les **randonnées de 4 jours au maximum** :

- mettre la randonnée hors ligne **la veille du départ au plus tôt** ;
- ne pas compter la garder **plus de 7 jours** sur l'appareil : l'iPhone peut effacer les données d'une web app ;
- **vérifier avant de partir**, avec du réseau, qu'elle est toujours « prête hors ligne », et la recharger sinon.

Ce sont des conseils d'usage : l'application ne bloque pas une randonnée plus longue et n'efface rien au bout de 7 jours.

## Développer en local

Prérequis : **Docker** avec Docker Compose, un réseau Docker `frontend` où tournent déjà une base **MongoDB** et **Traefik** (non fournis par ce dépôt) ; **Node.js 22** ou plus récent pour les tests ou pour lancer le serveur hors Docker.

```bash
cp .env.dev.example .env        # puis renseigner les variables [obligatoire]
scripts/fetch-brouter-segments.sh   # données de routage, tuiles 5° x 5° (Belgique, Ardennes, Luxembourg par défaut)
docker compose -f docker-compose.dev.yml up -d   # image publiée depuis dev, BRouter et Mailpit
```

Ce compose lance l'image publiée depuis `dev`, pas le code du dossier. Pour essayer une modification du code, lancer le serveur hors Docker, avec dans le `.env` des adresses joignables depuis la machine (`BROUTER_URL=http://localhost:17777`, `SMTP_HOST=localhost`, `APP_URL=http://localhost:3000`, et une `MONGODB_URI` accessible) :

```bash
npm install
npm run dev                     # serveur sur http://localhost:3000, redémarre à chaque modification
                                # front modifié : toucher « Recharger » dans l'application (ou Maj + recharger)
npm test                        # tests node:test
```

| Service local | Adresse |
|---|---|
| Application (`npm run dev`) | http://localhost:3000 |
| API de santé (`npm run dev`) | http://localhost:3000/api/health |
| BRouter | http://localhost:17777 |
| E-mails capturés (Mailpit) | http://localhost:8025 (SMTP sur le port 1025) |

Les tests qui ont besoin de MongoDB (connexion, comptes et authentification) sont ignorés par défaut ; pour les lancer avec une MongoDB joignable depuis la machine : `TEST_MONGODB_URI=mongodb://localhost:27017/traceo-test npm test`. **Cette base de test est vidée** par les tests : ne jamais y mettre la base de dev ou de production.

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

[`docker-compose.prod.yml`](docker-compose.prod.yml) lance l'image stable `gregoryvanko/traceo:latest`, publiée depuis `main`, reliée à une base MongoDB existante qui tourne dans un autre container : Traceo la rejoint par `MONGODB_URI`, sur un réseau Docker existant nommé `frontend`, partagé avec BRouter (lancé par ce fichier, `BROUTER_URL`) et Traefik. Aucun port n'est publié sur l'hôte : Traefik, lui aussi en container, joint Traceo par ce même réseau (`PROXY_NETWORK=frontend`) ; Traceo s'y déclare par des labels (domaine `TRAEFIK_HOST`, point d'entrée `TRAEFIK_ENTRYPOINT`, résolveur de certificats `TRAEFIK_CERTRESOLVER`).

```bash
cp .env.prod.example .env      # puis le remplir (APP_URL, MONGODB_URI, PROXY_NETWORK, TRAEFIK_*, ADMIN_*, ORS_API_KEY, SMTP_*, MAIL_FROM, BROUTER_*)
docker compose -f docker-compose.prod.yml up -d
# mise à jour après un push sur main :
docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d
```

#### Données de routage de la production (tuiles BRouter)

À lancer dans le dossier qui contient `docker-compose.prod.yml` et le `.env`, avant le premier démarrage, puis pour mettre les tuiles à jour (toutes sont retéléchargées). 15 tuiles, environ 1,2 Go : Belgique, Luxembourg, France métropolitaine avec la Corse, Espagne avec les Baléares et les Canaries (`W15_N25` et `W20_N25`).

```bash
DIR=$(grep '^BROUTER_SEGMENTS_DIR=' .env | cut -d= -f2-)
echo "Dossier : ${DIR:?BROUTER_SEGMENTS_DIR est vide}" && mkdir -p "$DIR" &&
for t in W10_N35 W5_N35 E0_N35 W10_N40 W5_N40 E0_N40 E5_N40 \
         W10_N45 W5_N45 E0_N45 E5_N45 E0_N50 E5_N50 W15_N25 W20_N25; do
  curl -fL --retry 3 -o "$DIR/$t.rd5.tmp" "https://brouter.de/brouter/segments4/$t.rd5" \
    && chmod 644 "$DIR/$t.rd5.tmp" && mv "$DIR/$t.rd5.tmp" "$DIR/$t.rd5" \
    || echo "ÉCHEC : $t"
done
# si BRouter tourne déjà :
docker compose -f docker-compose.prod.yml restart brouter
```

`BROUTER_SEGMENTS_DIR` s'écrit sans guillemets dans le `.env`, et l'utilisateur qui lance la commande doit pouvoir écrire dans ce dossier. `scripts/fetch-brouter-segments.sh` ne sert qu'au développement : il écrit dans `dev/brouter/segments4`.

#### Envoi des e-mails avec Infomaniak

Dans le `.env` de production, si l'adresse d'envoi est hébergée chez Infomaniak :

```
SMTP_HOST=mail.infomaniak.com
SMTP_PORT=587
SMTP_USER=adresse-complete@example.com
SMTP_PASSWORD='mot-de-passe-d-appareil'
MAIL_FROM=Traceo <adresse-complete@example.com>
```

- `SMTP_USER` : l'adresse e-mail entière, pas l'identifiant du compte Infomaniak.
- `SMTP_PASSWORD` : un « mot de passe d'appareil » créé chez Infomaniak pour cette adresse, pas le mot de passe du compte. Garder les guillemets simples : sans eux, docker compose interprète le caractère `$`.
- `MAIL_FROM` : la même adresse que `SMTP_USER` ; une adresse différente peut être refusée.

Appliquer ensuite le changement avec `docker compose -f docker-compose.prod.yml up -d` (`restart` ne relit pas le `.env`). Aide d'Infomaniak : [envoi authentifié](https://www.infomaniak.com/fr/support/faq/2023/utiliser-lenvoi-authentifie-de-mail-depuis-un-site-web), [erreurs de connexion](https://www.infomaniak.com/fr/support/faq/2218/service-mail-resolve-configuration-and-connection-errors-in-a-mail-client).

Configuration GitHub requise (Settings > Secrets and variables > Actions) : secrets `DOCKERHUB_USERNAME` et `DOCKERHUB_TOKEN` (jeton d'accès Docker Hub, pas le mot de passe), variables `DOCKERHUB_IMAGE` (image publiée depuis `dev`, ex. `gregoryvanko/traceo-test`) et `DOCKERHUB_IMAGE_MAIN` (image publiée depuis `main`) ; noms mis en minuscules par le workflow, Docker Hub les exige.

## Documentation

- [Spécifications fonctionnelles](docs/README.md) : une spec par fonctionnalité, avec ses hypothèses.
- [CLAUDE.md](CLAUDE.md) : spécifications techniques (Node.js, JavaScript vanilla sans build côté front, Leaflet, MongoDB via Mongoose, configuration par `.env`, déploiement Docker).

## Licence

[Apache 2.0](LICENSE). Les données cartographiques proviennent d'[OpenStreetMap](https://www.openstreetmap.org/copyright) (© contributeurs OpenStreetMap, licence ODbL).
