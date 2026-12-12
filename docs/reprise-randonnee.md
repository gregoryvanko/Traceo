# Reprendre une randonnée existante

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-20** Depuis une fiche publique, reprendre la randonnée : une copie privée est créée dans « Mes randonnées », modifiable librement.
- **B-21** La copie garde un lien vers l'original (« inspirée de… »). Les modifications ultérieures de l'original ne sont pas propagées (`H-10`).

L'export GPX sans reprise (`B-22`) est dans [gpx.md](gpx.md).

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-10 | Une copie est indépendante de l'original. | Pas de synchronisation, plus simple ; mais l'utilisateur ne profite pas des corrections de l'auteur. |
