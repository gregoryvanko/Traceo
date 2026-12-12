# Compte utilisateur

Phases : **A** (inscription, connexion, données), **B** (profil public, favoris). Retour à la [vue d'ensemble](README.md).
L'administration des comptes est décrite dans [administration.md](administration.md). La sécurité technique (API, sessions) est dans `CLAUDE.md`.

## Exigences

- **T-10 Inscription ouverte** : n'importe qui peut créer un compte (décision de Gregory, 12/12/2026).
- **T-11 Authentification** : un utilisateur se connecte avec un **identifiant (login) et un mot de passe**.
- **T-06** L'accès à l'application se fait par authentification. Seules exceptions : l'inscription, la connexion, et la **consultation en lecture seule des randonnées de la communauté** par un visiteur sans compte, qui ne peut rien faire d'autre (voir [recherche.md](recherche.md)).
- **T-12** Un utilisateur peut se déconnecter.
- **T-07** Un utilisateur peut exporter ses données et supprimer son compte. À la suppression, **ses bivouacs et les copies de ses randonnées faites par d'autres utilisateurs sont conservés** (décision de Gregory, 12/12/2026). Ses autres données sont supprimées (`H-16`, `Q-28`).
- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés. « Public » signifie ici visible par les autres utilisateurs connectés (`Q-03`).
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Sans compte, on peut seulement consulter les randonnées de la communauté. Planifier, même sans sauvegarder, demande un compte. | Pas de planification anonyme. |
| H-16 | « Ses autres données » = ses randonnées originales (publiées ou non), avis, photos, favoris, profil, jetons. | Gregory a précisé ce qui est conservé, pas explicitement ce qui est supprimé. |

| Id | Question | Options possibles |
|---|---|---|
| Q-28 | Les bivouacs conservés après suppression d'un compte : quel auteur affiché, et qui peut encore les modifier ? | (a) auteur anonymisé (« utilisateur supprimé »), plus modifiables ; (b) rattachés à l'administrateur ; (c) pseudo conservé (problème RGPD : c'est une donnée personnelle). |
| Q-18 | Mot de passe oublié : faut-il une réinitialisation ? | (a) par e-mail (il faut alors collecter et vérifier l'e-mail, et un service d'envoi) ; (b) réinitialisation par l'admin ; (c) rien au départ. |
| Q-19 | Quelles règles pour l'identifiant et le mot de passe ? | Identifiant = e-mail ou pseudo libre ; longueur minimale du mot de passe ; limitation des tentatives de connexion. |
