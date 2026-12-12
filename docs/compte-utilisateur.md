# Compte utilisateur

Phases : **A** (inscription, connexion, données), **B** (profil public, favoris). Retour à la [vue d'ensemble](README.md).
L'administration des comptes est décrite dans [administration.md](administration.md). La sécurité technique (API, sessions) est dans `CLAUDE.md`.

## Exigences

- **T-10 Inscription ouverte** : n'importe qui peut créer un compte (décision de Gregory, 12/12/2026).
- **T-11 Authentification** : un utilisateur se connecte avec un **identifiant (login) et un mot de passe**.
- **T-06** L'accès à l'application se fait par authentification. Seules exceptions : l'inscription, la connexion, et la **consultation et la recherche de tout le contenu public** par un visiteur sans compte, qui ne peut ni créer, ni copier, ni exporter (voir [recherche.md](recherche.md)).
- **T-12** Un utilisateur peut se déconnecter.
- **T-07** Un utilisateur peut exporter ses données et supprimer son compte. À la suppression, **ses bivouacs et ses randonnées restent**, ainsi que les copies faites par d'autres ; ils s'affichent **avec le nom de l'utilisateur supprimé** (décision de Gregory, 12/12/2026 ; `Q-28`, `Q-29`). Ses autres données sont supprimées (`H-16`).
- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés. « Public » signifie ici visible par les autres utilisateurs connectés (`Q-03`).
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Sans compte, on peut seulement consulter les randonnées de la communauté. Planifier, même sans sauvegarder, demande un compte. | Pas de planification anonyme. |
| H-16 | « Ses autres données » = identifiant de connexion, mot de passe, jetons, favoris, profil. Le sort de ses avis et photos n'est pas précisé. | Gregory a précisé ce qui est conservé, pas explicitement ce qui est supprimé. |

| Id | Question | Options possibles |
|---|---|---|
| Q-28 | « Avec le nom de l'utilisateur supprimé » : garder son pseudo, ou afficher le libellé « Utilisateur supprimé » ? Et qui peut encore modifier ces contenus ? | (a) pseudo conservé ; (b) libellé « Utilisateur supprimé » ; (c) pseudo suivi de « (compte supprimé) ». Pour la modification : personne, ou l'administrateur seul. |
| Q-29 | Ses randonnées originales sont conservées, « même celles qui sont publiées » (Gregory, 12/12/2026). Ma lecture : toutes sont conservées, privées comprises. À confirmer, car une randonnée privée conservée devient orpheline et invisible pour tout le monde. | (a) toutes conservées, les privées restent invisibles ; (b) toutes conservées, les privées deviennent publiques (contraire au choix de l'auteur) ; (c) seules les publiées conservées. |
| Q-30 | **Tension RGPD** : « supprimer l'utilisateur et toutes les données le concernant » (admin) et le droit à l'effacement s'opposent à la conservation de ses contenus sous son pseudo. | (a) conserver, mais anonymiser l'auteur ; (b) conserver le pseudo, en l'annonçant clairement à l'inscription et à la suppression ; (c) laisser l'utilisateur choisir à la suppression. |
| Q-18 | Mot de passe oublié : faut-il une réinitialisation ? | (a) par e-mail (il faut alors collecter et vérifier l'e-mail, et un service d'envoi) ; (b) réinitialisation par l'admin ; (c) rien au départ. |
| Q-19 | Quelles règles pour l'identifiant et le mot de passe ? | Identifiant = e-mail ou pseudo libre ; longueur minimale du mot de passe ; limitation des tentatives de connexion. |
