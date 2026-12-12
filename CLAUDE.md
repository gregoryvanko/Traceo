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

## API

- Le front communique avec le backend **uniquement via des API** (HTTP, échanges JSON). Le but est de réutiliser ces mêmes API pour une **future application iOS native**.
- Conséquence : aucune logique métier ne doit dépendre du rendu des pages côté serveur ; tout ce que fait le front doit être faisable par un autre client via l'API.

## Sécurité et authentification

- Authentification par **identifiant (login) et mot de passe**. Inscription ouverte à tous.
- **Toutes les API exigent un utilisateur authentifié**, sauf l'API d'authentification (et, par hypothèse, l'inscription : voir `Q-17` dans `docs/compte-utilisateur.md`). Un appel non authentifié est refusé.
- Les routes d'administration sont réservées à l'administrateur, contrôlé côté serveur (pas seulement masqué dans l'interface).
- L'identifiant et le mot de passe de l'**administrateur** sont dans le fichier `.env` et pris en compte au démarrage de l'application.

### Proposé, à confirmer par Gregory

- Noms des variables : `ADMIN_LOGIN` et `ADMIN_PASSWORD` dans `.env`.
- Mots de passe utilisateurs stockés **hachés** (jamais en clair, jamais renvoyés par l'API).
- Mécanisme d'authentification de l'API, à choisir en tenant compte de l'app iOS :
  1. **Jeton (ex. JWT) dans l'en-tête `Authorization`** : identique pour le web et iOS ; mais la révocation (déconnexion, suppression par l'admin) demande une liste de jetons révoqués ou des jetons courts.
  2. **Session serveur stockée dans MongoDB, avec cookie pour le web et jeton opaque pour iOS** : révocation immédiate ; deux façons de transmettre l'identifiant de session.
  3. **Jeton opaque stocké en base, en en-tête pour tous les clients** : simple et révocable ; une lecture en base à chaque appel.
  L'option 3 est la plus simple pour couvrir web et iOS avec un seul mécanisme.

## Journalisation (logs)

Les logs sont consultables par l'administrateur (voir `docs/administration.md`). Il faut enregistrer :

- **Les appels** au serveur Express et aux API : URL, méthode, statut de réponse, durée, utilisateur (s'il est connu), date.
- **Les activités des utilisateurs** : connexion, déconnexion, inscription, création, modification, suppression, publication, import, export…
- **Toutes les erreurs**, côté serveur (et côté front si possible : `Q-27`).

### Proposé, à confirmer par Gregory

- Ne **jamais** journaliser les mots de passe, jetons ou contenus de `.env`, même dans les corps de requête.
- Stocker les logs dans MongoDB (lisibles par l'interface d'administration) et les écrire aussi sur la sortie standard (pratique dans Docker).
- Durée de conservation limitée avec purge automatique : les logs d'activité sont des données personnelles (RGPD). Voir `Q-24` dans `docs/administration.md`.
- `Q-27` : les erreurs survenues dans le navigateur (front) sont-elles envoyées au serveur pour être journalisées ?

## Interface

- **Minimaliste et simple**, dans des tons **bleu, noir et blanc**. Détails et questions : `T-13` dans `docs/README.md`.

## Façon de travailler

- Documentation et échanges en français.
- Expliciter hypothèses, biais et ambiguïtés ; proposer 2 ou 3 options avec leurs compromis plutôt que trancher à la place de Gregory.
