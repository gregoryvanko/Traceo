# Compte utilisateur

Phases : **A** (inscription, connexion, données), **B** (profil public, favoris). Retour à la [vue d'ensemble](README.md).
L'administration des comptes est décrite dans [administration.md](administration.md). La sécurité technique (API, sessions) est dans `CLAUDE.md`.

## Exigences

- **T-10 Inscription ouverte** : n'importe qui peut créer un compte (décision de Gregory, 12/12/2026), depuis la [landing page](landing-page.md), en acceptant les [CGU](cgu.md).
- **T-11 Authentification** : un utilisateur se connecte avec un **identifiant (login) et un mot de passe**, depuis la [landing page](landing-page.md).
- **T-06** L'accès à l'application se fait par authentification. Seules exceptions : l'inscription, la connexion, et la **consultation et la recherche de tout le contenu public** par un visiteur sans compte, qui ne peut ni créer, ni copier, ni exporter (voir [recherche.md](recherche.md)).
- **T-12** Un utilisateur peut se déconnecter.
- **T-07** Un utilisateur peut exporter ses données et supprimer son compte. À la suppression, **ses randonnées publiées et ses bivouacs publiés restent**, ainsi que les copies faites par d'autres ; ils s'affichent **sous le libellé « Utilisateur supprimé » (sans pseudo)** (décision : libellé « Utilisateur supprimé », sans pseudo). **Ses randonnées privées et ses bivouacs privés sont supprimés.** Seul l'**administrateur** peut ensuite modifier les contenus conservés (décisions de Gregory, 12/12/2026). Ces règles figurent dans les [CGU](cgu.md). Ses autres données sont supprimées (`H-16`).
- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés. « Public » signifie ici visible par les autres utilisateurs connectés (`Q-03`).
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Sans compte, on peut seulement consulter les randonnées de la communauté. Planifier, même sans sauvegarder, demande un compte. | Pas de planification anonyme. |
| H-16 | « Ses autres données » = identifiant de connexion, mot de passe, jetons, favoris, profil. Le sort de ses avis et photos n'est pas précisé. | Gregory a précisé ce qui est conservé, pas explicitement ce qui est supprimé. |

| Id | Question | Options possibles |
|---|---|---|
| Q-18 | Mot de passe oublié : faut-il une réinitialisation ? | (a) par e-mail (il faut alors collecter et vérifier l'e-mail, et un service d'envoi) ; (b) réinitialisation par l'admin ; (c) rien au départ. |
| Q-19 | Quelles règles pour l'identifiant et le mot de passe ? | Identifiant = e-mail ou pseudo libre ; longueur minimale du mot de passe ; limitation des tentatives de connexion. |
