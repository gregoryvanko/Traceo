# Traceo

Web app PWA pour planifier des randonnées multi-jours avec bivouacs. Les specs fonctionnelles sont dans `docs/` : une par fonctionnalité, index dans `docs/README.md`.

## Spécifications techniques

> Préférences exprimées par Gregory le 12/12/2026.

| Domaine | Règle |
|---|---|
| **Serveur** | Node.js. Un framework serveur Node (ex. Express, Fastify) est **autorisé**. |
| **Front (navigateur)** | **Vanilla JavaScript, sans framework** (pas de React, Vue, Angular, Svelte…). La règle « pas de framework » ne vaut **que pour le front**. |
| **Carte (front)** | **Leaflet** ; les **plugins Leaflet** sont autorisés (décisions de Gregory, 12/12/2026). |
| **Profil altimétrique (front)** | Une **petite bibliothèque de graphiques** est acceptée (sans choix de bibliothèque à ce stade). |
| **Langage** | **JavaScript uniquement**, front et serveur (pas de TypeScript, nulle part). |
| **Outillage front** | **Aucune étape de build** côté front : le JS est servi tel quel au navigateur. |
| **Base de données** | **MongoDB**, auto-hébergée sur le serveur de Gregory. Accès via **Mongoose**. |
| **Configuration** | Le chemin (URI) de la base est paramétré dans un fichier **`.env`**, jamais en dur dans le code. |
| **Déploiement** | Le projet sera placé dans un **container Docker** : toute la configuration doit passer par l'environnement. |

### Conventions de configuration (validées par Gregory)

- Nom de la variable : `MONGODB_URI` dans `.env`.
- Le fichier `.env` n'est pas versionné ; un `.env.example` sans secret documente les variables attendues.
- Dans Docker, les mêmes variables peuvent être fournies par le fichier `.env` ou directement par l'environnement du container.

## Façon de travailler

- Documentation et échanges en français.
- Expliciter hypothèses, biais et ambiguïtés ; proposer 2 ou 3 options avec leurs compromis plutôt que trancher à la place de Gregory.
