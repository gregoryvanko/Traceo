# Landing page

Phase : **A** par hypothèse (`H-21`). Retour à la [vue d'ensemble](README.md).

## Objectif

Une page d'accueil qui **explique l'application** et depuis laquelle on **s'authentifie** (décision de Gregory, 12/12/2026).

## Exigences

### Contenu

- **LP-01** Présenter Traceo en une phrase et un visuel : planifier des randonnées d'un ou plusieurs jours avec des bivouacs, les partager, les consulter sur le terrain.
- **LP-02** Expliquer les fonctions principales en quelques blocs courts : construire sa trace sur la carte, découper en étapes et placer ses bivouacs, importer et exporter en GPX, partager avec la communauté, consulter hors ligne avec sa position GPS.
- **LP-03** Rappeler clairement que les bivouacs sont proposés par la communauté et **non vérifiés**.
- **LP-04** Indiquer que la navigation en direct n'est pas dans la web app (future app iOS), pour éviter un malentendu (`Q-31`).

### Authentification

- **LP-10** Depuis la landing page, un visiteur peut **se connecter** (identifiant et mot de passe).
- **LP-11** Depuis la landing page, un visiteur peut **créer un compte** (inscription ouverte à tous). L'inscription demande d'**accepter les CGU** (voir [cgu.md](cgu.md)).
- **LP-12** Après connexion ou inscription, l'utilisateur arrive dans l'application (`Q-33`).
- **LP-13** Un message d'erreur clair s'affiche si la connexion échoue, sans préciser si c'est l'identifiant ou le mot de passe qui est faux (pour ne pas révéler l'existence d'un compte).
- **LP-14** L'administrateur se connecte depuis la même landing page, avec ses identifiants du `.env` (`H-22`).

### Accès sans compte

- **LP-20** En plus de la connexion, la landing page propose un **accès direct à la recherche** et un **accès direct à la carte**, sans compte (décision de Gregory, 12/12/2026). Le visiteur peut tout voir, mais ne peut ni créer, ni copier, ni exporter.
- **LP-21** Quand un visiteur tente une action réservée (créer, copier, exporter, donner un avis, signaler), l'application lui propose de se connecter ou de créer un compte (`H-23`).

### Forme

- **LP-30** Respecter la charte : minimaliste, tons bleu, noir et blanc (`T-13`).
- **LP-31** Responsive : iPhone, iPad, desktop.
- **LP-32** Pied de page : lien vers les **CGU**, attribution « © OpenStreetMap contributors » si une carte est affichée.
- **LP-33** La landing page est publique : elle n'exige aucune authentification.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-21 | La landing page arrive dès la phase A, puisque l'authentification existe dès A. | Ajoute un peu de travail à la première phase. |
| H-23 | Une action réservée déclenche une invitation à se connecter, plutôt qu'un bouton masqué. | Le visiteur comprend ce qu'un compte apporte. |
| H-22 | Pas d'écran de connexion séparé pour l'administrateur. | Plus simple ; l'interface d'administration apparaît après connexion avec le compte admin. |

| Id | Question | Options possibles |
|---|---|---|
| Q-31 | Faut-il mentionner la future app iOS sur la landing page ? | (a) oui, « bientôt » ; (b) non, tant qu'elle n'existe pas. |
| Q-32 | Forme de l'accès direct : la recherche et la carte sont-elles intégrées dans la landing page, ou s'agit-il de liens qui ouvrent l'application en lecture seule ? | (a) barre de recherche intégrée et bouton « Voir la carte » ; (b) deux boutons qui ouvrent l'application ; (c) carte et recherche intégrées dans la page. (b) est le plus simple, (c) le plus lourd à charger sur mobile. |
| Q-33 | Où arrive l'utilisateur après connexion, et que se passe-t-il quand il rouvre la PWA déjà connecté ? | (a) directement dans « Mes randonnées », sans repasser par la landing ; (b) sur la carte ; (c) toujours sur la landing. Sur le terrain (C1), repasser par la landing serait gênant hors ligne. |
| Q-34 | Faut-il des visuels (captures d'écran, photos de randonnée) ? | Des captures demandent une app déjà construite ; des photos posent la question des droits. |
