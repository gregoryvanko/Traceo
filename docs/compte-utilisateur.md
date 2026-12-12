# Compte utilisateur

Phases : **A** (inscription, connexion, données), **B** (profil public, favoris). Retour à la [vue d'ensemble](README.md).
L'administration des comptes est décrite dans [administration.md](administration.md). La sécurité technique (API, sessions) est dans `CLAUDE.md`.

## Exigences

- **T-10 Inscription ouverte** : n'importe qui peut créer un compte (décision de Gregory, 12/12/2026).
- **T-11 Authentification** : un utilisateur se connecte avec un **identifiant (login) et un mot de passe**.
- **T-06** L'accès à l'application se fait par authentification. Seules exceptions : l'inscription, la connexion, et la **consultation et la recherche de tout le contenu public** par un visiteur sans compte, qui ne peut ni créer, ni copier, ni exporter (voir [recherche.md](recherche.md)).
- **T-12** Un utilisateur peut se déconnecter.
- **T-07** Un utilisateur peut exporter ses données et supprimer son compte. À la suppression, **ses randonnées publiées et ses bivouacs publiés restent**, ainsi que les copies faites par d'autres ; ils s'affichent **sous le libellé « Utilisateur supprimé » (sans pseudo)** (décision : libellé « Utilisateur supprimé », sans pseudo). **Ses randonnées privées sont supprimées** (décisions de Gregory, 12/12/2026 ; `H-20`). Ses autres données sont supprimées (`H-16`).
- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés. « Public » signifie ici visible par les autres utilisateurs connectés (`Q-03`).
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Sans compte, on peut seulement consulter les randonnées de la communauté. Planifier, même sans sauvegarder, demande un compte. | Pas de planification anonyme. |
| H-20 | Ses bivouacs privés (non publiés) sont supprimés, comme ses randonnées privées. | Gregory l'a dit pour les randonnées, pas explicitement pour les bivouacs. |
| H-16 | « Ses autres données » = identifiant de connexion, mot de passe, jetons, favoris, profil. Le sort de ses avis et photos n'est pas précisé. | Gregory a précisé ce qui est conservé, pas explicitement ce qui est supprimé. |

| Id | Question | Options possibles |
|---|---|---|
| Q-28 | Qui peut encore modifier ou dépublier les contenus affichés « Utilisateur supprimé » ? | (a) personne, ils sont figés ; (b) l'administrateur seul. |
| Q-30 | **RGPD, tension réduite** : l'auteur est anonymisé (« Utilisateur supprimé »), mais les textes et photos conservés peuvent encore contenir des données personnelles (nom dans une description, visage sur une photo). | (a) l'annoncer dans les CGU, à l'inscription et à la suppression du compte ; (b) laisser l'utilisateur supprimer aussi ses contenus publiés s'il le demande ; (c) supprimer les photos et garder le reste. |
| Q-18 | Mot de passe oublié : faut-il une réinitialisation ? | (a) par e-mail (il faut alors collecter et vérifier l'e-mail, et un service d'envoi) ; (b) réinitialisation par l'admin ; (c) rien au départ. |
| Q-19 | Quelles règles pour l'identifiant et le mot de passe ? | Identifiant = e-mail ou pseudo libre ; longueur minimale du mot de passe ; limitation des tentatives de connexion. |
