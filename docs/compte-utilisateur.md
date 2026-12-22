# Compte utilisateur

Phases : **A** (inscription, connexion, données), **B** (profil public). Retour à la [vue d'ensemble](README.md).
L'administration des comptes est décrite dans [administration.md](administration.md). La sécurité technique (API, sessions) est dans `CLAUDE.md`.

## Exigences

- **T-10 Inscription ouverte** : n'importe qui peut créer un compte (décision de Gregory, 12/12/2026), depuis la [landing page](landing-page.md), en acceptant les [CGU](cgu.md), avec un lien vers la [politique de confidentialité](confidentialite.md).
- **T-11 Authentification** : un utilisateur se connecte avec un **identifiant (login) et un mot de passe**, depuis la [landing page](landing-page.md).
- **T-06** L'accès à l'application se fait par authentification. Seules exceptions : l'inscription, la connexion, et la **consultation et la recherche de tout le contenu public** par un visiteur sans compte, qui ne peut ni créer, ni copier, ni exporter (voir [recherche.md](recherche.md)).
- **T-15 Règles du compte** (validées par Gregory, 12/12/2026) :
  - l'**identifiant** est un **pseudo unique** de 3 à 30 caractères (lettres, chiffres, `_` et `-`), qui sert aussi de **nom affiché** ;
  - le **mot de passe** fait au moins **8 caractères**, sans règle de complexité ;
  - après **5 échecs de connexion**, il faut attendre **15 minutes** avant de réessayer. Le blocage porte sur le **compte**, quelle que soit l'adresse IP : un tiers qui connaît le pseudo peut donc le bloquer 15 minutes, risque accepté (décision de Gregory, 13/12/2026). Le pseudo est unique **sans tenir compte des majuscules** (`Marie` et `marie` sont le même compte, validé par Gregory, 13/12/2026).
- **T-16 Mot de passe oublié** : le compte a une **adresse e-mail**, qui permet de **réinitialiser le mot de passe** par un lien envoyé par e-mail. L'e-mail est **obligatoire** à l'inscription et **vérifié** par un lien de confirmation ; le lien de réinitialisation est **valable 1 heure et à usage unique** ; l'e-mail n'est **jamais affiché publiquement** (décisions de Gregory, 12/12/2026). Précisions (décisions de Gregory, 13/12/2026) :
  - l'utilisateur est **connecté dès l'inscription**, sans attendre la vérification ; un bandeau lui rappelle de vérifier son adresse (lien renvoyable, un par minute au plus). Seule une adresse **vérifiée** reçoit le lien de réinitialisation ;
  - une même adresse e-mail peut servir à **plusieurs comptes** : « mot de passe oublié » demande donc le **pseudo**, et le lien part à l'adresse de ce compte. La réponse est la même que le compte existe ou non ;
  - le lien de confirmation de l'adresse est valable **24 heures** (validé par Gregory, 13/12/2026) ;
  - après une réinitialisation, **toutes les connexions** du compte sont révoquées (validé par Gregory, 13/12/2026). L'administrateur, défini dans `.env`, change son mot de passe dans `.env` et n'utilise pas ce mécanisme.
- **T-12** Un utilisateur peut se déconnecter.
- **T-07** Un utilisateur peut exporter ses données (une **archive ZIP** contenant ses données, ses randonnées en GPX et ses photos (décision de Gregory, 13/12/2026)) et supprimer son compte (voir aussi la [politique de confidentialité](confidentialite.md)). À la suppression, **ses randonnées publiques et ses bivouacs et POI communautaires restent** ; ils s'affichent **sous le libellé « Utilisateur supprimé » (sans pseudo)** (décision : libellé « Utilisateur supprimé », sans pseudo). **Ses randonnées privées, ses bivouacs et POI de moins de 24 h, ses avis, ses favoris et son profil public sont supprimés.** Les **photos suivent leur contenu** : conservées avec un point communautaire, supprimées avec un point supprimé (décisions de Gregory, 12/12/2026). Seul l'**administrateur** peut ensuite modifier les contenus conservés (décisions de Gregory, 12/12/2026). Ces règles figurent dans les [CGU](cgu.md). Ses autres données sont supprimées (`H-16`). **Bivouacs et POI** (décisions de Gregory, 18/12/2026, `COM-13` et `COM-14` dans [bivouacs](bivouacs.md)) : ses bivouacs et POI communautaires (plus de 24 h) et ses photos sont gardés, ses points de moins de 24 h supprimés ; l'export contient les points qu'il a créés et ceux de ses randonnées, avec leurs photos.
  - **Mise en œuvre (lot 12, choix tous validés ou tranchés par Gregory le 17/12/2026)** : entrée « Mon compte » du menu hamburger (dialogue : pseudo, e-mail, deux boutons). L'**archive** contient `donnees.json` (compte sans mot de passe, connexions ouvertes par leurs dates seulement, randonnées complètes, bivouacs et POI avec la liste de leurs photos), `gpx/` (une randonnée par fichier, format par défaut d'A-64) et `photos/` (images réduites gardées par Traceo). Le **journal** (logs) n'est **pas** exporté : il est fourni sur demande à l'administrateur. Un **export par minute** au plus (décisions de Gregory, 17/12/2026). La **suppression** se confirme en **retapant son pseudo** (sans tenir compte des majuscules, décision de Gregory, 17/12/2026), dit avant ce qui sera effacé, et suit exactement les règles de l'administrateur (`ADM-04`, `ADM-08`) ; le compte administrateur ne peut pas être supprimé.
