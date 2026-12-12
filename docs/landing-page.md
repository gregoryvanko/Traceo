# Landing page

Phase : **A** (décision de Gregory, 12/12/2026). Retour à la [vue d'ensemble](README.md).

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
- **LP-15** Un utilisateur **déjà connecté** ne repasse pas par la landing page : il arrive **directement dans l'application**, y compris quand il rouvre la PWA (décision de Gregory, 12/12/2026).
- **LP-13** Un message d'erreur clair s'affiche si la connexion échoue, sans préciser si c'est l'identifiant ou le mot de passe qui est faux (pour ne pas révéler l'existence d'un compte).
- **LP-14** L'administrateur se connecte depuis la même landing page, avec ses identifiants du `.env` (`H-22`).

### Accès sans compte

- **LP-20** En plus de la connexion, la landing page propose un **accès direct à la recherche** et un **accès direct à la carte**, sans compte : ce sont de **simples boutons qui ouvrent l'application** en lecture seule (décisions de Gregory, 12/12/2026). Le visiteur peut tout voir, mais ne peut ni créer, ni copier, ni exporter.
- **LP-21** Quand un visiteur tente une action réservée (créer, copier, exporter, donner un avis, signaler), l'application lui propose de se connecter ou de créer un compte (`H-23`).

### Forme

- **LP-30** Respecter la charte : minimaliste, tons bleu, noir et blanc (`T-13`).
- **LP-31** Responsive : iPhone, iPad, desktop.
- **LP-32** Pied de page : lien vers les **CGU**, attribution « © OpenStreetMap contributors » si une carte est affichée.
- **LP-33** La landing page est publique : elle n'exige aucune authentification.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-23 | Une action réservée déclenche une invitation à se connecter, plutôt qu'un bouton masqué. | Le visiteur comprend ce qu'un compte apporte. |
| H-22 | Pas d'écran de connexion séparé pour l'administrateur. | Plus simple ; l'interface d'administration apparaît après connexion avec le compte admin. |

| Id | Question | Options possibles |
|---|---|---|
| Q-31 | Faut-il mentionner la future app iOS sur la landing page ? | (a) oui, « bientôt » ; (b) non, tant qu'elle n'existe pas. |
| Q-33 | Sur quel écran de l'application arrive l'utilisateur connecté ? | (a) « Mes randonnées » ; (b) la carte ; (c) le dernier écran consulté. |
| Q-34 | Faut-il des visuels (captures d'écran, photos de randonnée) ? | Des captures demandent une app déjà construite ; des photos posent la question des droits. |
