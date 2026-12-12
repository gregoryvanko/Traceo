# Découverte et recherche

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-10** Rechercher des randonnées publiques par zone sur la carte et par texte.
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Difficulté : voir `Q-06` dans [profil-et-statistiques.md](profil-et-statistiques.md).
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs, photos, avis, auteur, bouton d'export GPX.

La couche des bivouacs communautaires (`B-12`) et leur fiche (`B-14`) sont dans [bivouacs.md](bivouacs.md).

## Questions

| Id | Question | Options possibles |
|---|---|---|
| Q-03 | Les visiteurs non connectés voient-ils les contenus publics ? **Contradiction à trancher** : la règle « toutes les API sont authentifiées sauf l'authentification » (12/12/2026) impose (c) de fait. Un lien partagé (`Q-01`) ne marcherait alors que pour quelqu'un qui a un compte. | (a) oui, tout, avec une exception à la règle d'authentification pour la lecture publique ; (b) oui, une fiche réduite sans export GPX ; (c) non, compte obligatoire (conforme à la règle actuelle). Compromis : visibilité et référencement contre simplicité et contrôle. |