- **B-40** Profil public minimal : pseudo, **pas d'avatar** (une pastille avec l'initiale), randonnées publiques et bivouacs / POI communautaires qu'il a créés (décision de Gregory, 18/12/2026, plan de la phase B). Le profil public est visible par tout le monde, visiteurs sans compte compris.
  - **Mise en œuvre (lot B6, choix validés par Gregory, 22/12/2026)** :
    - page par-dessus la carte, comme « Rechercher » : initiale, pseudo, **mois et année** d'inscription (sans le jour), deux onglets avec leur nombre (randonnées publiques ; bivouacs et POI communautaires), derniers publiés d'abord, 50 par page ;
    - ouverte en touchant un **pseudo** souligné : barre et fiche d'une randonnée, fiche d'un bivouac ou d'un POI, avis. Dans les listes (recherche, favoris, « Sur la carte »), le pseudo reste un texte : toucher la ligne ouvre son contenu. Fermer la page ramène à la fiche d'où l'on vient ;
    - le sien s'ouvre depuis « Mon compte » (« Voir mon profil public ») et montre exactement ce que voient les autres, donc ni randonnée privée ni point de moins de 24 h ;
    - **tout compte a un profil**, même sans contenu public, l'administrateur compris, sans marque particulière ; il ne peut pas être masqué. Les avis écrits n'y sont pas listés ;
    - pseudo inconnu ou compte supprimé : `404` ; « Utilisateur supprimé » ne se touche pas ;
    - API : `GET /api/users/:login`, `/hikes?page=`, `/places?page=`, ouverte aux visiteurs depuis le lot B7. La politique de confidentialité décrit le profil depuis le lot B8.
- **B-41** Favoris : retirés le 18/12/2026, **rétablis** le 22/12/2026 (décision de Gregory) pour les randonnées publiques, les bivouacs et les POI communautaires des autres. Voir [reprise-randonnee.md](reprise-randonnee.md).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Sans compte, on peut voir et rechercher tout le contenu public (`B-09`), mais pas planifier, même sans sauvegarder. | Pas de planification anonyme. |
| H-16 | « Ses autres données » = identifiant de connexion, e-mail, mot de passe, jetons, profil. Avis et photos : voir `T-07` (décidé). | Liste déduite de la demande initiale. |
