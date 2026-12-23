# Landing page

Phase : **A** (décision de Gregory, 12/12/2026). Retour à la [vue d'ensemble](README.md).

## Objectif

Une page d'accueil qui **explique l'application** et depuis laquelle on **s'authentifie** (décision de Gregory, 12/12/2026).

## Exigences

### Contenu

- **LP-01** Présenter Traceo en une phrase et un visuel : planifier des randonnées d'un ou plusieurs jours avec des bivouacs, les partager, les consulter sur le terrain.
- **LP-02** Expliquer **toutes les fonctions** de Traceo (demande de Gregory, 23/12/2026), dans l'ordre d'une randonnée : préparer l'itinéraire, trouver bivouacs et points utiles, partager avec la communauté, suivre sur le terrain. Une nouvelle fonction importante s'ajoute à la page, dans les deux langues.
- **LP-03** Rappeler clairement que les bivouacs sont proposés par la communauté et **non vérifiés**.
- **LP-04** Ne pas promettre de navigation en direct : la web app permet de consulter et d'exporter. L'**application iOS** est annoncée comme « à venir », **sans date ni fonction promise** (demande de Gregory, 23/12/2026, qui remplace « aucune mention » du 12/12/2026).
- **LP-05** Visuels : une **grande illustration** et des **captures de l'application** (demande de Gregory, 23/12/2026 : page moins minimaliste et plus attirante, qui remplace « quelques visuels, en petit nombre » du 12/12/2026). Pas de photo de randonnée pour l'instant (`H-24`).

### Authentification

- **LP-10** Depuis la landing page, un visiteur peut **se connecter** (identifiant et mot de passe).
- **LP-11** Depuis la landing page, un visiteur peut **créer un compte** (inscription ouverte à tous). L'inscription demande un pseudo, un mot de passe et une **adresse e-mail vérifiée**, et d'**accepter les CGU** (voir [cgu.md](cgu.md)).
- **LP-12** Après connexion ou inscription, l'utilisateur arrive dans l'application dans l'écran **« Mes randonnées »** (décision de Gregory, 12/12/2026). Après l'inscription, il y arrive **sans attendre la vérification de son e-mail** (décision de Gregory, 13/12/2026, voir `T-16`).
- **LP-15** Un utilisateur **déjà connecté** ne repasse pas par la landing page : il arrive **directement dans l'application, sur « Mes randonnées »**, y compris quand il rouvre la PWA (décision de Gregory, 12/12/2026).
- **LP-13** Un message d'erreur clair s'affiche si la connexion échoue, sans préciser si c'est l'identifiant ou le mot de passe qui est faux (pour ne pas révéler l'existence d'un compte).
- **LP-14** L'administrateur se connecte depuis la même landing page, avec ses identifiants du `.env` (`H-22`).

### Accès sans compte

- **LP-20** En plus de la connexion, la landing page propose un **accès direct à la carte**, sans compte : un **simple bouton qui ouvre l'application** en lecture seule (décisions de Gregory, 12/12/2026). Le visiteur peut tout voir, mais ne peut ni créer, ni copier, ni exporter, ni rechercher un lieu (`A-02`). **Ce bouton arrive en phase B**, avec le bouton de recherche (`LP-22`) : en phase A, aucun contenu n'est public et il ouvrirait une carte vide (décision de Gregory, 13/12/2026).
- **LP-22** En **phase B**, un second bouton donne un **accès direct à la recherche** de randonnées et de bivouacs publics. Il n'existe pas en phase A, où aucun contenu n'est public (décision de Gregory, 12/12/2026).
- **LP-21** Quand un visiteur tente une action réservée (créer, copier, exporter, donner un avis, rechercher un lieu), l'application lui propose de se connecter ou de créer un compte (`H-23`).
  - Mise en œuvre de `LP-20` à `LP-22` (lot B7, 22/12/2026, hypothèses sans objection de Gregory, donc acceptées) :
    - deux boutons sur la landing page : « Voir la carte » et « Rechercher » ;
    - les boutons réservés **restent visibles** et ouvrent l'invitation (« Créer un compte », « Se connecter ») : export GPX, favori, avis, proposition de modification, création, recherche de lieu. « Mes enregistrements », « Mon compte » et le filtre « Créés par moi », qui n'ont pas de sens sans compte, sont masqués ;
    - après la connexion, la fiche d'où venait le visiteur se rouvre ;
    - recharger la page ramène un visiteur à la landing page, sauf depuis un lien de partage ;
    - le menu hamburger du visiteur a un **lien** « Page d'accueil », à droite de « Visite sans compte », pour revenir à la landing page (demande de Gregory, 23/12/2026 : pas un bouton) ;
    - un jeton de connexion expiré ramène à la landing page avec un message : on ne devient pas visiteur sans le savoir.

### Forme

- **LP-30** Tons bleu, noir et blanc (`T-13`), mais **pas minimaliste** : exception à la charte pour cette page seulement (demande de Gregory, 23/12/2026).
- **LP-31** Responsive : iPhone, iPad, desktop.
- **LP-32** Pied de page : liens vers les **CGU** et la **politique de confidentialité**, attribution « © OpenStreetMap contributors » si une carte est affichée.
- **LP-33** La landing page est publique : elle n'exige aucune authentification.

## Mise en œuvre

Refonte du 23/12/2026 (demande de Gregory), mise en forme dans `public/css/landing.css` :

- Ordre : illustration (tente au crépuscule, sommets, trace) avec la présentation, les boutons et la connexion ; « Préparez l'itinéraire » (6 fonctions) ; « Sachez où dormir » (3, avec `LP-03`) ; « Inspirez-vous des autres » (6) ; « Sur le terrain » (3, sans guidage, `LP-04`) ; application iOS ; appel à créer un compte ; pied de page.
- Textes : seulement ce que Traceo fait **aujourd'hui**, l'application iOS à part.
- Captures : `public/landing/<nom>.<langue>.webp`, prises dans la vraie application avec des **données d'exemple** (dit dans le pied de page, avec l'attribution des cartes), une par langue ; l'adresse suit la langue par les clés `landing.shot.<nom>.src`. À reprendre quand l'écran montré change beaucoup. Chargées à la demande, et **hors du service worker** (`EXCLUDED_DIRS` de `server/front-version.js`) : la page ne s'affiche pas sans réseau.
- Mise en page : présentation et connexion côte à côte à partir d'environ 830 px de large, l'une sous l'autre en dessous. En dessous, un bouton « Se connecter » dans l'en-tête amène au formulaire (décision de Gregory, 17/12/2026) ; « Créer un compte » y amène aussi, sur l'inscription.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-23 | Une action réservée déclenche une invitation à se connecter, plutôt qu'un bouton masqué. | Le visiteur comprend ce qu'un compte apporte. |
| H-24 | Les photos de randonnée sont libres de droits ou sous licence compatible (ou prises par Gregory), avec mention de l'auteur si la licence l'exige. | Une photo trouvée en ligne n'est pas réutilisable librement. |
| H-22 | Pas d'écran de connexion séparé pour l'administrateur. | Plus simple ; l'interface d'administration apparaît après connexion avec le compte admin. |

