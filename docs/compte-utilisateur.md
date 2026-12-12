# Compte utilisateur

Phases : **A** (inscription, connexion, données), **B** (profil public, favoris). Retour à la [vue d'ensemble](README.md).
L'administration des comptes est décrite dans [administration.md](administration.md). La sécurité technique (API, sessions) est dans `CLAUDE.md`.

## Exigences

- **T-10 Inscription ouverte** : n'importe qui peut créer un compte (décision de Gregory, 12/12/2026).
- **T-11 Authentification** : un utilisateur se connecte avec un **identifiant (login) et un mot de passe**.
- **T-06** Un compte est nécessaire pour utiliser l'application : toutes les API sont réservées aux utilisateurs authentifiés, sauf l'authentification (`Q-17`).
- **T-12** Un utilisateur peut se déconnecter.
- **T-07** Un utilisateur peut exporter ses données et supprimer son compte. Le sort de ses contenus publiés est une question ouverte (`Q-05`).
- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés. « Public » signifie ici visible par les autres utilisateurs connectés (`Q-03`).
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Un compte est obligatoire pour tout usage, y compris la consultation. Cela découle de « toutes les API sont authentifiées ». | Pas de planification anonyme ni de consultation sans compte. |

| Id | Question | Options possibles |
|---|---|---|
| Q-05 | Que deviennent les contenus publiés quand un utilisateur supprime lui-même son compte ? (Quand c'est l'admin qui supprime, toutes les données partent : voir [administration.md](administration.md).) | (a) supprimés ; (b) anonymisés et conservés ; (c) au choix de l'utilisateur. |
| Q-17 | L'inscription doit être possible sans être connecté, alors que « seule l'API d'authentification est publique ». L'API d'inscription est-elle aussi publique ? | (a) oui, inscription et connexion publiques (hypothèse retenue en attendant) ; (b) l'inscription fait partie de « l'API d'authentification ». Même résultat, c'est surtout une question de vocabulaire. |
| Q-18 | Mot de passe oublié : faut-il une réinitialisation ? | (a) par e-mail (il faut alors collecter et vérifier l'e-mail, et un service d'envoi) ; (b) réinitialisation par l'admin ; (c) rien au départ. |
| Q-19 | Quelles règles pour l'identifiant et le mot de passe ? | Identifiant = e-mail ou pseudo libre ; longueur minimale du mot de passe ; limitation des tentatives de connexion. |
