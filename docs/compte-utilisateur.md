# Compte utilisateur

Phases : **A** (compte, données), **B** (profil public, favoris). Retour à la [vue d'ensemble](README.md).

## Exigences

- **T-06** Création de compte et connexion requises pour sauvegarder une randonnée (`H-02`).
- **T-07** Un utilisateur peut exporter ses données et supprimer son compte. Le sort de ses contenus publiés est une question ouverte (`Q-05`).
- **B-40** Profil public minimal : pseudo, avatar facultatif, randonnées et bivouacs publiés.
- **B-41** Favoris : enregistrer une randonnée ou un bivouac public sans le copier.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-02 | Un compte est obligatoire pour sauvegarder, même en phase A. Alternative : planification anonyme stockée dans le navigateur. | Impacte l'onboarding et la complexité de A. |

| Id | Question | Options possibles |
|---|---|---|
| Q-05 | Que deviennent les contenus publiés quand un compte est supprimé ? | (a) supprimés ; (b) anonymisés et conservés ; (c) au choix de l'utilisateur. |
