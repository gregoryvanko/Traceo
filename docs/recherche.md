# Découverte et recherche

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-09** Un **visiteur sans compte** peut **tout voir et faire des recherches sur tout** le contenu public : randonnées, bivouacs, avis, profils. Il ne peut **ni créer, ni copier, ni exporter** (décision de Gregory, 12/12/2026). « Créer » couvre aussi les avis, les signalements et les favoris (`H-19`).
- **B-10** Rechercher des randonnées publiques par zone sur la carte et par texte.
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Difficulté : voir `Q-06` dans [profil-et-statistiques.md](profil-et-statistiques.md).
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs, photos, avis, auteur, bouton d'export GPX.

La couche des bivouacs communautaires (`B-12`) et leur fiche (`B-14`) sont dans [bivouacs.md](bivouacs.md).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-19 | Un visiteur ne peut ni laisser d'avis, ni signaler un contenu, ni ajouter de favori : ce sont des créations. | Le signalement par un visiteur pourrait être utile pour la modération, mais ouvre la porte aux abus. |


