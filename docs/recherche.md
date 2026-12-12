# Découverte et recherche

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-09** Un **visiteur sans compte** peut consulter **toutes les randonnées publiées par la communauté**, en lecture seule. Il ne peut rien faire d'autre (décision de Gregory, 12/12/2026 ; `Q-03`).
- **B-10** Rechercher des randonnées publiques par zone sur la carte et par texte.
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Difficulté : voir `Q-06` dans [profil-et-statistiques.md](profil-et-statistiques.md).
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs, photos, avis, auteur, bouton d'export GPX.

La couche des bivouacs communautaires (`B-12`) et leur fiche (`B-14`) sont dans [bivouacs.md](bivouacs.md).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-17 | Le visiteur ne peut pas exporter le GPX (« il ne pourra rien faire d'autre »). | L'export est une action, pas une consultation. |


| Id | Question | Options possibles |
|---|---|---|
| Q-03 | Que voit exactement un visiteur sans compte ? « Rien faire d'autre » laisse des cas ouverts. | Recherche et filtres : oui ou non ? Fiche complète (étapes, profil, photos, avis) ou réduite ? Couche des bivouacs communautaires sur la carte : oui ou non ? Export GPX : exclu par hypothèse (`H-17`). |
